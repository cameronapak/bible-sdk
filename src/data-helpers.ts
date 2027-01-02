import { Cache, Duration, Effect, Equal, Exit, Schema } from "effect";
import { ScriptureError, type DisplayInstruction } from "./data-types.js";

/** Validate before passing source metadata to Intl constructors. */
export const SourceLanguage = Schema.String.check(Schema.makeFilter((value) => {
  try { new Intl.Locale(value); return true; } catch { return "Invalid source language tag."; }
}));

export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

export function attributionLink(text: string, url: string, role?: "translation" | "provider"): string {
  const label = escapeHtml(text);
  const marker = role ? ` data-credit="${role}"` : "";
  return /^https?:\/\//i.test(url) ? `<a${marker} href="${escapeHtml(url)}">${label}</a>` : label;
}

/** Keep the standalone English display and the localizable parts from the same safe markup. */
export function displayCredit(editionHtml: string, providerHtml: string, warning?: string) {
  return {
    attributionHtml: `${editionHtml} · Source: ${providerHtml}${warning ? ` · ${escapeHtml(warning)}` : ""}`,
    credit: { editionHtml, providerHtml, ...(warning ? { warning } : {}) },
  };
}

const PassageId = Schema.String.check(Schema.isPattern(/^[1-4A-Z][A-Z0-9]{2}\.[1-9]\d*(?:\.[1-9]\d*(?:-(?:[1-9]\d*\.)?[1-9]\d*)?)?$/));
const BookId = Schema.String.check(Schema.isPattern(/^[1-4A-Z][A-Z0-9]{2}$/));
const IntroPassage = /^([1-4A-Z][A-Z0-9]{2})\.INTRO$/;
const PassageNumber = Schema.NumberFromString.check(Schema.isInt(), Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(Number.MAX_SAFE_INTEGER));
const Range = Schema.Struct({
  book: BookId,
  chapter: PassageNumber,
  first: Schema.optional(PassageNumber),
  endChapter: Schema.optional(PassageNumber),
  last: Schema.optional(PassageNumber),
}).check(Schema.makeFilter(({ chapter, first, endChapter, last }) => endChapter === undefined ? first === undefined || last! >= first : endChapter > chapter));
const invalidReference = (cause: unknown) => new ScriptureError({ code: "invalid_reference", message: "Use an uppercase USFM verse, ascending range, chapter, or book introduction (BOOK.INTRO) with positive safe integers.", cause });
export const unsupportedIntroduction = () => new ScriptureError({ code: "unsupported", message: "This provider does not support book introductions." });

export const introBook = (passageId: string) => IntroPassage.exec(passageId)?.[1];

/** Validate an intro or ordinary passage and reveal which shape the caller must handle. */
export const passageTarget = Effect.fnUntraced(function*(passageId: string, crossChapter = false) {
  const book = introBook(passageId);
  if (book) return { kind: "intro" as const, book };
  return { kind: "range" as const, range: yield* passageRange(passageId, crossChapter) };
});

/** Structural validation only. Availability always comes from the selected source. */
export const passageRange = Effect.fnUntraced(function*(passageId: string, crossChapter = false) {
  const id = yield* Schema.decodeUnknownEffect(PassageId)(passageId).pipe(Effect.mapError(invalidReference));
  const [start, end] = id.split("-");
  const [book, chapter, first] = start.split(".");
  const [last = first, endChapter] = end?.split(".").reverse() ?? [];
  const range = yield* Schema.decodeUnknownEffect(Range)({ book, chapter, first, last, endChapter }).pipe(Effect.mapError(invalidReference));
  if (range.endChapter && !crossChapter) return yield* new ScriptureError({ code: "unsupported", message: "This operation does not support cross-chapter passages." });
  // Bound allocation and chapter requests before expansion, while allowing the full 150 Psalms.
  if (range.endChapter && range.endChapter - range.chapter >= 150) return yield* new ScriptureError({ code: "unsupported", message: "Request at most 150 chapters per passage." });
  return range;
});

export function chapterSlices({ chapter, endChapter = chapter, first, last }: typeof Range.Type) {
  return Array.from({ length: endChapter - chapter + 1 }, (_, index) => ({
    chapter: chapter + index, first: index === 0 ? first : undefined, last: chapter + index === endChapter ? last : undefined,
  }));
}

export function passageReference(name: string, { chapter, first, endChapter, last }: typeof Range.Type) {
  return `${name} ${chapter}${first === undefined ? "" : `:${first}`}`
    + (endChapter ? `-${endChapter}:${last}` : last !== first ? `-${last}` : "");
}

