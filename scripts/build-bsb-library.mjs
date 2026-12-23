import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { readBSB } from "../src/bsb-snapshot.ts";
import { validateBook, validateCatalog } from "../src/offline-library.ts";

// Serve the immutable books before replacing catalog.json. Old manifests can still finish installing.
export function buildLibrary(source, directory) {
  readBSB(source, () => {});
  const { translation } = source;
  mkdirSync(directory, { recursive: true });
  const books = source.books.map(book => {
    const { id, name, order, numberOfChapters, totalNumberOfVerses } = book;
    const bytes = gzipSync(JSON.stringify(book), { level: 9 });
    const hash = createHash("sha256").update(bytes).digest("hex");
    const entry = { id, name, order, numberOfChapters, totalNumberOfVerses, hash, bytes: bytes.length };
    validateBook(book, entry);
    return { entry, bytes };
  });
  const catalog = { format: 1, revision: translation.sha256, translation, books: books.map(b => b.entry) };
  validateCatalog(catalog);
  for (const { entry, bytes } of books) writeFileSync(join(directory, `${entry.hash}.gz`), bytes);
  const path = join(directory, "catalog.json");
  writeFileSync(`${path}.tmp`, JSON.stringify(catalog));
  renameSync(`${path}.tmp`, path);
  return catalog;
}

if (import.meta.main) {
  const catalog = buildLibrary(JSON.parse(readFileSync(process.argv[2], "utf8")), process.argv[3]);
  console.log(`${catalog.books.length} books, ${catalog.books.reduce((sum, b) => sum + b.bytes, 0)} compressed bytes`);
}
