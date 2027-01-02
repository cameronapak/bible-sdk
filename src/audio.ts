import { Clock, Effect, Option, Schema } from "effect";
import { ScriptureError, ScripturePassage, type BibleDataProvider, type VersionUsage } from "./data-types.js";
import { introBook, passageRange, unsupportedIntroduction } from "./data-helpers.js";
import { request } from "./runtime.js";
import type { BibleProvider } from "./providers.js";
import { usableSource } from "./usage.js";

export type RecordingOptions = { versionId?: string; passageId: string };
export type AudioOptions = RecordingOptions & { recordingId: string };
export type BibleRecording = {
  provider: string; versionId: string; recordingId: string; title: string;
  copyright?: string;
  /** Catalog hint during discovery. Resolved audio reports the actual presence of validated cues. */
  hasTimings?: boolean;
};
/** Milliseconds from the start of the resource. A null end means end of media. */
export type AudioCue = { passageId: string; startMs: number; endMs: number | null };
export type AudioSource = { format: "mp3" | "hls"; url: string };
type Delivery = { kind: "stream"; sources: readonly AudioSource[] } | {
  kind: "server";
  /** API.Bible acquisition only. Never forward this URL to a browser. */
  resourceUrl(): string;
  /** Unix milliseconds. */
  expiresAt: number;
};
type Section = { id: string; firstVerseId: string; lastVerseId: string };
/** Supplied by the adapter for this exact delivery, never inferred from the URL. */
const playback = Schema.Struct({
  status: Schema.Literals(["allowed", "prohibited", "unknown", "conflicting"]),
  expiresAt: Schema.optional(Schema.Int),
  withdrawal: Schema.optional(Schema.instanceOf(AbortSignal)),
  copyrightUrl: Schema.optional(Schema.String),
  recordingTitle: Schema.optional(Schema.NonEmptyString),
  reportingHandled: Schema.optional(Schema.Boolean),
});
type Resource = {
  /** Covers every byte of the delivered chapter or section. Timings only guide playback. */
  playback?: typeof playback.Type;
  delivery: Delivery; timings: readonly AudioCue[]; durationMs?: number; section?: Section; copyright?: string;
  reporting?: ScripturePassage["reporting"];
};
export type BibleAudio = BibleRecording & Resource & {
  hasTimings: boolean;
  requestedPassageId: string;
  scope: { kind: "chapter"; passageId: string } | ({ kind: "clip" } & AudioCue) | ({ kind: "section" } & Section);
};
type Recording = Omit<BibleRecording, "provider" | "versionId">;
export type ProviderAudio = {
  listRecordings(versionId: string, chapterId: string): Effect.Effect<readonly Recording[], ScriptureError>;
  getAudio(versionId: string, chapterId: string, recordingId: string): Effect.Effect<Recording & Resource, ScriptureError>;
};

export const audioUrl = Schema.NonEmptyString.check(Schema.makeFilter(value => /^https:\/\/[^/\\\s]/i.test(value) && usableSource(value)));
export const invalidAudio = () => new ScriptureError({ code: "invalid_response", message: "The provider returned inconsistent audio data." });
const unavailable = () => new ScriptureError({ code: "unavailable", message: "This recording is unavailable for the selected edition or chapter." });

function duplicates(items: readonly Recording[]) {
  return new Set(items.map(item => item.recordingId)).size !== items.length;
}

/** Recheck catalog access at resolution. Only the adapter sees private route IDs and media links. */
export function catalogAudio<Row extends { recording: Recording }>(
  catalog: (versionId: string, chapterId: string, target?: string) => Effect.Effect<readonly Row[], ScriptureError>,
  resolve: (row: Row, chapterId: string) => Effect.Effect<Resource, ScriptureError>,
): ProviderAudio {
  const chapterCatalog = Effect.fnUntraced(function*(versionId: string, chapterId: string, target?: string) {
    if (introBook(chapterId)) return yield* unsupportedIntroduction();
    const { first } = yield* passageRange(chapterId);
    if (first !== undefined) return yield* new ScriptureError({ code: "invalid_reference", message: "Use a whole chapter ID for provider audio operations." });
    return yield* catalog(versionId, chapterId, target);
  });
  return {
    listRecordings: (versionId, chapterId) => chapterCatalog(versionId, chapterId).pipe(Effect.map(rows => rows.map(row => row.recording))),
    getAudio: Effect.fnUntraced(function*(versionId, chapterId, recordingId) {
      const rows = yield* chapterCatalog(versionId, chapterId, recordingId);
      if (duplicates(rows.map(row => row.recording))) return yield* invalidAudio();
      const row = rows.find(row => row.recording.recordingId === recordingId);
      if (!row) return yield* unavailable();
      return { ...row.recording, ...yield* resolve(row, chapterId) };
    }),
  };
}

