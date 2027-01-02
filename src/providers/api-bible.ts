import { Clock, Effect, Option, Redacted, Schema, Stream } from "effect";
import { FetchHttpClient, Headers, HttpClient, UrlParams } from "effect/http";
import sanitizeHtml from "sanitize-html";
import { ScriptureError, type BibleDisplayProvider, type ScriptureErrorCode } from "../data-types.js";
import { attributionLink, bookId, displayCredit, escapeHtml, introBook, passageRange, requestCache, SourceLanguage, textInstructions } from "../data-helpers.js";
import { request, requestEffect } from "../runtime.js";
import { audioSection, audioUrl, catalogAudio, invalidAudio, optionalTimings, timingHint } from "../audio.js";
import { passageHit, unsupportedSearch } from "../search.js";
import { sanitizePassage, type PublisherNote } from "./publisher-notes.js";
import { apiBibleCache, apiBibleCacheGuide, apiBibleCommercialGuide, apiBibleFAQ, apiBibleFums, apiBibleMetadataDays, apiBibleTerms as termsUrl, apiBibleUsage } from "../usage.js";

const rendering = {
  contentType: "json", includeTitles: true,
  includeChapterNumbers: false, includeVerseNumbers: true,
} as const;
type Rendering = Omit<typeof rendering, "contentType" | "includeVerseNumbers"> & {
  contentType: "json" | "html";
  includeNotes: boolean;
  includeVerseNumbers: boolean;
  includeVerseSpans?: boolean;
};

/** The official createBibleClient result satisfies this structural contract. */
export interface ApiBibleClient {
  audioBibles?: {
    list(params: undefined, signal?: AbortSignal): Promise<unknown>;
    getChapter(audioBibleId: string, chapterId: string, signal?: AbortSignal): Promise<unknown>;
  };
  search?: { search(id: string, params: {
    query: string; limit: number; offset: number; sort?: "canonical" | "reverse-canonical" | "relevance";
    fuzziness?: "AUTO" | "0" | "1" | "2"; range?: string;
  }, signal?: AbortSignal): Promise<unknown> };
  bibles: {
    list(params: { includeFullDetails: boolean }, signal?: AbortSignal): Promise<unknown>;
    get(id: string, signal?: AbortSignal): Promise<unknown>;
  };
  books: { list(id: string, params: undefined, signal?: AbortSignal): Promise<unknown> };
  chapters: {
    list(id: string, book: string, signal?: AbortSignal): Promise<unknown>;
    get(id: string, chapter: string, params: Rendering, signal?: AbortSignal): Promise<unknown>;
  };
  passages: { get(id: string, passage: string, params: Rendering, signal?: AbortSignal): Promise<unknown> };
}

const sourceUrl = "https://api.bible/";
const ttl = `${apiBibleMetadataDays} days` as const;
const ttlMillis = apiBibleMetadataDays * 24 * 60 * 60 * 1000;
const nullableText = Schema.optional(Schema.NullOr(Schema.String));
const audioId = Schema.NonEmptyString.check(Schema.isPattern(/^(?!\.{1,2}$).+$/));
const audioLinks = Schema.Struct({ data: Schema.Struct({
  id: Schema.NonEmptyString, audioBibles: Schema.optional(Schema.Array(Schema.Struct({ id: audioId }))),
}) });
const audioCatalog = Schema.Struct({ data: Schema.Array(Schema.Struct({
  id: audioId, name: Schema.NonEmptyString, nameLocal: nullableText,
  features: Schema.optional(Schema.Struct({ timecodes: timingHint }).pipe(Schema.catchDecoding(() => Effect.succeed(Option.some({}))))),
})) });
const seconds = Schema.String.check(Schema.isPattern(/^\d+(?:\.\d+)?$/));
const audioChapter = Schema.Struct({
  data: Schema.Struct({
    id: Schema.NonEmptyString, bibleId: audioId, copyright: Schema.NonEmptyString, resourceUrl: audioUrl,
    expiresAt: Schema.Union([Schema.Int, Schema.String.check(Schema.isPattern(/^\d+$/))]),
    section: Schema.optional(Schema.NullOr(audioSection)),
    timecodes: optionalTimings(Schema.Struct({ verseId: Schema.NonEmptyString, start: seconds, end: seconds })),
  }),
  meta: Schema.Struct({ fumsToken: Schema.NonEmptyString }),
});
const hits = Schema.Array(Schema.Struct({ id: Schema.NonEmptyString, bibleId: Schema.NonEmptyString, reference: Schema.optional(Schema.NonEmptyString) }));
const SearchResponse = Schema.Struct({ data: Schema.Union([
  Schema.Struct({ verses: hits, total: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)), offset: Schema.Int, limit: Schema.Int, passages: Schema.optional(Schema.Never) }),
  Schema.Struct({ passages: hits, verses: Schema.optional(Schema.Never) }),
]) });
const Bible = Schema.Struct({
  id: Schema.NonEmptyString, name: Schema.String, nameLocal: nullableText,
  abbreviation: Schema.String, abbreviationLocal: nullableText,
  language: Schema.Struct({ id: SourceLanguage, name: Schema.String, scriptDirection: nullableText }),
  copyright: nullableText, info: nullableText,
});
const attrs = Schema.Struct({
  style: Schema.optional(Schema.String), verseId: Schema.optional(Schema.String),
  sid: Schema.optional(Schema.String), number: Schema.optional(Schema.String),
});
type Node = { readonly type: "text"; readonly text: string; readonly attrs?: typeof attrs.Type }
  | { readonly type: "tag"; readonly name: string; readonly attrs?: typeof attrs.Type; readonly items: readonly Node[] };
