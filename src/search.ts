import { Effect, Schema } from "effect";
import { ScriptureError } from "./data-types.js";
import { passageRange } from "./data-helpers.js";

const text = Schema.NonEmptyString.check(Schema.isTrimmed());
const query = Schema.Trim.check(Schema.isNonEmpty());
const pageSize = Schema.optional(Schema.Int.check(Schema.isGreaterThan(0)));
const versionId = Schema.optional(text);
const language = Schema.String.check(Schema.isPattern(/^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/));
const youversion = Schema.optional(Schema.Struct({
  intent: Schema.optional(Schema.Literals(["unknown", "text", "topical", "reference"])),
}));
const apiBible = Schema.optional(Schema.Struct({
  sort: Schema.optional(Schema.Literals(["relevance", "canonical", "reverse-canonical"])),
  range: Schema.optional(text),
  fuzziness: Schema.optional(Schema.Literals(["AUTO", "0", "1", "2"])),
}));
const Query = Schema.Union([
  Schema.Struct({ query, kind: Schema.optional(Schema.Literal("passages")), versionId, pageSize, youversion, apiBible }),
  Schema.Struct({ query, kind: Schema.Literal("images"), versionId, pageSize }),
  Schema.Struct({ query, kind: Schema.Literal("videos"), language, pageSize }),
  Schema.Struct({ query, kind: Schema.Literal("topics"), language }),
  Schema.Struct({ query, kind: Schema.Literal("all"), language, versionId, youversion }),
]);
type Query = typeof Query.Type;
export type SearchKind = NonNullable<Query["kind"]>;
type PagedKind = Exclude<SearchKind, "topics" | "all">;
declare const cursorKind: unique symbol;
/** A string on the wire. Keeping it in TypeScript preserves the kind of the next page. */
export type SearchCursor<K extends PagedKind = PagedKind> = string & { readonly [cursorKind]: K };
type SerializedCursor = string & { readonly [cursorKind]?: never };
type Keys<T> = T extends unknown ? keyof T : never;
type SearchKey = Keys<Query> | "cursor";
type Exclusive<T> = T extends unknown ? T & Partial<Record<Exclude<SearchKey, keyof T>, never>> : never;
type Requests<Id extends string> =
  Id extends "helloao" | "fetch-bible" | "bible-api" ? never :
  Id extends "api-bible" | "esv" ? Omit<Extract<Query, { kind?: "passages" }>, "youversion" | (Id extends "esv" ? "apiBible" : never)> | { cursor: SearchCursor<"passages"> | SerializedCursor } :
  Id extends "youversion" ? (Query & { apiBible?: never }) | { cursor: string } :
  Query | { cursor: string };
export type SearchOptions<Id extends string = string> = Exclusive<Requests<Id>>;
export type ClientSearchOptions<Id extends string, S> = S extends undefined ? SearchOptions<Id>
  : Exclusive<{ query: string; kind?: "passages"; versionId?: "BSB" }>;
export type SearchInput<Q> = Q & Record<Exclude<keyof Q, SearchKey>, never>;
export type SearchCapabilities = {
  readonly [kind in SearchKind]?: {
    readonly scope: "version" | "language" | "version-and-language";
    /** Absent for unpaged results. Always follow nextCursor, even on a short page. */
    readonly maxPageSize?: number;
  };
};
export type PassageHit = { sourceId: string; passageId?: string; reference?: string };
export type ImageHit = { id: string; passageId: string };
export type VideoSummary = { id: string };
export type VideoHit = VideoSummary & { title: string; passageIds?: readonly string[] };
export type TopicHit = { text: string; subtopics: readonly string[] };
type Collections = {
  passages: { items: readonly PassageHit[]; total?: number };
  images: { items: readonly ImageHit[] };
  videos: { items: readonly VideoHit[] };
  topics: { items: readonly TopicHit[] };
  all: {
    passages: readonly PassageHit[];
    images: readonly ImageHit[];
    videos: readonly VideoSummary[];
    topics: readonly TopicHit[];
  };
};
type ResultData<K extends SearchKind> = Collections[K] & {
  kind: K;
  feedback?: { didYouMean?: readonly string[]; searchInsteadFor?: string; resolvedIntent?: string };
};
export type SearchResult<K extends SearchKind = SearchKind> = K extends SearchKind ? ResultData<K> & {
  provider: string;
  query: string;
  nextCursor: K extends PagedKind ? SearchCursor<K> | null : null;
} & (K extends "topics" | "videos" ? {} : { versionId: string }) : never;

type CursorResult<C extends string> = C extends SearchCursor<infer K> ? K : PagedKind;
export type SearchResponse<Q, Id extends string = string> = SearchResult<
  Q extends { cursor: infer C extends string } ? Id extends "api-bible" | "esv" ? "passages" : CursorResult<C> :
  Q extends { kind: infer K extends SearchKind } ? K : "passages"
>;

type ProviderResult = { [K in SearchKind]: ResultData<K> & { nextToken?: string | null } }[SearchKind];

export interface ProviderSearch {
  readonly capabilities: SearchCapabilities;
  run(options: Query, token?: string): Effect.Effect<ProviderResult, ScriptureError>;
}

const Cursor = Schema.Struct({ cursor: Schema.fromJsonString(Schema.Struct({ provider: text, options: Query, token: Schema.NonEmptyString })) });
const decode = Schema.decodeUnknownEffect(Schema.Union([Query, Cursor]), { onExcessProperty: "error" });
const invalid = () => new ScriptureError({ code: "invalid_reference", message: "Check the search query, page size and cursor." });
export const unsupportedSearch = () => new ScriptureError({ code: "unsupported", message: "The selected provider does not support this search or its options." });

export const search = Effect.fnUntraced(function*(provider: string, defaultVersionId: string, adapter: ProviderSearch, input: SearchOptions) {
  const request = yield* decode(input).pipe(Effect.mapError(invalid));
  const { options, token } = "cursor" in request ? request.cursor : { options: request, token: undefined };
  if ("cursor" in request && request.cursor.provider !== provider) return yield* invalid();
  const kind = options.kind ?? "passages";
  const capability = adapter.capabilities[kind];
  if (!capability) return yield* unsupportedSearch();
  const pageSize = "pageSize" in options ? options.pageSize : undefined;
  if (!capability.maxPageSize && (token || pageSize)) return yield* unsupportedSearch();
  if (pageSize && capability.maxPageSize && pageSize > capability.maxPageSize) return yield* invalid();
  const resolved = capability.scope === "language" ? options : {
    ...options, versionId: ("versionId" in options ? options.versionId : undefined) ?? defaultVersionId,
  };
  const { nextToken, ...result } = yield* adapter.run(resolved, token);
  if (result.kind !== kind || (nextToken && (!capability.maxPageSize || nextToken === token))) {
    return yield* new ScriptureError({ code: "invalid_response", message: "The provider returned the wrong search kind or an invalid continuation." });
  }
  return {
    provider, query: options.query, ...result,
    ...("versionId" in resolved && { versionId: resolved.versionId }),
    nextCursor: nextToken ? JSON.stringify({ provider, options: resolved, token: nextToken }) : null,
  };
});

/** Preserve source IDs even when search cannot project them to single-chapter passage IDs. */
export const passageHit = Effect.fnUntraced(function*(sourceId: string, id = sourceId, reference?: string) {
  const valid = yield* Effect.isSuccess(passageRange(id));
  return { sourceId, ...(valid && { passageId: id }), ...(reference && { reference }) };
});
