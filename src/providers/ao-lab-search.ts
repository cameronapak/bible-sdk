import { Effect, Schema } from "effect";
import type { FreeUseBibleApi } from "free-use-bible-api";
import { ScriptureError, type BibleDataProvider, type SearchCapabilities, type SearchSettings } from "../data-types.js";
import { passageRange, requestCache, SourceLanguage } from "../data-helpers.js";
import { decodeResponse, request } from "../runtime.js";

const positive = Schema.Int.check(Schema.isGreaterThan(0));
const Complete = Schema.Struct({
  translation: Schema.Struct({ id: Schema.NonEmptyString, language: SourceLanguage }),
  books: Schema.NonEmptyArray(Schema.Struct({
    id: Schema.String.check(Schema.isPattern(/^[1-4A-Z][A-Z0-9]{2}$/)),
    order: Schema.Int,
    chapters: Schema.Array(Schema.Struct({
      chapter: Schema.Struct({
        number: positive,
        content: Schema.Array(Schema.Struct({
          type: Schema.String, number: Schema.optional(positive), text: Schema.optional(Schema.String),
        })),
      }),
    })),
  })),
});
type Verse = { book: string; chapter: number; number: number; sourceId: string };
const invalid = () => new ScriptureError({ code: "invalid_response", message: "AO Lab returned an inconsistent search corpus." });
let revision = 0;

export function createAOLabSearch(api: FreeUseBibleApi) {
  const cache = requestCache("1 day", 2);
  const searchCapabilities: SearchCapabilities = {
    source: "local-index", referenceQueries: false, intents: ["text"], sorts: ["canonical", "reverse-canonical"],
    rangeFilter: true, spellingFeedback: false, total: "when-available",
  };
  const index = (id: string) => cache.get(id, () => Effect.gen(function*() {
    const { translation, books } = yield* request("helloao.searchCorpus", (signal) => api.getSimpleCompleteTranslation(id, undefined, { signal })).pipe(
      Effect.flatMap(decodeResponse(Complete)),
    );
    if (translation.id !== id) return yield* invalid();
    const locale = translation.language;
    const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(locale, { granularity: "word" }) : undefined;
    const tokenize = (text: string) => {
      const normalized = text.normalize("NFC").toLocaleLowerCase(locale).normalize("NFC");
      return new Set(segmenter
        ? Array.from(segmenter.segment(normalized)).filter((part) => part.isWordLike).map((part) => part.segment)
        : normalized.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []);
    };
    const verses: Verse[] = [];
    const ids = new Set<string>();
    const postings = new Map<string, Set<number>>();
    for (const book of [...books].sort((a, b) => a.order - b.order)) {
      for (const { chapter } of [...book.chapters].sort((a, b) => a.chapter.number - b.chapter.number)) {
        const content = chapter.content.filter((item) => item.type === "verse");
        if (content.some((verse) => verse.number === undefined || verse.text === undefined)) return yield* invalid();
        for (const { number, text } of content.sort((a, b) => a.number! - b.number!)) {
          const sourceId = `${book.id}.${chapter.number}.${number}`;
          if (ids.has(sourceId)) return yield* invalid();
          ids.add(sourceId);
          const position = verses.length;
          verses.push({ book: book.id, chapter: chapter.number, number: number!, sourceId });
          for (const token of tokenize(text!)) {
            let matches = postings.get(token);
            if (!matches) postings.set(token, matches = new Set());
            matches.add(position);
          }
        }
      }
    }
    if (!verses.length) return yield* invalid();
    return { verses, postings, tokenize, revision: ++revision };
  }));

  const search: NonNullable<BibleDataProvider["search"]> = Effect.fn("helloao.search")(function*(
    id: string, query: string, { pageSize = 25, sort, range }: SearchSettings, continuation?: string,
  ) {
    const ranges = yield* Effect.forEach(range ?? [], passageRange);
    const { verses, postings, tokenize, revision } = yield* index(id);
    const offset = continuation === undefined ? 0 : Number(continuation.split(":")[1]);
    if (continuation !== undefined && (!/^[1-9]\d*:[1-9]\d*$/.test(continuation)
      || !continuation.startsWith(`${revision}:`) || !Number.isSafeInteger(offset))) {
      return yield* new ScriptureError({ code: "invalid_reference", message: "AO Lab search cursor is invalid or its index expired. Start a new search." });
    }
    const lists = [...tokenize(query)].map((token) => postings.get(token) ?? new Set<number>()).sort((a, b) => a.size - b.size);
    const matches = [...lists[0] ?? []].filter((position) => {
      const verse = verses[position];
      return lists.every((list) => list.has(position)) && (!ranges.length || ranges.some(({ book, chapter, first, last }) =>
        verse.book === book && verse.chapter === chapter && (first === undefined || verse.number >= first && verse.number <= last!)));
    });
    if (sort === "reverse-canonical") matches.reverse();
    const end = offset + pageSize;
    const hits = matches.slice(offset, end).map((position) => {
      const { sourceId } = verses[position];
      return { sourceId, passageId: sourceId };
    });
    return { versionId: id, hits, total: matches.length, nextCursor: end < matches.length ? `${revision}:${end}` : null };
  });
  return { search, searchCapabilities, clearCache: cache.clear };
}
