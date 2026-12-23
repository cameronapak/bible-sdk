import { Effect, Schema } from "effect";

export type Catalog = {
  format: 1;
  revision: string;
  translation: Record<string, unknown>;
  books: { id: string; name: string; order: number; hash: string; bytes: number; numberOfChapters: number; totalNumberOfVerses: number }[];
};
export type Snapshot = { catalog: Catalog; books: Record<string, unknown>[]; generation: string };

const positive = Schema.Int.check(Schema.isGreaterThan(0));
const hash = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/));
const isCatalog = Schema.is(Schema.Struct({
  format: Schema.Literal(1), revision: hash,
  translation: Schema.Struct({
    id: Schema.Literal("BSB"), shortName: Schema.Literal("BSB"), name: Schema.Literal("Berean Standard Bible"),
    language: Schema.Literal("eng"), textDirection: Schema.Literal("ltr"), sha256: hash,
    website: Schema.Literal("https://berean.bible/"), licenseUrl: Schema.Literal("https://berean.bible/"),
    license: Schema.Struct({
      attribution: Schema.Literal("not-required"), commercialUse: Schema.Literal("allowed"),
      derivatives: Schema.Literal("allowed"), copyleft: Schema.Literal(false), publicDomain: Schema.Literal(true),
    }),
    numberOfBooks: positive, totalNumberOfChapters: positive, totalNumberOfVerses: positive,
  }),
  books: Schema.Array(Schema.Struct({
    id: Schema.String.check(Schema.isPattern(/^[1-4A-Z][A-Z0-9]{2}$/)), name: Schema.NonEmptyString, order: positive, hash, bytes: positive,
    numberOfChapters: positive, totalNumberOfVerses: positive,
  })),
}));

export function validateCatalog(value: unknown): asserts value is Catalog {
  if (!isCatalog(value) || Object.keys(value.translation.license).length !== 5 ||
    "licenseNotice" in value.translation || "licenseNotes" in value.translation) {
    throw new Error("Invalid offline catalog or unreviewed BSB license.");
  }
  const { books, revision, translation } = value;
  if (revision !== translation.sha256 || books.length !== translation.numberOfBooks ||
    books.some((book, i) => !book.name.trim() || (i > 0 && books[i - 1].order >= book.order)) ||
    new Set(books.map(book => book.id)).size !== books.length ||
    new Set(books.map(book => book.hash)).size !== books.length ||
    books.reduce((n, book) => n + book.numberOfChapters, 0) !== translation.totalNumberOfChapters ||
    books.reduce((n, book) => n + book.totalNumberOfVerses, 0) !== translation.totalNumberOfVerses) {
    throw new Error("Inconsistent BSB catalog revision, books, order or counts.");
  }
}

const noteId = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const part = Schema.Union([
  Schema.String, Schema.Struct({ noteId }), Schema.Struct({ heading: Schema.String }),
  Schema.Struct({ lineBreak: Schema.Literal(true) }), Schema.Struct({
    text: Schema.String, poem: Schema.optional(Schema.Int), wordsOfJesus: Schema.optional(Schema.Boolean),
    descriptive: Schema.optional(Schema.Boolean),
  }),
]);
const isBook = Schema.is(Schema.Struct({
  id: Schema.String, name: Schema.String, order: positive, numberOfChapters: positive, totalNumberOfVerses: positive,
  chapters: Schema.Array(Schema.Struct({
    numberOfVerses: positive,
    chapter: Schema.Struct({
      number: positive,
      footnotes: Schema.Array(Schema.Struct({ noteId, text: Schema.String })),
      content: Schema.Array(Schema.Union([
        Schema.Struct({ type: Schema.Literal("verse"), number: positive, content: Schema.Array(part) }),
        Schema.Struct({ type: Schema.Literals(["heading", "hebrew_subtitle"]), content: Schema.Array(part) }),
        Schema.Struct({ type: Schema.Literal("line_break") }),
      ])),
    }),
  })),
}));