/** Chapter-backed providers select open ends from the edition, never a reference versification. */
export function passageChapters<T extends { translation: unknown; name: string; numbers: number[]; url: string; bridges: VerseBridges }>(
  passageId: string, versionId: string, load: (book: string, chapter: number) => Effect.Effect<T, ScriptureError>,
) {
  return Effect.gen(function*() {
    const range = yield* passageRange(passageId, true);
    const { book, endChapter } = range;
    const parts = [];
    for (const requested of chapterSlices(range)) {
      const number = requested.chapter;
      const payload = yield* load(book, number);
      const previous = parts[0]?.payload;
      if (previous && (payload.name !== previous.name || !Equal.equals(payload.translation, previous.translation))) {
        return yield* new ScriptureError({ code: "invalid_response", message: "Chapter edition or attribution changed within the passage." });
      }
      const slice = resolveSlice(requested, payload.bridges);
      const { first, last } = slice;
      yield* validateVerses(payload.numbers, first, slice.lastRecord);
      parts.push({ ...slice, payload, number, includes: (verse: number) => (first === undefined || verse >= first) && (last === undefined || verse <= last) });
    }
    const urls = parts.map(({ payload }) => payload.url);
    const resolved = resolvedPassage(passageId, range, parts);
    const reference = passageReference(parts[0].payload.name, resolved.range);
    return { book, parts, reference, resolvedId: resolved.id, source: { versionId, url: urls[0], ...(endChapter ? { urls } : {}) } };
  });
}

export const bookId = (value: string) => Schema.decodeUnknownEffect(BookId)(value).pipe(Effect.mapError(invalidReference));

// A verse can span consecutive fragments. Preserve the edition's order and gaps.
export function matchesVerseOrder(markers: readonly number[], expected: readonly number[]) {
  const verses = markers.filter((n, i) => n !== markers[i - 1]);
  return verses.length === expected.length && verses.every((n, i) => n === expected[i]);
}

export function validateVerses(numbers: readonly number[], first?: number, last?: number): Effect.Effect<void, ScriptureError> {
  return !numbers.length || (first !== undefined && !numbers.includes(first)) || (last !== undefined && !numbers.includes(last))
    ? Effect.fail(new ScriptureError({ code: "unavailable", message: "Passage is not available in this version." })) : Effect.void;
}

export function textInstructions(): DisplayInstruction[] {
  return [
    { code: "display-attribution", level: "required", appliesTo: "all", text: "Display attribution.text after the passage, separately from Scripture. Preserve its wording and supplied source and license links." },
    { code: "preserve-scripture", level: "required", appliesTo: "text", text: "Render text as text, not HTML. Preserve wording, punctuation, meaningful line and paragraph breaks, and display.direction when supplied. Do not add notes or headings to the Scripture text." },
    { code: "verify-license", level: "required", appliesTo: "all", text: "Review the selected edition's license and provider terms before retrieving text for your intended use, including runtime AI prompts, training, commercial use, redistribution, modifications, and storage. Returned instructions preserve obligations; they do not authorize text already sent to a model, logs, or storage. Missing metadata is not permission." },
    { code: "plain-text-limits", level: "notice", appliesTo: "text", text: "Plain text omits verse numbers, editorial headings, notes, and rich formatting. It is not a lossless representation of the source edition." },
  ];
}

/** Bounded Effect cache. Failed exits expire immediately and lookups inherit caller services. */
export function requestCache(timeToLive: Duration.Input = Duration.infinity) {
  const lookups = new Map<string, () => Effect.Effect<unknown, ScriptureError>>();
  const cache = Effect.runSync(Cache.makeWith(
    (key: string) => Effect.suspend(() => lookups.get(key)!()),
    { capacity: 256, requireServicesAt: "lookup", timeToLive: (exit) => Exit.isSuccess(exit) ? timeToLive : Duration.zero },
  ));
  return {
    get<T>(key: string, load: () => Effect.Effect<T, ScriptureError>): Effect.Effect<T, ScriptureError> {
      return Effect.suspend(() => {
        lookups.set(key, load);
        return (Cache.get(cache, key) as Effect.Effect<T, ScriptureError>).pipe(
          Effect.ensuring(Effect.sync(() => { if (lookups.get(key) === load) lookups.delete(key); })),
        );
      });
    },
    invalidate: (key: string) => Cache.invalidate(cache, key),
    clear: Cache.invalidateAll(cache),
  };
}

type CacheOwner = {
  readonly cacheTimeToLive?: Duration.Input;
  readonly effects?: { readonly cacheTimeToLive?: Duration.Input };
};
const providerCaches = new WeakMap<CacheOwner, ReturnType<typeof makeProviderCache>>();