const Node: Schema.Codec<Node> = Schema.suspend(() => Schema.Union([
  Schema.Struct({ type: Schema.Literal("text"), text: Schema.String, attrs: Schema.optional(attrs) }),
  Schema.Struct({ type: Schema.Literal("tag"), name: Schema.String, attrs: Schema.optional(attrs), items: Schema.Array(Node) }),
]));
const passageEnvelope = <S extends Schema.Constraint>(content: S) => Schema.Struct({
  data: Schema.Struct({
    id: Schema.NonEmptyString, bibleId: Schema.NonEmptyString, reference: Schema.NonEmptyString,
    copyright: Schema.NonEmptyString, content, verseCount: Schema.optional(Schema.Int),
  }),
  meta: Schema.Struct({ fumsToken: Schema.NonEmptyString }),
});
const Content = passageEnvelope(Schema.Array(Node));
const HtmlContent = passageEnvelope(Schema.NonEmptyString);
const scriptureStyles = "https://cdn.jsdelivr.net/gh/americanbible/scripture-styles@c82a1c7aa888963259bb925c4a61a082a54b6c9e/dist/css/scripture-styles.css";
const plainNotice = (html: string, links?: Set<string>) => sanitizeHtml(html, {
  allowedTags: [], allowedAttributes: {},
  transformTags: { a(tagName, attribs) {
    if (attribs.href) links?.add(attribs.href);
    return { tagName, attribs };
  } },
})
  .replace(/&(?:amp|lt|gt);/g, (entity) => ({ "&amp;": "&", "&lt;": "<", "&gt;": ">" })[entity]!);
const version = (bible: typeof Bible.Type) => ({
  id: bible.id, title: bible.nameLocal || bible.name,
  abbreviation: bible.abbreviationLocal || bible.abbreviation,
  language: new Intl.Locale(bible.language.id).language, languageName: bible.language.name,
});
const invalid = () => new ScriptureError({ code: "invalid_response", message: "API.Bible returned incomplete or inconsistent passage data." });
const response = <S extends Schema.Constraint & { DecodingServices: never }>(schema: S, error = invalid) => (value: unknown) =>
  Schema.decodeUnknownEffect(schema)(value).pipe(Effect.mapError(error));

// API.Bible returns 403 for most refusals; the official SDK's AuthError carries the API's message.
// Only documented messages are classified. Other 403s keep the status-based authentication code.
const forbidden: ReadonlyArray<{ pattern: RegExp; code: ScriptureErrorCode; message: string; quota?: true }> = [
  { pattern: /^You are not authorized to access that bible\b/i, code: "unavailable", message: "API.Bible refused this Bible: the ID is unknown or not licensed for this key." },
  { pattern: /^(?:Daily|Monthly)(?: overage)? limit exceeded\b/i, code: "rate_limit", message: "API.Bible quota exceeded. Requests fail until the quota resets or the plan changes.", quota: true },
  { pattern: /^Invalid API key\b/i, code: "authentication", message: "API.Bible rejected the API key." },
  { pattern: /^Application is (?:canceled|cancelled|unpaid|suspended|deleted)\b/i, code: "authentication", message: "API.Bible application is not active." },
];
// A quota stays exhausted until it resets, so an immediate retry cannot succeed. 429s still retry.
const quotaErrors = new WeakSet<ScriptureError>();

