import { Effect, Schema } from "effect";
import { audioUrl, catalogAudio, invalidAudio, optionalTimings, timingHint, type AudioSource, type ProviderAudio } from "../audio.js";
import type { ScriptureError } from "../data-types.js";
import { decodeResponse } from "../runtime.js";

const page = decodeResponse(Schema.Struct({
  data: Schema.Array(Schema.Struct({
    id: Schema.NonEmptyString.check(Schema.isPattern(/^(?!\.{1,2}$).+$/)), stable_id: Schema.NonEmptyString,
    title: Schema.NonEmptyString, bible_ids: Schema.Array(Schema.Int), has_timings: timingHint,
    copyright: Schema.NullOr(Schema.String),
  })),
  next_page_token: Schema.optional(Schema.NullOr(Schema.String)),
}));
const chapter = decodeResponse(Schema.Struct({
  passage_id: Schema.NonEmptyString, duration_ms: Schema.Int.check(Schema.isGreaterThan(0)),
  playback_sources: Schema.Array(Schema.Struct({ format: Schema.NonEmptyString, url: audioUrl })),
  timings: optionalTimings(Schema.Struct({ passage_id: Schema.NonEmptyString, start_ms: Schema.Int, end_ms: Schema.Int })),
}));

type Get = (operation: string, path: string, query?: Record<string, string | undefined>) => Effect.Effect<unknown, ScriptureError>;
export function youversionAudio(connection: (id: string) => Effect.Effect<string, ScriptureError>, get: Get, api: string): ProviderAudio {
  const catalog = Effect.fn("youversion.recordings")(function*(versionId: string, _chapterId: string, recordingId?: string) {
    yield* connection(versionId);
    const seen = new Set<string>();
    const recordings = [];
    let token: string | undefined;
    do {
      const raw = yield* get("youversion.audioBibles", "/audio-bibles", { bible_id: versionId, page_size: "99", page_token: token });
      if (raw === undefined) break;
      const result = yield* page(raw);
      for (const item of result.data) {
        if (!item.bible_ids.includes(Number(versionId))) return yield* invalidAudio();
        recordings.push({
          routeId: item.id,
          recording: { recordingId: item.stable_id, title: item.title, copyright: item.copyright ?? undefined, hasTimings: item.has_timings },
        });
      }
      if (recordingId && result.data.some(item => item.stable_id === recordingId)) break;
      token = result.next_page_token || undefined;
      if (token && seen.has(token)) return yield* invalidAudio();
      if (token) seen.add(token);
    } while (token);
    return recordings;
  });
  return catalogAudio(catalog, Effect.fn("youversion.audioChapter")(function*({ routeId }, chapterId) {
    const [book, number] = chapterId.split(".");
    const path = `/audio-bibles/${encodeURIComponent(routeId)}/books/${book}/chapters/${number}`;
    const data = yield* get("youversion.audioChapter", path).pipe(Effect.flatMap(chapter));
    if (data.passage_id !== chapterId) return yield* invalidAudio();
    return {
      delivery: { kind: "stream" as const, sources: data.playback_sources.filter((s): s is AudioSource => s.format === "mp3" || s.format === "hls") },
      durationMs: data.duration_ms,
      timings: (data.timings ?? []).map(t => ({ passageId: t.passage_id, startMs: t.start_ms, endMs: t.end_ms })),
    };
  }), api === "https://api.youversion.com/v1" || api === "https://api-dev.youversion.com/v1"
    ? () => ({ reason: "YouVersion returned this playable chapter for the current app. Honor the applicable content license." })
    : undefined);
}
