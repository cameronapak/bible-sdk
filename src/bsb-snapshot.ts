import { tokens } from "./local-index.ts";

type Part = string | { text?: string };
export type Book = {
  id: string; name: string; numberOfChapters: number; totalNumberOfVerses: number;
  chapters: { chapter: { number: number; content: ({ type: "verse"; number: number; content: Part[] } | { type: "heading" | "line_break" | "hebrew_subtitle" })[] } }[];
};
type Source = { translation: Record<string, unknown> & { license?: { publicDomain?: boolean } }; books: Book[] };

function assert(valid: unknown, message = "Invalid structured AO Lab BSB snapshot"): asserts valid {
  if (!valid) throw new Error(message);
}

// AO Lab's simple feed can join styled runs without spaces (e.g. “gaveHis”).
// Use the structured feed and the SDK's English punctuation rules instead.
function verseText(parts: Part[]) {
  let line = "";
  for (const part of parts) {
    const run = (typeof part === "string" ? part : part.text)?.trim();
    if (!run) continue;
    if (line && !/[\s(\[{“‘—]$/.test(line) && !/^[\s,.;:!?…)\]}”’—]/.test(run)) line += " ";
    line += run;
  }
  assert(line, "Missing BSB verse text");
  return line;
}

export function readBSB({ translation, books }: Source, visit: (words: string[], row: number) => void, subset = false) {
  assert(translation.id === "BSB" && translation.name === "Berean Standard Bible" && translation.language === "eng");
  assert(translation.license?.publicDomain === true, "Review the edition license before indexing");
  assert(typeof translation.sha256 === "string" && /^[a-f0-9]{64}$/.test(translation.sha256));
  assert(books.length > 0);
  if (!subset) assert(books.length === translation.numberOfBooks);
  const index = {
    format: 1, provider: "helloao", edition: translation.id, revision: translation.sha256,
    credit: `${translation.name} · Public domain · AO Lab`,
    books: {} as Record<string, string>, refs: [] as string[], lengths: [] as number[],
  };
  const text: string[] = [];
  for (const book of books) {
    assert(typeof book.id === "string" && /^[1-4A-Z][A-Z0-9]{2}$/.test(book.id));
    assert(typeof book.name === "string");
    assert(book.name.trim());
    assert(!Object.hasOwn(index.books, book.id));
    assert(book.chapters.length === book.numberOfChapters);
    index.books[book.id] = book.name;
    for (const { chapter } of book.chapters) {
      assert(Number.isInteger(chapter.number) && chapter.number > 0 && chapter.number <= 999);
      for (const verse of chapter.content) {
        if (verse.type !== "verse") continue;
        assert(Number.isInteger(verse.number) && verse.number > 0 && verse.number <= 999);
        const row = text.length;
        index.refs.push(`${book.id}.${chapter.number}.${verse.number}`);
        const line = verseText(verse.content);
        text.push(line);
        const words = tokens(line);
        assert(words.length > 0);
        index.lengths.push(words.length);
        visit(words, row);
      }
    }
  }
  assert(text.length > 0);
  assert(text.length === (subset ? books.reduce((n, b) => n + b.totalNumberOfVerses, 0) : translation.totalNumberOfVerses));
  assert(new Set(index.refs).size === text.length);
  return { index, text };
}

export function buildBSBIndex(source: Source, subset = false) {
  const postings: Record<string, number[]> = Object.create(null);
  const previous = new Map<string, number>();
  const { index, text } = readBSB(source, (words, row) => {
    for (const word of new Set(words)) {
      const list = postings[word] ??= [];
      list.push(row - (previous.get(word) ?? 0));
      previous.set(word, row);
    }
  }, subset);
  return { index: { ...index, postings }, text };
}
