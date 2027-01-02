import { Clock, Effect, Layer, Schema } from "effect";
import { createAOLabProvider, aoLabProvider, listBooksEffect, type BibleProvider } from "./providers.js";
import { BibleBook, BibleChapter, BibleSource, BibleVersion, CalendarDate, DailyVerseReference, ScriptureError, ScripturePassage, VerseOfTheDay, VersionUsage, type BibleDataProvider, type GetPassageOptions, type VerseOfTheDayOptions } from "./data-types.js";
import { bookId, passageRange, passageTarget, providerCache, unsupportedIntroduction } from "./data-helpers.js";
import { decodeResponse as response, request } from "./runtime.js";
import { displayAudio, getAudio, listRecordings, type RecordingOptions, type AudioOptions } from "./audio.js";
export type { AudioCue, AudioOptions, AudioSource, AudioUsage, BibleAudio, BibleRecording, ProviderAudio, RecordingOptions } from "./audio.js";
import { usableSource } from "./usage.js";
export { usageKeys } from "./data-types.js";
export { usageDecisions } from "./usage.js";
import { search, type ClientSearchOptions, type SearchInput, type SearchOptions, type SearchResponse } from "./search.js";
import type { LocalSearch } from "./local-search.js";
export type { ImageHit, PassageHit, ProviderSearch, SearchCapabilities, SearchCursor, SearchKind, SearchOptions, SearchResult, TopicHit, VideoHit, VideoSummary } from "./search.js";

export { BibleBook, BibleChapter, BibleSource, BibleVersion, DailyVerseReference, DisplayInstruction, ScriptureError, ScriptureErrorCode, ScripturePassage, VerseOfTheDay, VersionUsage } from "./data-types.js";
export type { BibleDataProvider, BibleDisplayProvider, GetPassageOptions, VerseOfTheDayOptions } from "./data-types.js";
export { RequestPolicy } from "./runtime.js";
export { findReferences, type FoundReference } from "./find.js";

/** Check USFM syntax, range bounds and introduction IDs without consulting a provider. */
export const validatePassageId = (passageId: string) => Effect.asVoid(passageTarget(passageId, true));

const VersionId = Schema.NonEmptyString.check(Schema.isTrimmed());
const version = (provider: BibleDataProvider, value?: string) => Schema.decodeUnknownEffect(VersionId)(value ?? provider.defaultVersionId).pipe(
  Effect.mapError((cause) => new ScriptureError({ code: "unavailable", message: "Set a provider-specific version ID.", cause })),
);
const withoutNotes = ({ notes: _, ...passage }: ScripturePassage): ScripturePassage => passage;