export const timingHint = Schema.optional(Schema.Boolean.pipe(Schema.catchDecoding(() => Effect.succeed(Option.none()))));

export const optionalTimings = <S extends Schema.Constraint>(cue: S) => Schema.optional(
  Schema.Array(cue).pipe(Schema.catchDecoding(() => Effect.succeed(Option.some([])))),
);

const recording = Schema.Struct({
  provider: Schema.NonEmptyString, versionId: Schema.NonEmptyString, recordingId: Schema.NonEmptyString,
  title: Schema.NonEmptyString, copyright: Schema.optional(Schema.String), hasTimings: timingHint,
});
export const audioSection = Schema.Struct({ id: Schema.NonEmptyString, firstVerseId: Schema.NonEmptyString, lastVerseId: Schema.NonEmptyString });
const stream = Schema.Struct({
  playback: Schema.optional(playback),
  ...recording.fields, requestedPassageId: Schema.NonEmptyString,
  scope: Schema.Union([
    Schema.Struct({ kind: Schema.Literal("chapter"), passageId: Schema.NonEmptyString }),
    Schema.Struct({ kind: Schema.Literal("section"), ...audioSection.fields }),
  ]),
  delivery: Schema.Struct({ kind: Schema.Literal("stream"), sources: Schema.Array(Schema.Struct({ format: Schema.Literals(["mp3", "hls"]), url: audioUrl })) }),
  durationMs: Schema.optional(Schema.Int.check(Schema.isGreaterThan(0))),
  timings: optionalTimings(Schema.Struct({ passageId: Schema.NonEmptyString, startMs: Schema.Int, endMs: Schema.NullOr(Schema.Int) })),
  section: Schema.optional(audioSection),
  reporting: ScripturePassage.fields.reporting,
});

/** A host bridge delivers an authorized chapter stream, never a server acquisition URL. */
export function displayAudio(provider: BibleProvider): ProviderAudio | undefined {
  const bridge = provider.audio;
  if (!bridge) return provider.effects?.audio;
  return {
    listRecordings: Effect.fnUntraced(function*(versionId, passageId) {
      if (introBook(passageId)) return yield* unsupportedIntroduction();
      const raw = yield* request("custom.listRecordings", () => bridge.listRecordings({ versionId, passageId }), false);
      const rows = yield* Schema.decodeUnknownEffect(Schema.Array(recording))(raw).pipe(Effect.mapError(invalidAudio));
      if (rows.some(row => row.provider !== provider.id || row.versionId !== versionId)) return yield* invalidAudio();
      return rows;
    }),
    getAudio: Effect.fnUntraced(function*(versionId, passageId, recordingId) {
      if (introBook(passageId)) return yield* unsupportedIntroduction();
      const raw = yield* request("custom.getAudio", () => bridge.getAudio({ versionId, passageId, recordingId }), false);
      const { scope, section, ...data } = yield* Schema.decodeUnknownEffect(stream)(raw).pipe(Effect.mapError(invalidAudio));
      if (data.provider !== provider.id || data.versionId !== versionId || data.requestedPassageId !== passageId || data.recordingId !== recordingId) return yield* invalidAudio();
      if (provider.id === "api-bible" && (!data.reporting || !data.copyright?.trim())) return yield* invalidAudio();
      const resource = { ...data, timings: data.timings ?? [] };
      if (scope.kind === "chapter") {
        if (section || scope.passageId !== passageId) return yield* invalidAudio();
        return resource;
      }
      const { id, firstVerseId, lastVerseId } = scope;
      if (section && (section.id !== id || section.firstVerseId !== firstVerseId || section.lastVerseId !== lastVerseId)) return yield* invalidAudio();
      return { ...resource, section: { id, firstVerseId, lastVerseId } };
    }),
  };
}

