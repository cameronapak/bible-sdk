import { Effect, Schema } from "effect";
import { ScriptureError } from "../data-types.js";
import { decodeResponse } from "../runtime.js";
import { passageHit, unsupportedSearch, type ProviderSearch } from "../search.js";

const strings = Schema.Array(Schema.String);
const nullable = Schema.optional(Schema.NullOr(Schema.String));
const Results = Schema.Struct({
  verses: Schema.optional(Schema.Array(Schema.Struct({ reference: Schema.NonEmptyString }))),
  images: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.NonEmptyString, passage_id: Schema.NonEmptyString }))),
  topics: Schema.optional(Schema.Array(Schema.Struct({ text: Schema.NonEmptyString, subtopics: strings }))),
  videos: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.NonEmptyString, title: Schema.optional(Schema.String), passage_ids: Schema.optional(Schema.NullOr(strings)) }))),
  user_intent: nullable, search_instead_for: nullable, did_you_mean: Schema.optional(strings), next_page_token: nullable,
});
const routes = { passages: "verses", images: "images", videos: "videos", topics: "topics", all: "unified" } as const;
type Get = (operation: string, path: string, params: Record<string, string | undefined>, language?: string) => Effect.Effect<unknown, ScriptureError>;

export function youversionSearch(connection: (id?: string) => Effect.Effect<string, ScriptureError>, get: Get): ProviderSearch {
  return {
    capabilities: {
      passages: { scope: "version", maxPageSize: 99 },
      images: { scope: "version", maxPageSize: 99 },
      videos: { scope: "language", maxPageSize: 99 },
      topics: { scope: "language" },
      all: { scope: "version-and-language" },
    },
    run: Effect.fn("youversion.search")(function*(options, token) {
      if ("apiBible" in options && options.apiBible) return yield* unsupportedSearch();
      const { query, kind = "passages" } = options;
      const segments = typeof Intl.Segmenter === "function" ? new Intl.Segmenter().segment(query) : query;
      let count = 0;
      for (const _ of segments) if (++count > 100) return yield* new ScriptureError({ code: "invalid_reference", message: "YouVersion accepts up to 100 search characters." });
      const versionId = "versionId" in options ? options.versionId : undefined;
      yield* connection(versionId);
      const route = routes[kind];
      const pageSize = options.kind === "topics" || options.kind === "all" ? undefined : options.pageSize ?? 25;
      const data = yield* get("youversion.search", `/search-${route}`, {
        query, bible_id: versionId,
        user_intent: "youversion" in options ? options.youversion?.intent : undefined,
        "language_ranges[]": options.kind === "topics" || options.kind === "all" ? options.language : undefined,
        page_size: pageSize?.toString(),
        page_token: token,
      }, options.kind === "videos" ? options.language : undefined).pipe(Effect.flatMap(decodeResponse(Results)));
      const { verses, images, videos, topics, user_intent, search_instead_for, did_you_mean } = data;
      if ((route === "unified" ? !verses || !images || !videos || !topics : !data[route])
        || (kind === "videos" && videos?.some(v => v.title === undefined))) {
        return yield* new ScriptureError({ code: "invalid_response", message: "YouVersion omitted requested search results." });
      }
      return {
        ...(versionId && { versionId }),
        passages: yield* Effect.forEach(verses ?? [], ({ reference }) => passageHit(reference)),
        ...(images && { images: images.map(({ id, passage_id }) => ({ id, passageId: passage_id })) }),
        ...(videos && { videos: videos.map(({ id, title, passage_ids }) => ({ id, ...(title !== undefined && { title }), ...(passage_ids && { passageIds: passage_ids }) })) }),
        ...(topics && { topics }),
        ...(user_intent || search_instead_for || did_you_mean?.length ? { feedback: {
          ...(user_intent && { resolvedIntent: user_intent }), ...(search_instead_for && { searchInsteadFor: search_instead_for }),
          ...(did_you_mean?.length && { didYouMean: did_you_mean }),
        } } : {}),
        nextToken: pageSize ? data.next_page_token : null,
      };
    }),
  };
}