// SDK diagnostics can contain response bodies or a custom transport's credentials.
// Retain only a classified error, never the original message, body, or cause.
const upstreamError = (cause: unknown) => {
  const status = Schema.decodeUnknownOption(Schema.Struct({ statusCode: Schema.Number }))(cause);
  const name = Schema.decodeUnknownOption(Schema.Struct({ name: Schema.String }))(cause);
  const text = Schema.decodeUnknownOption(Schema.Struct({ message: Schema.String }))(cause);
  const n = status._tag === "Some" ? status.value.statusCode : 0;
  const known = n === 403 && text._tag === "Some" ? forbidden.find(({ pattern }) => pattern.test(text.value.message)) : undefined;
  if (known) {
    const error = new ScriptureError({ code: known.code, message: known.message });
    if (known.quota) quotaErrors.add(error);
    return error;
  }
  // The SDK throws its base ApiError, never a subclass, for failures it does not retry: a redirect,
  // a non-JSON or empty 2xx, an oversized body, or an unexpected 4xx. Retrying repeats them. A 429
  // reaches this class only when its body is oversized; other 4xx keep their non-retryable codes.
  const kind = name._tag === "Some" ? name.value.name : undefined;
  const code = kind === "ValidationError" || (kind === "ApiError" && (n === 429 || !(n >= 400 && n < 500))) ? "invalid_response"
    : n === 401 || n === 403 ? "authentication" : n === 429 ? "rate_limit"
    : n >= 400 && n < 500 ? "unavailable" : "network";
  return new ScriptureError({ code, message: `API.Bible request failed (${code}).` });
};
const retry = (error: ScriptureError) => !quotaErrors.has(error);

/** One upstream call, described for both transports: the official client method and its HTTP request. */
type Call = {
  operation: string;
  path: string;
  query?: Record<string, string>;
  sdk: (client: ApiBibleClient, signal: AbortSignal) => Promise<unknown>;
};
const segment = encodeURIComponent;
const renderingQuery = (params: Rendering): Record<string, string> => ({
  "content-type": params.contentType, "include-notes": String(params.includeNotes), "include-titles": String(params.includeTitles),
  "include-chapter-numbers": String(params.includeChapterNumbers), "include-verse-numbers": String(params.includeVerseNumbers),
  ...(params.includeVerseSpans !== undefined && { "include-verse-spans": String(params.includeVerseSpans) }),
});

const passageCall = (operation: string, id: string, nativeId: string, chapter: boolean, params: Rendering): Call => ({
  operation, path: `/bibles/${segment(id)}/${chapter ? "chapters" : "passages"}/${segment(nativeId)}`, query: renderingQuery(params),
  sdk: (c, signal) => chapter ? c.chapters.get(id, nativeId, params, signal) : c.passages.get(id, nativeId, params, signal),
});

const viaClient = (client: ApiBibleClient) => (call: Call) => request(call.operation, async (signal) => {
  try { return await call.sdk(client, signal); } catch (cause) { throw upstreamError(cause); }
}, retry);

// The direct transport mirrors the official SDK 2.0.2 Fetcher: fixed HTTPS origin, no redirects,
// a 10 MiB body limit, JSON-only 2xx bodies, and its error classes, so upstreamError classifies
// both transports the same way.
const origin = "https://rest.api.bible/v1";
const maxResponseBytes = 10 * 1024 * 1024;
const sdkErrorName = (status: number) => status === 401 || status === 403 ? "AuthError" : status === 404 ? "NotFoundError"
  : status === 400 ? "BadRequestError" : status === 429 ? "RateLimitError" : status >= 500 ? "ServerError" : "ApiError";
const errorMessage = (body: string) => {
  try {
    const value: unknown = JSON.parse(body);
    const read = Schema.decodeUnknownOption(Schema.Union([
      Schema.Struct({ message: Schema.NonEmptyString }),
      Schema.Struct({ error: Schema.Struct({ message: Schema.NonEmptyString }) }),
    ]))(value);
    return read._tag === "None" ? "" : "message" in read.value ? read.value.message : read.value.error.message;
  } catch { return ""; }
};
// Redirects, oversized and non-JSON bodies are final in the SDK (its base ApiError).
const final = (statusCode: number) => upstreamError({ name: "ApiError", statusCode });
const isJson = (type: string) => /^application\/(?:[^;]+\+)?json(?:\s*;|\s*$)/i.test(type);

