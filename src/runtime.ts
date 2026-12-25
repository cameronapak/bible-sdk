import { Context, Duration, Effect, Schedule, Schema } from "effect";
import { Fetch, RequestInit } from "effect/http/FetchHttpClient";
import { ScriptureError, type BibleDisplayProvider } from "./data-types.js";
import type { BibleProvider } from "./providers.js";

export const decodeResponse = <S extends Schema.Constraint & { DecodingServices: never }>(schema: S) => (value: unknown) =>
  Schema.decodeUnknownEffect(schema)(value).pipe(Effect.mapError((cause) => new ScriptureError({ code: "invalid_response", message: "Bible provider returned invalid data.", cause })));

/** Override per program, including in tests. The timeout bounds the entire retry sequence. */
export const RequestPolicy = Context.Reference<{
  timeout: Duration.Input;
  retries: number;
}>("@faith-tools/scripture-inline/RequestPolicy", {
  defaultValue: () => ({ timeout: "15 seconds", retries: 2 }),
});

const HttpFailure = Schema.Struct({ status: Schema.Number });
const NestedHttpFailure = Schema.Struct({ response: HttpFailure });
const readStatus = Schema.decodeUnknownOption(HttpFailure);
const readNestedStatus = Schema.decodeUnknownOption(NestedHttpFailure);
const readCode = Schema.decodeUnknownOption(Schema.Struct({ code: Schema.String }));

export function requestError(cause: unknown): ScriptureError {
  if (cause instanceof ScriptureError) return cause;
  const direct = readStatus(cause);
  const nested = readNestedStatus(cause);
  const upstreamCode = readCode(cause);
  const status = direct._tag === "Some" ? direct.value.status : nested._tag === "Some" ? nested.value.response.status
    : Number(cause instanceof Error ? /(?:Status: |^)(\d{3})\b/.exec(cause.message)?.[1] : undefined);
  const code = upstreamCode._tag === "Some" && upstreamCode.value.code === "missing_passage_attribution" ? "unavailable"
    : cause instanceof SyntaxError || (cause instanceof Error && /^\$?ZodError$/.test(cause.name)) ? "invalid_response"
    : status === 401 || status === 403 ? "authentication"
    : status === 429 ? "rate_limit"
    : status >= 400 && status < 500 ? "unavailable" : "network";
  return new ScriptureError({ code, message: `Bible provider request failed (${code}).`, cause });
}

type Retry = boolean | ((error: ScriptureError) => boolean);

const withPolicy = Effect.fnUntraced(function*<A>(operation: string, effect: Effect.Effect<A, ScriptureError>, retry: Retry) {
  yield* Effect.annotateCurrentSpan({ operation });
  const policy = yield* RequestPolicy;
  return yield* effect.pipe(
    Effect.retry({
      times: retry === false ? 0 : policy.retries, schedule: Schedule.exponential("100 millis"),
      while: (error) => error.retryable && (typeof retry !== "function" || retry(error)),
    }),
    Effect.timeoutOrElse({ duration: policy.timeout, orElse: () => Effect.fail(new ScriptureError({ code: "timeout", message: "Bible provider request timed out." })) }),
  );
});

/** The only Promise boundary for upstream SDKs. Pass the signal when the SDK supports it. A predicate narrows which retryable errors retry. */
export const request = Effect.fn("scripture.request")(function*<A>(
  operation: string,
  load: (signal: AbortSignal) => PromiseLike<A>,
  retry: Retry = true,
) {
  return yield* withPolicy(operation, Effect.tryPromise({ try: load, catch: requestError }), retry);
});

/** Applies `RequestPolicy` to an Effect-native upstream call that already fails with `ScriptureError`. */
export const requestEffect = Effect.fn("scripture.request")(function*<A>(operation: string, effect: Effect.Effect<A, ScriptureError>, retry: Retry = true) {
  return yield* withPolicy(operation, effect, retry);
});