function verse(id: string, book: string) {
  const [prefix, chapter, number, ...extra] = id.split(".");
  if (prefix !== book || extra.length || ![chapter, number].every(n => /^[1-9]\d*$/.test(n) && Number.isSafeInteger(Number(n)))) return;
  return { chapter: Number(chapter), number: Number(number) };
}
type Verse = NonNullable<ReturnType<typeof verse>>;
const before = (a: Verse, b: Verse) => a.chapter < b.chapter || (a.chapter === b.chapter && a.number < b.number);

type AudioProvider = Pick<BibleDataProvider, "id" | "defaultVersionId" | "audio">;
const selectionFor = Effect.fnUntraced(function*(source: AudioProvider, { versionId = source.defaultVersionId, passageId }: RecordingOptions) {
  if (!source.audio) return yield* new ScriptureError({ code: "unsupported", message: "This provider does not support audio Bibles." });
  if (introBook(passageId)) return yield* unsupportedIntroduction();
  const { book, chapter, first, last } = yield* passageRange(passageId);
  if (typeof versionId !== "string" || !versionId || versionId.trim() !== versionId || /^\.{1,2}$/.test(versionId)) return yield* unavailable();
  const chapterId = `${book}.${chapter}`;
  return { book, chapter, chapterId, first, last, audio: source.audio, versionId, provider: source.id };
});

export const listRecordings = Effect.fn("scripture.listRecordings")(function*(source: AudioProvider, options: RecordingOptions) {
  const { audio, chapterId, provider, versionId } = yield* selectionFor(source, options);
  const items = yield* audio.listRecordings(versionId, chapterId);
  if (duplicates(items)) return yield* invalidAudio();
  return items.map((item): BibleRecording => ({ ...item, provider, versionId }));
});

export const getAudio = Effect.fn("scripture.getAudio")(function*(source: AudioProvider, { recordingId, passageId, versionId: version }: AudioOptions): Effect.fn.Return<BibleAudio & { usage: AudioUsage }, ScriptureError> {
  if (typeof recordingId !== "string" || !recordingId.trim()) return yield* unavailable();
  const selection = yield* selectionFor(source, { versionId: version, passageId });
  const { book, chapter, chapterId, first, last, audio, provider, versionId } = selection;
  const resource = yield* audio.getAudio(versionId, chapterId, recordingId);
  if (resource.recordingId !== recordingId) return yield* invalidAudio();
  const { delivery, section } = resource;
  if (delivery.kind === "server" && delivery.expiresAt <= (yield* Clock.currentTimeMillis)) return yield* unavailable();
  if (delivery.kind === "stream" && !delivery.sources.length) return yield* unavailable();
  const low = section ? verse(section.firstVerseId, book) : { chapter, number: 1 };
  const high = section ? verse(section.lastVerseId, book) : { chapter, number: Number.MAX_SAFE_INTEGER };
  if (!low || !high || before(high, low) || low.chapter > chapter || high.chapter < chapter) return yield* invalidAudio();
  if (first && (before({ chapter, number: first }, low) || before(high, { chapter, number: last! }))) return yield* unavailable();
  const { timings, bounds } = validateTimings(resource, selection, low, high) ?? { timings: [] };
  const scope: BibleAudio["scope"] = bounds ? { kind: "clip", passageId, ...bounds }
    : section ? { kind: "section", ...section } : { kind: "chapter", passageId: chapterId };
  const { playback: _, ...data } = resource;
  const usage = streamUsage({ provider, versionId, recordingId, chapterId, section, use: "stream" }, resource, yield* Clock.currentTimeMillis);
  return { ...data, provider, versionId, requestedPassageId: passageId, scope, timings, hasTimings: timings.length > 0, usage };
});

type StreamingRequest = {
  provider: string; versionId: string; recordingId: string; chapterId: string; section?: Section; use: "stream";
};
export type AudioUsage = StreamingRequest & VersionUsage["commercial"] & {
  canPlay: boolean; basis: "provider" | "unverified";
  expiresAt?: number; withdrawal?: AbortSignal; copyrightUrl?: string; recordingTitle?: string;
};