type Entry = Catalog["books"][number];
export function validateBook(value: unknown, entry: Entry): asserts value is Record<string, unknown> {
  if (!isBook(value) || value.id !== entry.id || value.name !== entry.name || value.order !== entry.order ||
    value.numberOfChapters !== entry.numberOfChapters || value.chapters.length !== entry.numberOfChapters ||
    value.totalNumberOfVerses !== entry.totalNumberOfVerses) throw new Error(`Invalid BSB book: ${entry.id}.`);
  let total = 0;
  for (const [i, { numberOfVerses, chapter }] of value.chapters.entries()) {
    const notes = new Set(chapter.footnotes.map(note => note.noteId));
    const invalid = `Invalid BSB chapter: ${entry.id}.${i + 1}.`;
    if (chapter.number !== i + 1 || notes.size !== chapter.footnotes.length) throw new Error(invalid);
    let last = 0, count = 0;
    for (const item of chapter.content) {
      if (item.type === "line_break") continue;
      if (item.content.some(p => typeof p !== "string" && "noteId" in p && !notes.has(p.noteId))) throw new Error(invalid);
      if (item.type !== "verse") continue;
      // BSB omits some verse numbers (e.g. John 5:4), so compare counts, not the last number.
      if (item.number <= last || item.number > 999 ||
        !item.content.some(p => typeof p === "string" ? p.trim() : "text" in p && p.text.trim())) throw new Error(invalid);
      last = item.number;
      count++;
    }
    if (count !== numberOfVerses) throw new Error(invalid);
    total += count;
  }
  if (total !== entry.totalNumberOfVerses) throw new Error(`Wrong verse count for ${entry.id}.`);
}

export async function fetchCatalog(url: string, signal?: AbortSignal): Promise<Catalog> {
  signal?.throwIfAborted();
  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok) throw new Error(`BSB catalog download failed: HTTP ${response.status}.`);
  const catalog: unknown = await response.json();
  signal?.throwIfAborted();
  validateCatalog(catalog);
  return catalog;
}

// Keep the original gzip bytes so restores can check integrity without any network access.
type Library = { catalog: Catalog; files: { id: string; data: ArrayBuffer }[]; generation: string };

