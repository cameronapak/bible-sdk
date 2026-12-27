import { Effect } from "effect";
import { buildBSBIndex, type Book } from "./bsb-snapshot.js";
import { ScriptureError, type BibleDisplayProvider } from "./data-types.js";
import { localSearch } from "./local-search.js";
import type { Snapshot } from "./offline-library.js";
import { aoLab } from "./providers.js";
import { withPromises } from "./runtime.js";
import { aoTerms } from "./usage.js";

const unavailable = (message: string) => Effect.fail(new ScriptureError({ code: "unavailable", message }));

// Capture one generation. Neither an update nor a cache clear can change what a hit opens.
export function snapshotReader(snapshot: Snapshot, fuzzy = false) {
  const { index } = buildBSBIndex({ translation: snapshot.catalog.translation, books: snapshot.books as Book[] }, true);
  return { ...snapshotProvider(snapshot), search: localSearch({ index, fuzzy }) };
}

export function snapshotProvider(snapshot: Snapshot) {
  const { catalog, generation } = snapshot;
  const translation = catalog.translation;
  const books = snapshot.books as Book[];
  const byId = new Map(books.map(book => [book.id, book]));
  const version = { id: "BSB", abbreviation: "BSB", title: "Berean Standard Bible", language: "en", languageName: "English" };
  const { getPassageData, getPassageDisplay, clearCache } = aoLab({}, (id, bookId, number) => {
    const book = byId.get(bookId);
    if (id !== version.id || !book) return unavailable(`${bookId} is not installed for ${id}.`);
    const chapter = book.chapters.find(entry => entry.chapter.number === number);
    if (!chapter) return unavailable(`Chapter ${number} is unavailable in ${book.name}.`);
    return Effect.succeed({ ...chapter, translation, book: { id: book.id, name: book.name } });
  }).provider.effects;
  const effects: BibleDisplayProvider & { id: "helloao" } = {
    id: "helloao", defaultVersionId: version.id, notes: true, crossChapter: true,
    getPassageData, getPassageDisplay, clearCache,
    listVersions: () => Effect.succeed([version]),
    listBooks: id => id === version.id ? Effect.succeed(books.map(({ id, name }) => ({ id, title: name }))) : unavailable("Only BSB is installed."),
    listChapters: (id, bookId) => {
      const book = byId.get(bookId);
      if (id !== version.id || !book) return unavailable(`${bookId} is not installed for ${id}.`);
      return Effect.succeed(book.chapters.map(({ chapter: { number } }) => ({ number, passageId: `${bookId}.${number}` })));
    },
    getUsage: id => id !== version.id ? unavailable("Only BSB is installed.") : Effect.succeed({
      ...aoTerms(version, translation, true).usage,
      privacy: "Reading and searching use installed Scripture. Downloads disclose your IP and requested books to the file host.",
    }),
  };
  return {
    provider: withPromises(effects),
    revision: catalog.revision, generation, books: [...byId.keys()],
  };
}