/** A timed clip still uses the entire chapter or section stream. */
function streamUsage(resource: StreamingRequest, audio: Resource, now: number): AudioUsage {
  const { provider } = resource;
  const blocked = (status: AudioUsage["status"], reason: string): AudioUsage => ({
    ...resource, status, reason, canPlay: false, basis: "unverified",
  });
  if (audio.delivery.kind !== "stream") return blocked("conditional", "Keep acquisition links on the server. Provide a licensed stream through your app.");
  const grant = audio.playback;
  if (grant?.status === "prohibited") return blocked("prohibited", "The provider excludes this stream. For excerpt-only rights, supply a licensed section stream containing only the excerpt.");
  if (grant?.status === "conflicting") return blocked("conflicting", "Resolve the conflicting streaming terms with the provider and publisher.");
  if (grant?.status !== "allowed" || !Schema.is(playback)(grant)) return blocked("unknown", "The provider did not confirm streaming access. Check the provider integration or choose another recording.");
  const { copyrightUrl, expiresAt, withdrawal, recordingTitle } = grant;
  if (withdrawal?.aborted || (expiresAt !== undefined && expiresAt <= now)) return blocked("unknown", expiredPermission);
  if (provider === "api-bible" && !audio.copyright?.trim()) return blocked("conditional", "Include the publisher’s recording copyright notice.");
  if ((provider === "api-bible" || copyrightUrl !== undefined) && (typeof copyrightUrl !== "string" || !usableSource(copyrightUrl) || !copyrightUrl.startsWith("https://"))) {
    return blocked("conditional", "Supply an HTTPS link to your full recording copyright page.");
  }
  if ((provider === "api-bible" || audio.reporting) && (!Schema.is(ScripturePassage.fields.reporting)(audio.reporting)
    || !audio.reporting?.token.trim() || grant.reportingHandled !== true)) {
    return blocked("conditional", "Set up the provider’s required reporting before streaming.");
  }
  return { ...resource, status: "allowed", basis: "provider", canPlay: true,
    expiresAt, withdrawal, copyrightUrl, recordingTitle, reason: "The provider authorized streaming this recording." };
}

export const expiredPermission = "Streaming permission expired or was withdrawn. Confirm current access before loading this recording again.";

// Discard the whole timing map on ambiguity. Partial maps can mislabel later verses.
function validateTimings({ timings, durationMs, section }: Resource, { book, chapter, first, last }: {
  book: string; chapter: number; first?: number; last?: number;
}, low: Verse, high: Verse) {
  let previous: Verse | undefined;
  let clipStart: number | undefined;
  let bounds: Pick<AudioCue, "startMs" | "endMs"> | undefined;
  const valid: AudioCue[] = [];
  for (const [index, cue] of timings.entries()) {
    const { startMs, passageId } = cue;
    const final = index === timings.length - 1;
    const endMs = final && durationMs !== undefined && cue.endMs !== null ? Math.min(cue.endMs, durationMs) : cue.endMs;
    if (!Number.isSafeInteger(startMs) || startMs < 0 || (durationMs !== undefined && startMs >= durationMs) || (endMs === null ? !final
      : !Number.isSafeInteger(endMs) || endMs <= startMs || (durationMs !== undefined && endMs > durationMs))
      || (index && timings[index - 1].endMs! > startMs)) return;
    valid.push({ passageId, startMs, endMs });
    // A joined cue can only start or end a clip at its outer edges.
    for (const [i, id] of passageId.split("+").entries()) {
      const current = verse(id, book);
      if (!current || before(current, low) || before(high, current) || (previous && !before(previous, current))) return;
      if (previous && current.number !== previous.number + 1) clipStart = undefined;
      if (!i && current.chapter === chapter && current.number === first) clipStart = startMs;
      previous = current;
    }
    if (endMs === null && section && previous && before(previous, high)) return;
    if (clipStart !== undefined && previous?.chapter === chapter && previous.number === last) bounds = { startMs: clipStart, endMs };
  }
  return { timings: valid, bounds };
}
