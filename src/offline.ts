import { Effect } from "effect";
import { ScriptureError } from "./data-types.js";
import { fetchCatalog, installBooks, loadSnapshot, removeBooks, type Snapshot } from "./offline-library.js";
import { snapshotReader } from "./offline-reader.js";

type Books = readonly string[] | "all";
type Progress = { onProgress?: (completed: number, total: number) => void };
type Download = Progress & { signal?: AbortSignal };
const describe = (snapshot: Snapshot | null) => snapshot && ({
  revision: snapshot.catalog.revision, generation: snapshot.generation,
  books: snapshot.books.map(book => String(book.id)),
});

function operation<T>(run: (signal: AbortSignal) => Promise<T>) {
  return Effect.tryPromise({ try: run, catch: cause => new ScriptureError({
    code: "unavailable", message: cause instanceof Error ? cause.message : "Offline library unavailable.", cause,
  }) });
}

/** Experimental, one BSB library per browser origin. Only check/install/update contact the catalog host. */
export function offlineBible({ catalog }: { catalog: string }) {
  const effects = {
    status: () => operation(async () => describe(await loadSnapshot())),
    check: () => operation(signal => fetchCatalog(catalog, signal)),
    install: (books: Books, options: Progress = {}) => operation(async signal =>
      describe(await installBooks(catalog, books, { ...options, signal }))!),
    update: (options: Progress = {}) => operation(async signal =>
      describe(await installBooks(catalog, "update", { ...options, signal }))!),
    remove: (books: Books) => operation(async () => describe(await removeBooks(books))),
    open: ({ fuzzy = false } = {}) => operation(async () => {
      const snapshot = await loadSnapshot();
      if (!snapshot) throw new Error("Install at least one book before opening the offline Bible.");
      return snapshotReader(snapshot, fuzzy);
    }),
  };
  return {
    effects,
    status: () => Effect.runPromise(effects.status()),
    check: (signal?: AbortSignal) => Effect.runPromise(effects.check(), { signal }),
    install: (books: Books, options?: Download) => Effect.runPromise(effects.install(books, options), { signal: options?.signal }),
    update: (options?: Download) => Effect.runPromise(effects.update(options), { signal: options?.signal }),
    remove: (books: Books) => Effect.runPromise(effects.remove(books)),
    open: (options?: { fuzzy?: boolean }) => Effect.runPromise(effects.open(options)),
  };
}
