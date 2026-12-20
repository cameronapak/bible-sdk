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
export type SearchOptions = Query | { cursor: string };
export type SearchCapabilities = {
  readonly kinds: readonly NonNullable<Query["kind"]>[];
  readonly maxPageSize: number;
};
export type SearchResult = {
  provider: string;
  query: string;
  versionId?: string;
  passages: readonly { sourceId: string; passageId?: string; reference?: string }[];
  images?: readonly { id: string; passageId: string }[];
  videos?: readonly { id: string; title?: string; passageIds?: readonly string[] }[];
  topics?: readonly { text: string; subtopics: readonly string[] }[];
  feedback?: { didYouMean?: readonly string[]; searchInsteadFor?: string; resolvedIntent?: string };
  total?: number;
  nextCursor: string | null;
};

export interface ProviderSearch extends SearchCapabilities {
  run(options: Query, token?: string): Effect.Effect<Omit<SearchResult, "provider" | "query" | "nextCursor"> & { nextToken?: string | null }, ScriptureError>;
}

const Cursor = Schema.Struct({ cursor: Schema.fromJsonString(Schema.Struct({ provider: text, options: Query, token: text })) });
const decode = Schema.decodeUnknownEffect(Schema.Union([Query, Cursor]), { onExcessProperty: "error" });
const invalid = () => new ScriptureError({ code: "invalid_reference", message: "Check the search query, page size and cursor." });
export const unsupportedSearch = () => new ScriptureError({ code: "unsupported", message: "The selected provider does not support this search or its options." });

export const search = Effect.fnUntraced(function*(provider: string, defaultVersionId: string, adapter: ProviderSearch, input: SearchOptions) {
  const request = yield* decode(input).pipe(Effect.mapError(invalid));
  const { options, token } = "cursor" in request ? request.cursor : { options: request, token: undefined };
  if ("cursor" in request && request.cursor.provider !== provider) return yield* invalid();
  if (!adapter.kinds.includes(options.kind ?? "passages")) return yield* unsupportedSearch();
  if (options.kind === "topics" || options.kind === "all") {
    if (token) return yield* invalid();
  } else if (options.pageSize && options.pageSize > adapter.maxPageSize) return yield* invalid();
  const resolved = options.kind === "topics" || options.kind === "videos" ? options : { ...options, versionId: options.versionId ?? defaultVersionId };
  const { nextToken, ...result } = yield* adapter.run(resolved, token);
  if (nextToken && nextToken === token) return yield* new ScriptureError({ code: "invalid_response", message: "The search page did not advance." });
  return {
    provider, query: options.query, ...result,
    nextCursor: nextToken ? JSON.stringify({ provider, options: resolved, token: nextToken }) : null,
  } satisfies SearchResult;
});

/** Keep provider identifiers even when they cannot go through getPassage (e.g. cross-chapter ranges). */
export const passageHit = Effect.fnUntraced(function*(sourceId: string, id = sourceId, reference?: string) {
  const valid = yield* Effect.isSuccess(passageRange(id));
  return { sourceId, ...(valid && { passageId: id }), ...(reference && { reference }) };
});