const viaHttp = (apiKey: Redacted.Redacted<string>) => (call: Call) => requestEffect(call.operation, Effect.gen(function*() {
  // The scope cancels a body left unread, such as a redirect's or an oversized one, as the SDK does.
  const http = HttpClient.withScope(yield* HttpClient.HttpClient);
  const response = yield* http.get(`${origin}${call.path}`, {
    urlParams: call.query,
    headers: { accept: "application/json", "api-key": Redacted.value(apiKey) },
  });
  const status = response.status;
  if (status === 0 || (status >= 300 && status < 400)) return yield* final(status);
  if (Number(response.headers["content-length"]) > maxResponseBytes) return yield* final(status);
  const decoder = new TextDecoder();
  // A null body (204, or a custom fetch) is an empty body to the SDK, not a transport failure.
  const read = yield* response.stream.pipe(Stream.catchIf((error) => error.reason._tag === "EmptyBodyError", () => Stream.empty), Stream.runFoldEffect(() => ({ text: "", bytes: 0 }), (body, chunk) => {
    body.bytes += chunk.byteLength;
    body.text += decoder.decode(chunk, { stream: true });
    return body.bytes > maxResponseBytes ? Effect.fail(final(status)) : Effect.succeed(body);
  }));
  const body = read.text + decoder.decode();
  if (status < 200 || status >= 300) return yield* upstreamError({ name: sdkErrorName(status), statusCode: status, message: errorMessage(body) });
  const type = response.headers["content-type"] ?? "";
  if ((type !== "" && !isJson(type)) || body.length === 0) return yield* final(status);
  return yield* Effect.try({ try: (): unknown => JSON.parse(body), catch: () => upstreamError({ name: "ValidationError" }) });
}).pipe(
  Effect.scoped,
  // Transport and body-read failures carry the request, so only the classified error leaves.
  Effect.catchTag("HttpClientError", () => Effect.fail(upstreamError({ name: "NetworkError", statusCode: 0 }))),
  Effect.provide(FetchHttpClient.layer),
  // A host's RequestInit, HttpClient layer, or trace propagation never reaches this credentialed request.
  // A host-provided FetchHttpClient.Fetch, like a replaced global fetch, is host code and does receive it.
  Effect.provideService(FetchHttpClient.RequestInit, { redirect: "manual" }),
  Effect.provideService(HttpClient.TracerPropagationEnabled, false),
  Effect.updateService(Headers.CurrentRedactedNames, (names) => [...names, "api-key"]),
  Effect.updateService(UrlParams.CurrentRedactedNames, (names) => [...names, "query"]),
), retry);

// The same rule Effect uses internally to tell browsers from servers: a window, or a worker's importScripts.
const inBrowser = () => typeof window !== "undefined" || "importScripts" in globalThis;
const direction = (bible: typeof Bible.Type) => {
  const value = bible.language.scriptDirection?.toLowerCase();
  return value === "rtl" || value === "ltr" ? value : undefined;
};

/** Compact only repeated chapter or book prefixes, never organizational verse IDs. */
const compactId = (id: string) => id.replace(/^([A-Z0-9]{3}\.[1-9]\d*\.)([1-9]\d*)-\1([1-9]\d*)$/, "$1$2-$3")
  .replace(/^([A-Z0-9]{3}\.)(\d+\.\d+)-\1(\d+\.\d+)$/, "$1$2-$3");

const nativePassage = Effect.fnUntraced(function*(passageId: string) {
  const introduction = introBook(passageId);
  if (introduction) return { book: introduction, first: undefined, nativeId: `${introduction}.intro`, introduction: true };
  const { book, chapter, first, endChapter, last } = yield* passageRange(passageId, true);
  const start = `${book}.${chapter}${first === undefined ? "" : `.${first}`}`;
  const nativeId = endChapter || last !== first ? `${start}-${book}.${endChapter ?? chapter}.${last}` : start;
  return { book, first, nativeId, introduction: false };
});

const validateCoverage = Effect.fnUntraced(function*(verseIds: readonly string[], nativeId: string, resolvedId: string, verseCount?: number) {
  const requested = yield* passageRange(compactId(nativeId), true);
  const resolved = yield* passageRange(compactId(resolvedId), true).pipe(Effect.mapError(invalid));
  const { book, chapter, first, endChapter = chapter, last } = resolved;
  if (book !== requested.book || chapter !== requested.chapter || resolved.endChapter !== requested.endChapter
    || (first === undefined) !== (requested.first === undefined)
    || (first !== undefined && (first > requested.first! || last! < requested.last!))) return yield* invalid();
  const chapters = new Set<number>();
  let previousChapter = chapter, previousVerse = 0, covered = 0, records = 0;
  let starts = first === undefined, ends = last === undefined;
  for (const [index, verseId] of verseIds.entries()) {
    if (index && compactId(verseId) === compactId(verseIds[index - 1])) continue;
    const range = yield* passageRange(compactId(verseId)).pipe(Effect.mapError(invalid));
    if (range.book !== book || range.chapter < chapter || range.chapter > endChapter || range.first === undefined
      || (range.chapter === chapter && first !== undefined && range.first < first)
      || (range.chapter === endChapter && last !== undefined && range.last! > last)) return yield* invalid();
    if (range.chapter < previousChapter || (range.chapter === previousChapter && range.first <= previousVerse)) return yield* invalid();
    previousChapter = range.chapter;
    previousVerse = range.last!;
    records++;
    covered += range.last! - range.first + 1;
    chapters.add(range.chapter);
    // Only a single grouped marker containing the requested endpoint can justify extra numbers.
    if (range.chapter === chapter && range.first === first) {
      if (range.last! < requested.first!) return yield* invalid();
      starts = true;
    }
    if (range.chapter === endChapter && range.last === last) {
      if (range.first > requested.last!) return yield* invalid();
      ends = true;
    }
  }
  // A combined verse can count as one record even though it covers several numbers.
  const countMatches = verseCount === undefined ? endChapter === chapter : verseCount === records || verseCount === covered;
  if (chapters.size !== endChapter - chapter + 1 || !starts || !ends || covered > 200 || !countMatches) {
    return yield* new ScriptureError({ code: "unavailable", message: "API.Bible did not return the requested coverage; passages may be limited to 200 verses." });
  }
});