export function providerBaseUrl(value: string) {
  const base = new URL(value);
  if (!/^https?:$/.test(base.protocol) || base.username || base.password || /[?#]/.test(base.href)) {
    throw new TypeError("baseUrl must be an HTTP(S) URL without credentials, query, or fragment.");
  }
  return base.href.replace(/\/+$/, "");
}

export type HttpGetOptions = {
  /** Keep protected response fragments and transport errors out of traces and caches. */
  sensitive?: boolean;
  /** A self-hosted collection must not redirect reads to a public service. */
  redirect?: RequestRedirect;
  /** Default true. false disables retries; a predicate narrows which retryable errors retry. */
  retry?: Retry;
  /** Runs on every response, including 2xx, before status mapping and JSON parsing. Header keys are lowercase. Return an error to fail with it. */
  check?: (response: { readonly status: number; readonly headers: Readonly<Record<string, string>> }) => ScriptureError | undefined;
  /** Update a fresh copy of the host's headers on each attempt, including retries. */
  setHeaders?: (headers: Headers) => void;
};

/**
 * Effect-native JSON GET for direct upstream APIs. Interruption and the policy timeout abort the fetch,
 * including while the body streams. Callers decode the returned value. Like `FetchHttpClient`, it uses a
 * provided `FetchHttpClient.Fetch` and `FetchHttpClient.RequestInit`, otherwise the current `globalThis.fetch`.
 * It adds no trace headers. Custom headers can trigger a browser CORS preflight.
 */
// Plain fetch instead of HttpClient keeps Effect's HTTP client out of the script tag (about 11 KB gzip).
export const httpGetJson = Effect.fn("scripture.request")(function*(operation: string, url: string, { retry = true, check, setHeaders, redirect, sensitive }: HttpGetOptions = {}) {
  const context = yield* Effect.context<never>();
  const fetchImpl = Context.getOrUndefined(context, Fetch) ?? globalThis.fetch;
  const init = Context.getOrUndefined(context, RequestInit) ?? {};
  // Search terms and continuation tokens belong in the request, not application traces.
  const traceUrl = url.split(/[?#]/, 1)[0];
  const attempt = Effect.gen(function*() {
    // One signal covers headers and body, so interruption or the deadline also aborts a body still streaming.
    const result = yield* Effect.tryPromise({
      try: async (signal): Promise<{ status: number; failure: ScriptureError } | { status: number; text: string }> => {
        const headers = new Headers(init.headers);
        setHeaders?.(headers);
        const response = await fetchImpl(url, { ...init, ...(sensitive && { cache: "no-store" }), redirect: redirect ?? init.redirect, method: "GET", headers, body: undefined, signal });
        const responseHeaders: Record<string, string> = {};
        response.headers.forEach((value, key) => { responseHeaders[key] = value; });
        const failure = check?.({ status: response.status, headers: responseHeaders }) ?? (response.status >= 200 && response.status < 300 ? undefined : requestError({ status: response.status }));
        if (failure) {
          void response.body?.cancel().catch(() => {});
          return { status: response.status, failure };
        }
        return { status: response.status, text: await response.text() };
      },
      // Failures while sending or reading the body are network errors, even after a 200.
      catch: (cause) => new ScriptureError({ code: "network", message: "Bible provider request failed (network).", cause: sensitive ? undefined : cause }),
    });
    yield* Effect.annotateCurrentSpan({ "http.response.status_code": result.status, ...(result.status >= 400 ? { "error.type": String(result.status) } : {}) });
    if ("failure" in result) return yield* Effect.fail(result.failure);
    // 204 No Content has no body; callers decide whether that is valid. Other empty or malformed bodies are invalid data, never cached or retried.
    if (result.status === 204) return undefined as unknown;
    return yield* Effect.try({ try: (): unknown => JSON.parse(result.text), catch: (cause) => new ScriptureError({ code: "invalid_response", message: "Bible provider returned invalid data.", cause: sensitive ? undefined : cause }) });
  }).pipe(Effect.withSpan("http.client GET", { kind: "client", attributes: { "http.request.method": "GET", "url.full": traceUrl } }));
  return yield* withPolicy(operation, attempt, retry);
});

/** Promise methods are compatibility edges, not the implementation of built-in providers. */
export function withPromises<Id extends string>(effects: BibleDisplayProvider & { readonly id: Id }): BibleProvider & { readonly id: Id; readonly effects: typeof effects } {
  return {
    id: effects.id,
    defaultVersionId: effects.defaultVersionId,
    effects,
    cacheTimeToLive: effects.cacheTimeToLive,
    listVersions: () => Effect.runPromise(effects.listVersions()),
    getPassage: (versionId, passageId) => Effect.runPromise(effects.getPassageDisplay(versionId, passageId)),
  };
}