async function unpack(entry: Entry, data: ArrayBuffer): Promise<Record<string, unknown>> {
  if (data.byteLength !== entry.bytes) throw new Error(`Wrong download size for ${entry.id}.`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  if (Array.from(digest, b => b.toString(16).padStart(2, "0")).join("") !== entry.hash) {
    throw new Error(`SHA-256 mismatch for ${entry.id}.`);
  }
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"));
  const book: unknown = await new Response(stream).json();
  validateBook(book, entry);
  return book;
}

// A readwrite transaction serializes the generation check and replacement across tabs.
function transact(change?: (current: Library | null) => Library | null, signal?: AbortSignal): Promise<Library | null> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) throw new Error("Offline BSB requires IndexedDB.");
    const open = indexedDB.open("bible-sdk-offline-bsb", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("library");
    open.onerror = () => reject(open.error);
    let blocked = false;
    open.onblocked = () => {
      blocked = true;
      reject(new Error("Close other tabs blocking offline BSB storage."));
    };
    open.onsuccess = () => {
      const db = open.result;
      try {
        if (blocked) return;
        signal?.throwIfAborted();
        const tx = db.transaction("library", change ? "readwrite" : "readonly");
        const store = tx.objectStore("library");
        const read = store.get("active");
        let result: Library | null;
        const cancel = () => {
          try { tx.abort(); } catch { /* Already committed. */ }
        };
        signal?.addEventListener("abort", cancel, { once: true });
        tx.onabort = () => {
          signal?.removeEventListener("abort", cancel);
          reject(signal?.reason ?? tx.error ?? new Error("Offline BSB transaction aborted."));
        };
        tx.oncomplete = () => {
          signal?.removeEventListener("abort", cancel);
          resolve(result);
        };
        read.onsuccess = () => {
          try {
            result = read.result ?? null;
            if (!change) return;
            result = change(result);
            if (result) store.put(result, "active");
            else store.delete("active");
          } catch (error) {
            cancel();
            reject(error);
          }
        };
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

async function readLibrary(signal?: AbortSignal) {
  const library = await transact(undefined, signal);
  if (!library) return null;
  validateCatalog(library.catalog);
  const ids = library.catalog.books.map(book => book.id);
  if (typeof library.generation !== "string" || !library.generation || !library.files?.length || library.files.some(({ id }, i, files) =>
    !ids.includes(id) || (i > 0 && ids.indexOf(files[i - 1].id) >= ids.indexOf(id)))) {
    throw new Error("Invalid stored BSB library.");
  }
  return library;
}

async function restore({ catalog, files, generation }: Library): Promise<Snapshot> {
  const books = [];
  for (const { id, data } of files) books.push(await unpack(catalog.books.find(book => book.id === id)!, data));
  return { catalog, books, generation };
}

export async function loadSnapshot(): Promise<Snapshot | null> {
  const library = await readLibrary();
  return library && restore(library);
}

function commit(previous: Library | null, next: Library | null, signal?: AbortSignal) {
  return transact(current => {
    if (current?.generation !== previous?.generation) throw new Error("Offline BSB changed in another operation. Retry.");
    return next;
  }, signal);
}

function selection(catalog: Catalog, ids: readonly string[]) {
  if (!ids.length) throw new Error("Select at least one BSB book.");
  const available = new Set(catalog.books.map(book => book.id));
  for (const id of ids) if (!available.has(id)) throw new Error(`BSB catalog is missing book ${id}.`);
  return new Set(ids);
}

export async function installBooks(url: string, books: readonly string[] | "all" | "update", options: {
  signal?: AbortSignal; onProgress?: (completed: number, total: number) => void;
} = {}): Promise<Snapshot> {
  const { signal, onProgress } = options;
  signal?.throwIfAborted();
  const previous = await readLibrary(signal);
  const installed = new Map(previous?.files.map(file => [file.id, file.data]));
  const hashes = new Map(previous?.catalog.books.map(book => [book.id, book.hash]));
  const catalog = await fetchCatalog(url, signal);
  const requested = books === "all" ? catalog.books.map(book => book.id) : books === "update" ? [] : books;
  const selected = selection(catalog, [...installed.keys(), ...requested]);
  const entries = catalog.books.filter(entry => selected.has(entry.id));
  let completed = 0;
  const prepare = (entry: Entry) => Effect.tryPromise({ try: async requestSignal => {
    const abort = signal ? AbortSignal.any([signal, requestSignal]) : requestSignal;
    abort.throwIfAborted();
    let data = installed.get(entry.id);
    if (!data || hashes.get(entry.id) !== entry.hash) {
      const sibling = new URL(`${entry.hash}.gz`, new URL(url, globalThis.location?.href));
      const response = await fetch(sibling, { signal: abort });
      if (!response.ok) throw new Error(`BSB ${entry.id} download failed: HTTP ${response.status}.`);
      data = await response.arrayBuffer();
    }
    const book = await unpack(entry, data);
    abort.throwIfAborted();
    onProgress?.(++completed, entries.length);
    return { book, file: { id: entry.id, data } };
  }, catch: cause => cause });
  // Overlap round trips without starting every download at once. forEach preserves catalog order.
  const booksReady = await Effect.runPromise(Effect.forEach(entries, prepare, { concurrency: 6 }));
  signal?.throwIfAborted();
  const next = { catalog, files: booksReady.map(item => item.file), generation: crypto.randomUUID() };
  await commit(previous, next, signal);
  return { catalog, generation: next.generation, books: booksReady.map(item => item.book) };
}

export async function removeBooks(books: readonly string[] | "all"): Promise<Snapshot | null> {
  if (books === "all") {
    await transact(() => null);
    return null;
  }
  const previous = await readLibrary();
  if (!previous) return null;
  const selected = selection(previous.catalog, books);
  const files = previous.files.filter(file => !selected.has(file.id));
  const next = files.length ? { ...previous, files, generation: crypto.randomUUID() } : null;
  const snapshot = next && await restore(next);
  await commit(previous, next);
  return snapshot;
}
