import { Clock, Effect, Layer, Schema } from "effect";
import { createAOLabProvider, aoLabProvider, type BibleProvider } from "./providers.js";
import { BibleBook, BibleChapter, BibleSource, BibleVersion, CalendarDate, DailyVerseReference, ScriptureError, ScripturePassage, ScriptureSearchResult, SearchOptions, VerseOfTheDay, type BibleDataProvider, type GetPassageOptions, type VerseOfTheDayOptions } from "./data-types.js";
import { bookId, passageRange, providerCache } from "./data-helpers.js";
import { decodeResponse as response, request } from "./runtime.js";

export { BibleBook, BibleChapter, BibleSource, BibleVersion, DailyVerseReference, DisplayInstruction, ScriptureError, ScriptureErrorCode, ScripturePassage, ScriptureSearchResult, VerseOfTheDay } from "./data-types.js";
export type { SearchCapabilities, SearchOptions, SearchSettings } from "./data-types.js";
export type { BibleDataProvider, BibleDisplayProvider, GetPassageOptions, VerseOfTheDayOptions } from "./data-types.js";
export { RequestPolicy } from "./runtime.js";

const VersionId = Schema.NonEmptyString.check(Schema.isTrimmed());
const version = (provider: BibleDataProvider, value?: string) => Schema.decodeUnknownEffect(VersionId)(value ?? provider.defaultVersionId).pipe(
  Effect.mapError((cause) => new ScriptureError({ code: "unavailable", message: "Set a provider-specific version ID.", cause })),
);
const withoutNotes = ({ notes: _, ...passage }: ScripturePassage): ScripturePassage => passage;
const SearchCursor = Schema.Tuple([Schema.String, Schema.String]);
const decodeCursor = Schema.decodeUnknownSync(SearchCursor);
const invalidCursor = () => new ScriptureError({ code: "invalid_reference", message: "Use the search cursor with the same provider, version, query and options." });