/** Service-based programs can use a test or application Layer without constructing a client. */
export const scripture = {
  listRecordings: (options: RecordingOptions) => Effect.flatMap(BibleSource, source => listRecordings(source, options)),
  getAudio: (options: AudioOptions) => Effect.flatMap(BibleSource, source => getAudio(source, options)),
  checkUsage: Effect.fn("scripture.checkUsage")(function*(options: AudioOptions & { use: "stream" }) {
    if (options.use !== "stream") return yield* new ScriptureError({ code: "unsupported", message: "Only streaming checks are supported." });
    return (yield* getAudio(yield* BibleSource, options)).usage;
  }),
  search: Effect.fn("scripture.search")(function*<Q extends SearchOptions>(options: SearchInput<Q>) {
    const source = yield* BibleSource;
    if (!source.search) return yield* new ScriptureError({ code: "unsupported", message: `${source.id} has no native search. Select YouVersion or API.Bible for search.` });
    const page = yield* search(source.id, source.defaultVersionId, source.search, options);
    // The adapter's kind is checked against the decoded request, including resumed cursors.
    return page as SearchResponse<Q>;
  }),
  listVersions: Effect.fn("scripture.listVersions")(function*() {
    const source = yield* BibleSource;
    return yield* source.listVersions().pipe(Effect.flatMap(response(Schema.Array(BibleVersion))));
  }),
  getUsage: Effect.fn("scripture.getUsage")(function*({ versionId }: { versionId?: string } = {}) {
    const source = yield* BibleSource;
    if (!source.getUsage) return yield* new ScriptureError({ code: "unsupported", message: "This provider has no usage guidance." });
    const id = yield* version(source, versionId);
    const usage = yield* source.getUsage(id).pipe(Effect.flatMap(response(VersionUsage)));
    if (usage.provider !== source.id || usage.version.id !== id) return yield* new ScriptureError({ code: "invalid_response", message: "Usage guidance belongs to a different provider or edition." });
    // Publisher links are untrusted metadata. Keep the guidance even when a link is unusable.
    return { ...usage, sources: usage.sources.filter(({ url }) => usableSource(url)) };
  }),
  listBooks: Effect.fn("scripture.listBooks")(function*({ versionId }: { versionId?: string } = {}) {
    const source = yield* BibleSource;
    const id = yield* version(source, versionId);
    return yield* source.listBooks(id).pipe(Effect.flatMap(response(Schema.Array(BibleBook))));
  }),
  listChapters: Effect.fn("scripture.listChapters")(function*({ versionId, bookId: book }: { versionId?: string; bookId: string }) {
    const source = yield* BibleSource;
    const id = yield* version(source, versionId);
    yield* bookId(book);
    return yield* source.listChapters(id, book).pipe(Effect.flatMap(response(Schema.Array(BibleChapter))));
  }),
  getPassage: Effect.fn("scripture.getPassage")(function*({ versionId, passageId, includeNotes = false, noncommercial }: GetPassageOptions) {
    const source = yield* BibleSource;
    const target = yield* passageTarget(passageId, source.crossChapter);
    if (target.kind === "intro" && !source.introductions) return yield* unsupportedIntroduction();
    const id = yield* version(source, versionId);
    const passage = yield* source.getPassageData(id, passageId, { includeNotes, noncommercial }).pipe(Effect.flatMap(response(ScripturePassage)));
    return includeNotes ? { ...passage, notes: passage.notes ?? [] } : withoutNotes(passage);
  }),
  getVerseOfTheDay: Effect.fn("scripture.getVerseOfTheDay")(function*({ versionId, date, calendarSource = "provider" }: VerseOfTheDayOptions = {}) {
    const now = new Date(yield* Clock.currentTimeMillis);
    const calendarDate = yield* Schema.decodeUnknownEffect(CalendarDate)(date ?? `${String(now.getFullYear()).padStart(4, "0")}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`).pipe(
      Effect.mapError((cause) => new ScriptureError({ code: "invalid_reference", message: "Use a valid YYYY-MM-DD calendar date.", cause })),
    );
    const source = yield* BibleSource;
    const id = yield* version(source, versionId);
    yield* Schema.decodeUnknownEffect(Schema.Literals(["provider", "ao-lab", "helloao"]))(calendarSource).pipe(
      Effect.mapError((cause) => new ScriptureError({ code: "unsupported", message: "Select the provider's calendar or the Free Use Bible API's calendar with calendarSource: 'ao-lab'.", cause })),
    );
    const calendar = calendarSource === "provider" || (source.id === "helloao" && source.getVerseOfTheDay)
      ? source : aoLabProvider.effects;
    if (!calendar.getVerseOfTheDay) return yield* new ScriptureError({ code: "unsupported", message: "This provider has no native daily verse calendar. Set calendarSource: 'ao-lab' to opt into the Free Use Bible API's reference calendar." });
    const selected = yield* calendar.getVerseOfTheDay(calendarDate).pipe(Effect.flatMap(response(DailyVerseReference)));
    const range = yield* passageRange(selected.passageId).pipe(Effect.mapError((cause) => new ScriptureError({ code: "invalid_response", message: "The daily verse calendar returned an invalid passage ID.", cause })));
    if (range.first === undefined) return yield* new ScriptureError({ code: "invalid_response", message: "The daily verse calendar must select a verse or same-chapter range." });
    const passage = yield* source.getPassageData(id, selected.passageId);
    const daily = yield* response(VerseOfTheDay)({ date: calendarDate, calendarSource: { provider: calendar.id, sourceUrl: selected.sourceUrl }, passage });
    return { ...daily, passage: withoutNotes(daily.passage) };
  }),
  clearCache: Effect.gen(function*() { yield* (yield* BibleSource).clearCache; }),
};

