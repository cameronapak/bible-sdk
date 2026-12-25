import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { readBSB } from "../src/bsb-snapshot.ts";
import { validateBook, validateCatalog } from "../src/offline-library.ts";

function publish(path, bytes) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, bytes, { flag: "wx" });
    renameSync(temporary, path);
  } finally {
    rmSync(temporary, { force: true });
  }
}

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
  for (const { entry, bytes } of books) publish(join(directory, `${entry.hash}.gz`), bytes);
  publish(join(directory, "catalog.json"), JSON.stringify(catalog));
  return catalog;
}

if (import.meta.main) {
  const catalog = buildLibrary(JSON.parse(readFileSync(process.argv[2], "utf8")), process.argv[3]);
  console.log(`${catalog.books.length} books, ${catalog.books.reduce((sum, b) => sum + b.bytes, 0)} compressed bytes`);
}