function noteText(node: Node): string {
  if (node.type === "text") return node.text;
  return node.attrs?.style === "fr" || node.name === "note" ? "" : node.items.map(noteText).join("");
}

function scriptureText(nodes: readonly Node[], includeNotes: boolean, introPassageId?: string) {
  const verseIds: string[] = [];
  const notes: PublisherNote[] = [];
  let verse: string | undefined;
  let raw = "";
  const normalize = (s: string) => s.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trimStart();
  const visit = (node: Node) => {
    if (node.type === "text") {
      verse = node.attrs?.verseId;
      if (verse) verseIds.push(verse);
      raw += node.text;
      return;
    }
    const style = node.attrs?.style ?? "";
    if (node.name === "note") {
      const passageId = verse ? compactId(verse) : introPassageId;
      if (includeNotes && style === "f" && passageId && (!verse || verse === node.attrs?.verseId)) {
        const text = node.items.map(noteText).join("").trim();
        if (text) notes.push({ passageId, offset: raw.length, text });
      }
      return;
    }
    if (node.name === "verse") {
      // Note-only verses have no text node. Require an explicit, matching USX address.
      const sid = node.attrs?.sid?.match(/^([A-Z0-9]{3}) (\d+):(\d+(?:-\d+)?)$/);
      verse = sid && sid[3] === node.attrs?.number ? `${sid[1]}.${sid[2]}.${sid[3]}` : undefined;
      if (verse) verseIds.push(verse);
      return;
    }
    if (node.name === "chapter"
      || /^(?:s\d*|sp|qa|ms\d*|mr|r|sr|mt\d*|mte\d*|cl|cp|cd|v|c|f\w*|x\w*)$/.test(style)) return;
    node.items.forEach(visit);
    if (node.name === "para") {
      raw += /^q[rmc]?\d*$/.test(style) ? "\n" : "\n\n";
      verse = undefined;
    }
  };
  nodes.forEach(visit);
  const text = normalize(raw).trimEnd();
  for (const note of notes) {
    // A paragraph break after a note can remove spaces before its anchor.
    const prefix = raw.slice(0, note.offset);
    const before = /^[ \t]*\n/.test(raw.slice(note.offset)) ? prefix.replace(/[ \t]+$/, "") : prefix;
    note.offset = Math.min(normalize(before).length, text.length);
  }
  return { text, verseIds, notes };
}

/**
 * Server-only data and display adapter. Pass the application's private `apiKey` from a server
 * secret, and Bible SDK calls API.Bible directly through Effect. Or pass its own official SDK
 * `client`, configured with retry: { maxAttempts: 1 }; the SDK otherwise makes up to three total
 * attempts per call beneath Effect's own retries. Never put the key in browser code or a client bundle.
 * Fetching does not report a display. The host must report every actual web view.
 */