/** Data and browser facades share discovery, invalidation, and provider identity. */
export function providerCache(provider: CacheOwner) {
  const owner = provider.effects ?? provider;
  let cache = providerCaches.get(owner);
  if (!cache) providerCaches.set(owner, cache = makeProviderCache(owner.cacheTimeToLive));
  return cache;
}

export function makeProviderCache(timeToLive?: Duration.Input) {
  const cache = requestCache(timeToLive);
  const listeners = new Set<() => void>();
  const lifetime = Duration.toMillis(timeToLive ?? Duration.infinity);
  let generation = 0;
  return {
    timeToLive: lifetime,
    get<T>(key: string, load: () => Effect.Effect<T, ScriptureError>) {
      return Effect.gen(function*() {
        const started = generation;
        const value = yield* (lifetime <= 0 ? load() : cache.get(key, load));
        if (started !== generation) return yield* new ScriptureError({ code: "unavailable", message: "Bible content was cleared while loading. Request it again after reviewing access." });
        return value;
      });
    },
    invalidate: cache.invalidate,
    onClear: (listener: () => void) => Effect.acquireRelease(
      Effect.sync(() => { listeners.add(listener); }),
      () => Effect.sync(() => { listeners.delete(listener); }),
    ),
    clear: Effect.sync(() => {
      generation += 1;
      for (const listener of listeners) listener();
    }).pipe(Effect.andThen(cache.clear)),
  };
}

type VerseBridges = readonly (readonly [number, number])[];

export function resolveSlice({ chapter, first, last }: ReturnType<typeof chapterSlices>[number], bridges: VerseBridges) {
  const containing = (verse?: number) => verse === undefined ? undefined : bridges.find(([a, b]) => a <= verse && verse <= b);
  // The final record is stored under its first number, but the reference covers its last number too.
  const end = containing(last);
  return { chapter, first: containing(first)?.[0] ?? first, last: end?.[1] ?? last, lastRecord: end?.[0] ?? last, bridges };
}

export function resolvedPassage(id: string, range: typeof Range.Type, slices: ReturnType<typeof resolveSlice>[]) {
  const first = slices[0].first, last = slices.at(-1)!.last;
  if (first === range.first && last === range.last) return { id, range };
  const end = range.endChapter ? `-${range.endChapter}.${last}` : `-${last}`;
  return { id: `${range.book}.${range.chapter}.${first}${end}`, range: { ...range, first, last } };
}

// TfTP's combined verses (<v id="6-8"/>) in open-bibles 3c3298f. Never infer a bridge from a gap alone.
const tftpRanges: Record<string, VerseBridges> = {
  "MAT.7": [[13, 14]],
  "MAT.9": [[20, 21]],
  "MAT.10": [[9, 10], [11, 12]],
  "MAT.11": [[29, 30]],
  "MAT.13": [[20, 21]],
  "MAT.14": [[3, 4]],
  "MAT.15": [[37, 38]],
  "MAT.23": [[13, 14]],
  "MAT.24": [[37, 39]],
  "MRK.1": [[1, 2]],
  "MRK.2": [[1, 2]],
  "MRK.15": [[42, 43]],
  "LUK.1": [[1, 2], [54, 55]],
  "LUK.2": [[6, 7], [22, 23], [29, 32]],
  "LUK.5": [[8, 9]],
  "LUK.8": [[28, 29]],
  "LUK.17": [[35, 36]],
  "LUK.21": [[3, 4]],
  "JHN.4": [[1, 2], [6, 8], [43, 44]],
  "JHN.5": [[3, 4]],
  "JHN.11": [[56, 57]],
  "ACT.1": [[24, 25]],
  "ACT.4": [[21, 22]],
  "ACT.7": [[49, 50]],
  "ACT.8": [[1, 2], [36, 37]],
  "ACT.13": [[38, 39]],
  "ACT.15": [[33, 34]],
  "ACT.21": [[27, 29]],
  "ACT.28": [[28, 29]],
  "ROM.9": [[11, 12]],
  "ROM.16": [[23, 24]],
  "1CO.11": [[11, 12]],
  "2CO.1": [[15, 16]],
  "2CO.12": [[3, 4]],
  "EPH.5": [[22, 23], [29, 30]],
  "PHP.1": [[15, 16]],
  "PHP.2": [[29, 30]],
  "TIT.3": [[4, 5]],
  "HEB.3": [[3, 4]],
  "1JN.2": [[12, 13]],
  "REV.4": [[7, 8], [9, 10]],
  "REV.16": [[15, 16]],
  "REV.18": [[12, 13]],
};

export function tftpBridges(book: string, chapter: number, present: number[]) {
  return (tftpRanges[`${book}.${chapter}`] ?? []).filter(([first, last]) => present.includes(first) && !present.some(n => n > first && n <= last));
}