export type ClientOptions<Id extends string, S extends LocalSearch | undefined = undefined> = {
  provider?: (BibleProvider | BibleDataProvider) & { readonly id: Id };
  /** Experimental. Explicit local search replaces native search for this client only. */
  search?: S & ("helloao" extends Id ? unknown : never);
};

/** One source per client. Effects are lazy; run them at the application boundary. */
export function createScriptureClient<Id extends string = "helloao", S extends LocalSearch | undefined = undefined>(options: ClientOptions<Id, S> = {}) {
  const provider = options.provider ?? createAOLabProvider();
  const unsupported = () => Effect.fail(new ScriptureError({ code: "unsupported", message: "This provider does not support this data operation." }));
  const source: BibleDataProvider = "getPassageData" in provider ? provider : provider.effects ?? {
    id: provider.id, defaultVersionId: provider.defaultVersionId,
    listVersions: () => provider.listVersions ? request("custom.listVersions", () => provider.listVersions!(), false) : unsupported(),
    listBooks: unsupported, listChapters: unsupported, getPassageData: unsupported, clearCache: Effect.void,
  };
  const audio = "getPassageData" in provider ? provider.audio : displayAudio(provider);
  const cache = providerCache(provider);
  const local = options.search;
  const adapter = local ? (local.provider === source.id ? local : undefined) : source.search;
  const layer = Layer.succeed(BibleSource, {
    id: source.id,
    defaultVersionId: source.defaultVersionId,
    cacheTimeToLive: source.cacheTimeToLive,
    notes: source.notes,
    crossChapter: source.crossChapter,
    introductions: source.introductions,
    search: adapter,
    audio,
    getUsage: source.getUsage ? (id) => source.getUsage!(id) : undefined,
    listVersions: () => cache.get("versions", () => source.listVersions().pipe(Effect.tap(response(Schema.Array(BibleVersion))))),
    listBooks: (id) => listBooksEffect(source, id),
    listChapters: (id, book) => cache.get(JSON.stringify(["chapters", id, book]), () => source.listChapters(id, book).pipe(Effect.tap(response(Schema.Array(BibleChapter))))),
    getPassageData: (id, passageId, options) => source.getPassageData(id, passageId, options),
    getVerseOfTheDay: source.getVerseOfTheDay ? (date) => source.getVerseOfTheDay!(date) : undefined,
    clearCache: cache.clear.pipe(Effect.andThen(source.clearCache), Effect.andThen(local?.clearCache ?? Effect.void)),
  });
  return {
    provider: source.id, layer,
    capabilities: {
      verseOfTheDay: typeof source.getVerseOfTheDay === "function", notes: source.notes === true,
      crossChapter: source.crossChapter === true, introductions: source.introductions === true,
      search: adapter?.capabilities ?? false as const,
      audio: !!audio,
    },
    listRecordings: (options: RecordingOptions) => scripture.listRecordings(options).pipe(Effect.provide(layer)),
    getAudio: (options: AudioOptions) => scripture.getAudio(options).pipe(Effect.provide(layer)),
    checkUsage: (options: AudioOptions & { use: "stream" }) => scripture.checkUsage(options).pipe(Effect.provide(layer)),
    search: <Q extends ClientSearchOptions<Id, S>>(options: SearchInput<Q>): Effect.Effect<SearchResponse<Q, Id>, ScriptureError> =>
      scripture.search<Q>(options).pipe(Effect.provide(layer)) as Effect.Effect<SearchResponse<Q, Id>, ScriptureError>,
    listVersions: () => scripture.listVersions().pipe(Effect.provide(layer)),
    getUsage: (options: { versionId?: string } = {}) => scripture.getUsage(options).pipe(Effect.provide(layer)),
    listBooks: (options: { versionId?: string } = {}) => scripture.listBooks(options).pipe(Effect.provide(layer)),
    listChapters: (options: { versionId?: string; bookId: string }) => scripture.listChapters(options).pipe(Effect.provide(layer)),
    getPassage: (options: GetPassageOptions) => scripture.getPassage(options).pipe(Effect.provide(layer)),
    getVerseOfTheDay: (options: VerseOfTheDayOptions = {}) => scripture.getVerseOfTheDay(options).pipe(Effect.provide(layer)),
    clearCache: () => scripture.clearCache.pipe(Effect.provide(layer)),
  };
}