/** Service-based programs can use a test or application Layer without constructing a client. */
export const scripture = {
  listVersions: Effect.fn("scripture.listVersions")(function*() {
    const source = yield* BibleSource;
    return yield* source.listVersions().pipe(Effect.flatMap(response(Schema.Array(BibleVersion))));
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
  getPassage: Effect.fn("scripture.getPassage")(function*({ versionId, passageId, includeNotes = false }: GetPassageOptions) {
    yield* passageRange(passageId);
    const source = yield* BibleSource;
    const id = yield* version(source, versionId);
    const passage = yield* source.getPassageData(id, passageId, { includeNotes }).pipe(Effect.flatMap(response(ScripturePassage)));
    return includeNotes ? { ...passage, notes: passage.notes ?? [] } : withoutNotes(passage);
  }),
  search: Effect.fn("scripture.search")(function*(options: SearchOptions) {
    const source = yield* BibleSource;
    const capability = source.searchCapabilities;
    if (!source.search || !capability) return yield* new ScriptureError({ code: "unsupported", message: "This provider does not support Bible search." });
    const { versionId, cursor, query: input, ...settings } = yield* Schema.decodeUnknownEffect(SearchOptions)(options, { onExcessProperty: "error" }).pipe(
      Effect.mapError(() => new ScriptureError({ code: "invalid_reference", message: "Use a search query and valid search options." })),
    );
    const query = input.trim();
    if (!query) return yield* new ScriptureError({ code: "invalid_reference", message: "Use a non-empty search query." });
    const id = yield* version(source, versionId);
    if ((settings.intent !== undefined && !capability.intents.includes(settings.intent))
      || (settings.sort !== undefined && !capability.sorts.includes(settings.sort))
      || (settings.range !== undefined && !capability.rangeFilter)
      || (settings.apiBible !== undefined && !capability.providerOptions?.includes("apiBible"))) {
      return yield* new ScriptureError({ code: "unsupported", message: "This provider does not support the supplied search options." });
    }
    if (settings.pageSize !== undefined && capability.maxPageSize !== undefined && settings.pageSize > capability.maxPageSize) {
      return yield* new ScriptureError({ code: "invalid_reference", message: `This provider supports search page sizes up to ${capability.maxPageSize}.` });
    }
    const key = JSON.stringify([source.id, id, query, settings.pageSize, settings.intent, settings.sort, settings.range,
      settings.apiBible?.fuzziness, settings.apiBible?.includeVerseText]);
    const continuation = cursor === undefined ? undefined : yield* Effect.try({
      try: () => {
        const [scope, next] = decodeCursor(JSON.parse(decodeURIComponent(cursor)));
        if (scope !== key) throw invalidCursor();
        return next;
      },
      catch: invalidCursor,
    });
    const result = yield* source.search(id, query, settings, continuation).pipe(Effect.flatMap(response(ScriptureSearchResult)));
    if (result.versionId !== id) return yield* new ScriptureError({ code: "invalid_response", message: "Search results must belong to the requested version." });
    return { ...result, nextCursor: result.nextCursor === null ? null : encodeURIComponent(JSON.stringify([key, result.nextCursor])) };
  }),
  getVerseOfTheDay: Effect.fn("scripture.getVerseOfTheDay")(function*({ versionId, date, calendarSource = "provider" }: VerseOfTheDayOptions = {}) {
    const now = new Date(yield* Clock.currentTimeMillis);
    const calendarDate = yield* Schema.decodeUnknownEffect(CalendarDate)(date ?? `${String(now.getFullYear()).padStart(4, "0")}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`).pipe(
      Effect.mapError((cause) => new ScriptureError({ code: "invalid_reference", message: "Use a valid YYYY-MM-DD calendar date.", cause })),
    );
    const source = yield* BibleSource;
    const id = yield* version(source, versionId);
    yield* Schema.decodeUnknownEffect(Schema.Literals(["provider", "ao-lab", "helloao"]))(calendarSource).pipe(
      Effect.mapError((cause) => new ScriptureError({ code: "unsupported", message: "Select the provider's calendar or AO Lab's calendar with calendarSource: 'ao-lab'.", cause })),
    );
    const calendar = calendarSource === "provider" ? source : aoLabProvider.effects;
    if (!calendar.getVerseOfTheDay) return yield* new ScriptureError({ code: "unsupported", message: "This provider has no native daily verse calendar. Set calendarSource: 'ao-lab' to opt into AO Lab's reference calendar." });
    const selected = yield* calendar.getVerseOfTheDay(calendarDate).pipe(Effect.flatMap(response(DailyVerseReference)));
    const range = yield* passageRange(selected.passageId).pipe(Effect.mapError((cause) => new ScriptureError({ code: "invalid_response", message: "The daily verse calendar returned an invalid passage ID.", cause })));
    if (range.first === undefined) return yield* new ScriptureError({ code: "invalid_response", message: "The daily verse calendar must select a verse or same-chapter range." });
    const passage = withoutNotes(yield* source.getPassageData(id, selected.passageId));
    return yield* response(VerseOfTheDay)({ date: calendarDate, calendarSource: { provider: calendar.id, sourceUrl: selected.sourceUrl }, passage });
  }),
  clearCache: Effect.gen(function*() { yield* (yield* BibleSource).clearCache; }),
};

/** One source per client. Effects are lazy; run them at the application boundary. */
export function createScriptureClient<P extends BibleProvider | BibleDataProvider = BibleProvider | BibleDataProvider>(
  { provider }: { provider?: P } = {},
) {
  const selected = provider ?? createAOLabProvider();
  const unsupported = () => Effect.fail(new ScriptureError({ code: "unsupported", message: "This provider does not support this data operation." }));
  const source: BibleDataProvider = "getPassageData" in selected ? selected : selected.effects ?? {
    id: selected.id, defaultVersionId: selected.defaultVersionId,
    listVersions: () => selected.listVersions ? request("custom.listVersions", () => selected.listVersions!(), false) : unsupported(),
    listBooks: unsupported, listChapters: unsupported, getPassageData: unsupported, clearCache: Effect.void,
  };
  const cache = providerCache(selected);
  const layer = Layer.succeed(BibleSource, {
    id: source.id,
    defaultVersionId: source.defaultVersionId,
    cacheTimeToLive: source.cacheTimeToLive,
    notes: source.notes,
    listVersions: () => cache.get("versions", () => source.listVersions().pipe(Effect.tap(response(Schema.Array(BibleVersion))))),
    listBooks: (id) => cache.get(JSON.stringify(["books", id]), () => source.listBooks(id).pipe(Effect.tap(response(Schema.Array(BibleBook))))),
    listChapters: (id, book) => cache.get(JSON.stringify(["chapters", id, book]), () => source.listChapters(id, book).pipe(Effect.tap(response(Schema.Array(BibleChapter))))),
    getPassageData: (id, passageId, options) => source.getPassageData(id, passageId, options),
    getVerseOfTheDay: source.getVerseOfTheDay ? (date) => source.getVerseOfTheDay!(date) : undefined,
    searchCapabilities: source.searchCapabilities,
    search: source.search ? (id, query, options, continuation) => source.search!(id, query, options, continuation) : undefined,
    clearCache: cache.clear.pipe(Effect.andThen(source.clearCache)),
  });
  return {
    provider: source.id, layer,
    capabilities: { verseOfTheDay: typeof source.getVerseOfTheDay === "function", notes: source.notes === true, search: source.search && source.searchCapabilities || false },
    listVersions: () => scripture.listVersions().pipe(Effect.provide(layer)),
    listBooks: (options: { versionId?: string } = {}) => scripture.listBooks(options).pipe(Effect.provide(layer)),
    listChapters: (options: { versionId?: string; bookId: string }) => scripture.listChapters(options).pipe(Effect.provide(layer)),
    getPassage: (options: GetPassageOptions) => scripture.getPassage(options).pipe(Effect.provide(layer)),
    search: (options: SearchOptions<P["id"]>) => scripture.search(options).pipe(Effect.provide(layer)),
    getVerseOfTheDay: (options: VerseOfTheDayOptions = {}) => scripture.getVerseOfTheDay(options).pipe(Effect.provide(layer)),
    clearCache: () => scripture.clearCache.pipe(Effect.provide(layer)),
  };
}