export function createApiBibleProvider({ client, apiKey, defaultVersionId, copyrightUrl }: {
  defaultVersionId: string;
  /** App-owned page preserving full publisher notices and rights-holder links. Required for display. */
  copyrightUrl?: string;
} & (
  | { client: ApiBibleClient; apiKey?: never }
  | {
    /** The application's private API.Bible key, read on the server, such as from an environment variable. */
    apiKey: string | Redacted.Redacted<string>;
    client?: never;
  }
)): BibleDisplayProvider & { readonly id: "api-bible" } {
  if (inBrowser()) throw new ScriptureError({ code: "unsupported", message: "API.Bible requires a server-side client. Never expose its private key in a browser. Call this provider from your own server endpoint." });
  if (client && apiKey !== undefined) throw new ScriptureError({ code: "unsupported", message: "Pass either client or apiKey to createApiBibleProvider, not both." });
  const key = Redacted.isRedacted(apiKey) ? Redacted.make(String(Redacted.value(apiKey))) : Redacted.make(String(apiKey ?? ""));
  if (!client && !Redacted.value(key).trim()) throw new ScriptureError({ code: "authentication", message: "Pass your application's private API.Bible key as apiKey, or your own official client as client." });
  const send = client ? viaClient(client) : viaHttp(key);
  if (copyrightUrl !== undefined && !/^https?:$/.test(new URL(copyrightUrl, "https://example.invalid").protocol)) {
    throw new ScriptureError({ code: "unsupported", message: "Use an HTTP(S) or relative copyright page URL." });
  }
  const cache = requestCache(ttl);
  const details = (id: string) => cache.get(id, () => Effect.gen(function*() {
    const fetchedAt = yield* Clock.currentTimeMillis;
    const { data } = yield* send({ operation: "apiBible.version", path: `/bibles/${segment(id)}`, sdk: (c, signal) => c.bibles.get(id, signal) }).pipe(
      Effect.flatMap(response(Schema.Struct({ data: Bible }))),
    );
    if (data.id !== id || !data.copyright?.trim()) return yield* invalid();
    return { data, expiresAt: fetchedAt + ttlMillis };
  }));
  const recordings = Effect.fn("apiBible.recordings")(function*(versionId: string) {
    const { data: edition } = yield* send({
      operation: "apiBible.audioLinks", path: `/bibles/${segment(versionId)}`, sdk: (c, signal) => c.bibles.get(versionId, signal),
    }).pipe(Effect.flatMap(response(audioLinks, invalidAudio)));
    if (edition.id !== versionId) return yield* invalidAudio();
    const linked = new Set(edition.audioBibles?.map(item => item.id));
    if (!linked.size) return [];
    const { data: catalog } = yield* send({
      operation: "apiBible.audioBibles", path: "/audio-bibles", sdk: (c, signal) => c.audioBibles!.list(undefined, signal),
    }).pipe(Effect.flatMap(response(audioCatalog, invalidAudio)));
    return catalog.filter(item => linked.has(item.id)).map(item => ({ recording: {
      recordingId: item.id, title: item.nameLocal || item.name, hasTimings: client ? undefined : item.features?.timecodes,
    } }));
  });
  return {
    id: "api-bible", defaultVersionId, notes: true, crossChapter: true, introductions: true, cacheTimeToLive: ttl, clearCache: cache.clear,
    audio: client && !client.audioBibles ? undefined : catalogAudio(recordings, Effect.fn("apiBible.audioChapter")(function*({ recording }, chapterId) {
      const id = recording.recordingId;
      const { data, meta } = yield* send({
        operation: "apiBible.audioChapter", path: `/audio-bibles/${segment(id)}/chapters/${segment(chapterId)}`,
        query: { "include-timecodes": "true" }, sdk: (c, signal) => c.audioBibles!.getChapter(id, chapterId, signal),
      }).pipe(Effect.flatMap(response(audioChapter, invalidAudio)));
      const expiresAt = Number(data.expiresAt) * 1000;
      if (data.bibleId !== id || data.id !== chapterId || !Number.isSafeInteger(expiresAt) || !data.copyright.trim()) return yield* invalidAudio();
      return {
        copyright: data.copyright, section: data.section ?? undefined,
        delivery: { kind: "server" as const, expiresAt, resourceUrl: () => data.resourceUrl },
        reporting: { kind: "api-bible-fums" as const, token: meta.fumsToken },
        timings: (data.timecodes ?? []).map(t => ({
          passageId: t.verseId, startMs: Math.round(Number(t.start) * 1000), endMs: Math.round(Number(t.end) * 1000),
        })),
      };
    })),
    getUsage: Effect.fn("apiBible.getUsage")(function*(id: string) {
      const { data } = yield* details(id);
      const links = new Set<string>();
      const notice = [data.copyright, data.info].map(html => plainNotice(html ?? "", links).trim()).filter(Boolean).join(" ");
      const usage = apiBibleUsage(notice);
      return { version: version(data), ...usage, sources: [...usage.sources, ...Array.from(links, url => ({ label: "Publisher", url }))] };
    }),
    search: client && !client.search ? undefined : {
      capabilities: { passages: { scope: "version", maxPageSize: 200 } },
      run: Effect.fn("apiBible.search")(function*(options, token) {
        if ((options.kind !== undefined && options.kind !== "passages") || options.youversion) return yield* unsupportedSearch();
        const { versionId: id = defaultVersionId, query, pageSize: limit = 25, apiBible } = options;
        const offset = Number(token ?? 0);
        if (!Number.isSafeInteger(offset) || (token && (offset <= 0 || String(offset) !== token)) || !id.trim() || id === "." || id === "..") {
          return yield* new ScriptureError({ code: "invalid_reference", message: "Invalid API.Bible search cursor or version." });
        }
        const { data } = yield* send({
          operation: "apiBible.search", path: `/bibles/${segment(id)}/search`,
          query: { query, limit: String(limit), offset: String(offset), ...apiBible },
          sdk: (c, signal) => c.search!.search(id, { query, limit, offset, ...apiBible }, signal),
        }).pipe(Effect.flatMap(response(SearchResponse)));
        const results = data.verses ?? data.passages;
        if (results.some(hit => hit.bibleId !== id)) return yield* invalid();
        const items = yield* Effect.forEach(results, hit => passageHit(hit.id, compactId(hit.id), hit.reference));
        if (!data.verses) return { kind: "passages", items } as const;
        if (data.offset !== offset || data.limit !== limit || results.length > limit) return yield* invalid();
        const next = offset + results.length;
        return { kind: "passages", items, total: data.total, nextToken: results.length && next < data.total ? String(next) : null } as const;
      }),
    },
    listVersions: Effect.fn("apiBible.listVersions")(function*() {
      const { data } = yield* send({ operation: "apiBible.versions", path: "/bibles", query: { "include-full-details": "true" }, sdk: (c, signal) => c.bibles.list({ includeFullDetails: true }, signal) }).pipe(
        Effect.flatMap(response(Schema.Struct({ data: Schema.Array(Bible) }))),
      );
      return data.map(version);
    }),
    listBooks: Effect.fn("apiBible.listBooks")(function*(id: string) {
      const { data } = yield* send({ operation: "apiBible.books", path: `/bibles/${segment(id)}/books`, sdk: (c, signal) => c.books.list(id, undefined, signal) }).pipe(
        Effect.flatMap(response(Schema.Struct({ data: Schema.Array(Schema.Struct({ id: Schema.NonEmptyString, name: Schema.String })) }))),
      );
      return data.map((book) => ({ id: book.id, title: book.name }));
    }),
    listChapters: Effect.fn("apiBible.listChapters")(function*(id: string, book: string) {
      yield* bookId(book);
      const { data } = yield* send({ operation: "apiBible.chapters", path: `/bibles/${segment(id)}/books/${segment(book)}/chapters`, sdk: (c, signal) => c.chapters.list(id, book, signal) }).pipe(
        Effect.flatMap(response(Schema.Struct({ data: Schema.Array(Schema.Struct({ id: Schema.String, number: Schema.String })) }))),
      );
      const chapters = [];
      for (const chapter of data) {
        if (chapter.number.toLowerCase() === "intro") {
          if (chapter.id.toLowerCase() !== `${book}.intro`.toLowerCase()) return yield* invalid();
          chapters.push({ passageId: `${book}.INTRO`, kind: "intro" as const });
          continue;
        }
        const range = yield* passageRange(chapter.id).pipe(Effect.mapError(invalid));
        if (range.book !== book || range.first !== undefined || String(range.chapter) !== chapter.number) return yield* invalid();
        chapters.push({ passageId: chapter.id, number: range.chapter });
      }
      return chapters;
    }),
    getPassageData: Effect.fn("apiBible.getPassageData")(function*(id, passageId, options) {
      const { book, first, nativeId, introduction } = yield* nativePassage(passageId);
      const { data: bible, expiresAt } = yield* details(id);
      const params = { ...rendering, includeNotes: options?.includeNotes ?? false };
      const { data, meta } = yield* send(passageCall("apiBible.passage", id, nativeId, first === undefined, params)).pipe(Effect.flatMap(response(Content)));
      if (data.bibleId !== id || (introduction && data.id.toLowerCase() !== nativeId.toLowerCase())) return yield* invalid();
      const { text, verseIds, notes } = scriptureText(data.content, params.includeNotes, introduction ? `${book}.INTRO` : undefined);
      if (!introduction) yield* validateCoverage(verseIds, nativeId, data.id, data.verseCount);
      const usage = apiBibleUsage();
      const edition = version(bible);
      return {
        provider: "api-bible", source: { url: sourceUrl, versionId: id }, ...(params.includeNotes && { notes }),
        requestedPassageId: passageId, passageId: introduction ? `${book}.INTRO` : compactId(data.id), reference: data.reference, text,
        version: { ...edition, sourceLanguage: bible.language.id },
        attribution: { text: `${plainNotice(data.copyright)} · ${edition.abbreviation} · Source: API.Bible`, urls: [sourceUrl, termsUrl] },
        publisher: { copyrightHtml: bible.copyright!, infoHtml: bible.info ?? "" },
        reporting: { kind: "api-bible-fums", token: meta.fumsToken }, cache: { expiresAt },
        licenses: [{ url: termsUrl }], numbering: "unknown",
        display: {
          format: "text", whitespace: "pre-wrap", attributionPlacement: "after-passage",
          direction: direction(bible),
          language: edition.language,
        },
        instructions: [
          ...textInstructions(),
          { code: "api-bible-html", level: "notice", appliesTo: "all", text: "For rich web display, use this provider's server-side getPassageDisplay and send its safe display to the passage component through your own endpoint. It preserves native USX HTML and loads the optional official Scripture Styles stylesheet. Plain text cannot reproduce that formatting. Publisher-specific formatting and citation agreements take precedence.", urls: ["https://docs.api.bible/resources/scripture-styling/"] },
          { code: "api-bible-fums", level: "required", appliesTo: "all", text: `${usage.reporting.text} Send reporting.token with anonymous device and session identifiers.`, urls: [apiBibleFums] },
          { code: "api-bible-publisher", level: "required", appliesTo: "all", text: "Every quotation page must identify the translation and link to its full copyright information. Preserve the exact current publisher notice, full translation name/abbreviation, additional information, and a clickable rights-holder link there; check the applicable dashboard/Appendix A citation. publisher.copyrightHtml and infoHtml are untrusted HTML: sanitize before rendering, never insert directly. Applicable direct publisher formatting/citation agreements take precedence; resolve conflicts with API.Bible's remaining minimum requirements before use. Keep the visible API.Bible source link.", urls: [termsUrl] },
          { code: "api-bible-cache", level: "required", appliesTo: "all", text: `cache.expiresAt is an epoch-millisecond refresh deadline, not permission for offline storage. ${usage.cache.reason}`, urls: [apiBibleCache, termsUrl, apiBibleCacheGuide] },
          { code: "api-bible-usage", level: "required", appliesTo: "all", text: `Each application needs its own private server key. ${usage.commercial.reason} The host must satisfy DRM, print/device/territory limits, content integrity, account agreements, and removal duties. A working key or this adapter does not establish compliance.`, urls: [termsUrl, apiBibleCommercialGuide] },
          { code: "api-bible-ai", level: "required", appliesTo: "all", text: `${usage.ai.prompt.reason} ${usage.ai.training.reason} Confirm audio and export permissions separately.`, urls: [apiBibleFAQ, termsUrl] },
        ],
      };
    }),
    getPassageDisplay: Effect.fn("apiBible.getPassageDisplay")(function*(id: string, passageId: string) {
      if (!copyrightUrl) return yield* new ScriptureError({ code: "unsupported", message: "Set copyrightUrl to your app's full publisher copyright page before displaying API.Bible Scripture." });
      const { book, first, nativeId, introduction } = yield* nativePassage(passageId);
      const { data: bible, expiresAt } = yield* details(id);
      const params: Rendering = { ...rendering, contentType: "html", includeNotes: true, includeVerseSpans: true };
      const { data, meta } = yield* send(passageCall("apiBible.passageDisplay", id, nativeId, first === undefined, params)).pipe(Effect.flatMap(response(HtmlContent)));
      if (data.bibleId !== id || (introduction && data.id.toLowerCase() !== nativeId.toLowerCase())) return yield* invalid();
      const { html, verseIds, conflictingVerses } = sanitizePassage(data.content, {
        allowedTags: ["p", "span", "sup", "br", "div", "section", "h1", "h2", "h3", "h4", "h5", "h6", "em", "strong", "i", "b", "table", "thead", "tbody", "tfoot", "tr", "th", "td"],
        allowedAttributes: { "*": ["class", "dir", "lang", "data-verse-id", "data-verse-org-ids", "data-number", "data-sid", "data-vid"], th: ["colspan", "rowspan"], td: ["colspan", "rowspan"] },
      }, "api-bible", book, data.reference, [], introduction ? `${book}.INTRO` : undefined);
      if (conflictingVerses) return yield* invalid();
      if (!introduction) yield* validateCoverage(verseIds, nativeId, data.id, data.verseCount);
      const notice = plainNotice(data.copyright);
      const edition = version(bible);
      const label = edition.abbreviation || edition.title;
      return {
        html, reference: data.reference, version: edition,
        attribution: `${notice} · ${label} · Copyright information · Source: API.Bible`,
        ...displayCredit(`${escapeHtml(notice)} · ${escapeHtml(label)} · <a data-credit="copyright" href="${escapeHtml(copyrightUrl)}">Copyright information</a>`, attributionLink("API.Bible", sourceUrl, "provider")),
        direction: direction(bible),
        containerAttributes: { class: "scripture-bible api-bible scripture-styles", lang: edition.language },
        stylesheets: [{ kind: "bible", href: scriptureStyles }],
        reporting: { kind: "api-bible-fums", token: meta.fumsToken }, cache: { expiresAt },
      };
    }),
  };
}
