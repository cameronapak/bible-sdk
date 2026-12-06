import { Effect, Schema } from "effect";
import { ScriptureError } from "../data-types.js";
import { passageRange } from "../data-helpers.js";
import { decodeResponse, request } from "../runtime.js";

const nonNegative = Schema.Number.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0));
const nullableText = Schema.optional(Schema.NullOr(Schema.String));
const image = Schema.Struct({
  id: Schema.NonEmptyString, image_url: Schema.NonEmptyString, passage_id: Schema.NonEmptyString,
  attribution: Schema.String, language_tag: Schema.NonEmptyString,
  width: Schema.Int.check(Schema.isGreaterThan(0)), height: Schema.Int.check(Schema.isGreaterThan(0)),
  aspect_ratio: Schema.Number.check(Schema.isFinite(), Schema.isGreaterThan(0)),
});
const playback = Schema.Struct({ url: Schema.NonEmptyString, format: Schema.NonEmptyString });
const video = Schema.Struct({
  id: Schema.NonEmptyString, title: nullableText, description: nullableText, organization_id: nullableText,
  passage_ids: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
  language_tag: nullableText, runtime: Schema.optional(Schema.NullOr(nonNegative)), orientation: nullableText,
  thumbnail: Schema.optional(Schema.NullOr(Schema.Struct({
    url: Schema.NonEmptyString, width: Schema.optional(Schema.NullOr(nonNegative)), height: Schema.optional(Schema.NullOr(nonNegative)),
  }))),
  playback_sources: Schema.Array(playback), playback_preview_sources: Schema.Array(playback), share_url: nullableText,
});

export type YouVersionImage = typeof image.Type;
export type YouVersionVideo = typeof video.Type;
export type YouVersionMediaPage<T> = { readonly data: readonly T[]; readonly next_page_token: string | null; readonly total_size?: number | null };
type PageOptions = { pageSize?: number; pageToken?: string | null };
export type YouVersionImagesOptions = PageOptions & { passageId?: string; languageRanges?: readonly string[] };
export type YouVersionVideoOptions = { acceptLanguage?: string };
export type YouVersionVideosOptions = PageOptions & YouVersionVideoOptions & {
  organizationIds?: readonly string[]; playlistIds?: readonly number[]; languageRanges?: readonly string[]; runtimeRanges?: readonly string[];
};

const invalidInput = (message: string) => new ScriptureError({ code: "invalid_reference", message });
const resourcePath = (collection: string, id: string) => Effect.try({
  try: () => {
    if (!id.trim() || id === "." || id === "..") throw new Error();
    return `/v1/${collection}/${encodeURIComponent(id)}`;
  },
  catch: () => invalidInput("Use an opaque YouVersion media ID from an API response."),
});
const pagination = Effect.fnUntraced(function*({ pageSize, pageToken }: PageOptions) {
  if (pageSize !== undefined && (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 99)) {
    return yield* invalidInput("Use a YouVersion media page size between 1 and 99.");
  }
  return {
    ...(pageSize === undefined ? {} : { page_size: pageSize }),
    ...(pageToken == null ? {} : { page_token: pageToken }),
  };
});
const collection = <S extends Schema.Constraint & { DecodingServices: never }>(item: S) => {
  const decode = decodeResponse(Schema.Struct({
    data: Schema.Array(item), next_page_token: nullableText,
    total_size: Schema.optional(Schema.NullOr(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)))),
  }));
  return (value: unknown) => decode(value === undefined || value === "" ? { data: [] } : value).pipe(
    Effect.map(({ next_page_token, ...page }) => ({ ...page, next_page_token: next_page_token ?? null })),
  );
};
const languageHeader = (acceptLanguage?: string) => acceptLanguage === undefined ? undefined : { "Accept-Language": acceptLanguage };

type MediaTransport = {
  get(path: string, params?: Record<string, string | number | string[] | number[]>, headers?: Record<string, string>): Promise<unknown>;
};

export function youVersionMedia(connection: () => Effect.Effect<{ client: MediaTransport }, ScriptureError>) {
  return {
    listImages: Effect.fn("youversion.listImages")(function*(options: YouVersionImagesOptions = {}) {
      const { passageId, languageRanges } = options;
      if (passageId !== undefined && (yield* passageRange(passageId)).first === undefined) {
        return yield* invalidInput("Filter YouVersion images by a verse or range, not a whole chapter.");
      }
      const page = yield* pagination(options);
      const { client } = yield* connection();
      return yield* request("youversion.images", () => client.get("/v1/images", {
        ...page,
        ...(passageId === undefined ? {} : { passage_id: passageId }),
        ...(languageRanges === undefined ? {} : { "language_ranges[]": [...languageRanges] }),
      })).pipe(Effect.flatMap(collection(image)));
    }),
    getImage: Effect.fn("youversion.getImage")(function*(id: string) {
      const path = yield* resourcePath("images", id);
      const { client } = yield* connection();
      return yield* request("youversion.image", () => client.get(path)).pipe(Effect.flatMap(decodeResponse(image)));
    }),
    listVideos: Effect.fn("youversion.listVideos")(function*(options: YouVersionVideosOptions = {}) {
      const { acceptLanguage, organizationIds, playlistIds, languageRanges, runtimeRanges } = options;
      const page = yield* pagination(options);
      const { client } = yield* connection();
      return yield* request("youversion.videos", () => client.get("/v1/videos", {
        ...page,
        ...(organizationIds === undefined ? {} : { "organization_ids[]": [...organizationIds] }),
        ...(playlistIds === undefined ? {} : { "playlist_ids[]": [...playlistIds] }),
        ...(languageRanges === undefined ? {} : { "language_ranges[]": [...languageRanges] }),
        ...(runtimeRanges === undefined ? {} : { "runtime_ranges[]": [...runtimeRanges] }),
      }, languageHeader(acceptLanguage))).pipe(Effect.flatMap(collection(video)));
    }),
    getVideo: Effect.fn("youversion.getVideo")(function*(id: string, { acceptLanguage }: YouVersionVideoOptions = {}) {
      const path = yield* resourcePath("videos", id);
      const { client } = yield* connection();
      return yield* request("youversion.video", () => client.get(path, undefined, languageHeader(acceptLanguage))).pipe(
        Effect.flatMap(decodeResponse(video)),
      );
    }),
  };
}
