import { Context, Duration, Effect, Schedule, Schema } from "effect";
import { FetchHttpClient, HttpClient, type HttpClientError } from "effect/http";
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

export type HttpGetOptions = {
  /** Default true. false disables retries; a predicate narrows which retryable errors retry. */
  retry?: Retry;
  /** Runs on every response, including 2xx, before status mapping and JSON parsing. Header keys are lowercase. Return an error to fail with it. */
  check?: (response: { readonly status: number; readonly headers: Readonly<Record<string, string>> }) => ScriptureError | undefined;
};

/**
 * Effect-native JSON GET for direct upstream APIs. Interruption and the policy timeout abort the fetch.
 * Callers decode the returned value. Overriding `FetchHttpClient.Fetch` swaps the transport; a provided `HttpClient` is ignored.
 */
// PURE lets bundles that never call it, such as the script tag, drop the HTTP client.
export const httpGetJson = /* @__PURE__ */ Effect.fn("scripture.request")(function*(operation: string, url: string, { retry = true, check }: HttpGetOptions = {}) {
  const load = HttpClient.get(url).pipe(
    Effect.flatMap((response): Effect.Effect<string, ScriptureError | HttpClientError.HttpClientError> => {
      const failure = check?.(response) ?? (response.status >= 200 && response.status < 300 ? undefined : requestError({ status: response.status }));
      return failure ? Effect.fail(failure) : response.text;
    }),
    // Failures while sending or reading the body are network errors, even after a 200.
    Effect.catchTag("HttpClientError", (error) => Effect.fail(new ScriptureError({ code: "network", message: "Bible provider request failed (network).", cause: error }))),
    // Empty or malformed bodies are invalid data, never cached or retried.
    Effect.flatMap((text) => Effect.try({ try: (): unknown => JSON.parse(text), catch: (cause) => new ScriptureError({ code: "invalid_response", message: "Bible provider returned invalid data.", cause }) })),
    Effect.provide(FetchHttpClient.layer),
    // Trace headers would make browser GETs non-simple and trigger CORS preflights.
    Effect.provideService(HttpClient.TracerPropagationEnabled, false),
  );
  return yield* withPolicy(operation, load, retry);
});

/** Promise methods are compatibility edges, not the implementation of built-in providers. */
export function withPromises(effects: BibleDisplayProvider): BibleProvider & { readonly effects: BibleDisplayProvider } {
  return {
    id: effects.id,
    defaultVersionId: effects.defaultVersionId,
    effects,
    cacheTimeToLive: effects.cacheTimeToLive,
    listVersions: () => Effect.runPromise(effects.listVersions()),
    getPassage: (versionId, passageId) => Effect.runPromise(effects.getPassageDisplay(versionId, passageId)),
  };
}
