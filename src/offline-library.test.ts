import { afterEach, expect, it, vi } from "vitest";
import { Effect } from "effect";
import { createScriptureClient } from "./data";
import { createScriptureClient as effectClient } from "./data-effect";
import { offlineBible } from "./offline";
import { fetchCatalog, installBooks, loadSnapshot, removeBooks } from "./offline-library";

const url = "https://example.org/bsb/catalog.json";
const ids = ["GEN", "EXO", "TOB", "JHN"];

function catalog() {
  const revision = "a".repeat(64);
  return {
    format: 1, revision,
    translation: {
      id: "BSB", name: "Berean Standard Bible", shortName: "BSB", language: "eng", textDirection: "ltr", sha256: revision,
      website: "https://berean.bible/", licenseUrl: "https://berean.bible/",
      license: { attribution: "not-required", commercialUse: "allowed", derivatives: "allowed", copyleft: false, publicDomain: true },
      numberOfBooks: ids.length, totalNumberOfChapters: ids.length, totalNumberOfVerses: ids.length * 2,
    },
    books: ids.map((id, i) => ({
      id, name: id, order: 2 * i + 1, hash: i.toString(16).padStart(64, "0"), bytes: 10, numberOfChapters: 1, totalNumberOfVerses: 2,
    })),
  };
}

// A single in-memory slot for exercising the public API, not a browser transaction emulator.
function storage() {
  let value: unknown;
  vi.stubGlobal("indexedDB", { open() {
    const open = { onsuccess() {}, result: { close() {}, transaction() {
      const tx = { oncomplete() {}, objectStore: () => ({
        get() {
          const read = { result: structuredClone(value), onsuccess() {} };
          queueMicrotask(() => { read.onsuccess(); tx.oncomplete(); });
          return read;
        },
        put(next: unknown) { value = structuredClone(next); },
        delete() { value = undefined; },
      }) };
      return tx;
    } } };
    queueMicrotask(() => open.onsuccess());
    return open;
  } });
}

function book(id: string) {
  return {
    id, name: id, order: 2 * ids.indexOf(id) + 1, numberOfChapters: 1, totalNumberOfVerses: 2,
    chapters: [{ numberOfVerses: 2, chapter: { number: 1, footnotes: [], content: [
      { type: "verse", number: 1, content: ["First"] }, { type: "verse", number: 3, content: ["Third"] },
    ] } }],
  };
}

function resources() {
  storage();
  const data = catalog();
  const files = new Map<string, ArrayBuffer>();
  const fetch = vi.fn(async (input: string | URL) => String(input) === url ? Response.json(data) : new Response(files.get(String(input))));
  vi.stubGlobal("fetch", fetch);
  async function publish(id: string, value: unknown = book(id)) {
    const stream = new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream("gzip"));
    const bytes = await new Response(stream).arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const hash = Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
    Object.assign(data.books[ids.indexOf(id)], { hash, bytes: bytes.byteLength });
    files.set(new URL(`${hash}.gz`, url).href, bytes);
    return new Uint8Array(bytes);
  }
  return { data, fetch, publish };
}

afterEach(() => vi.unstubAllGlobals());

it("keeps reads and search pinned to one generation, without fallback to the network", async () => {
  const { data, fetch, publish } = resources();
  const library = offlineBible({ catalog: url });
  await publish("JHN");
  await library.install(["JHN"]);
  const old = createScriptureClient(await library.open());
  const updated = book("JHN");
  updated.chapters[0].chapter.content[0].content = ["Changed"];
  data.revision = data.translation.sha256 = "b".repeat(64);
  await publish("JHN", updated);
  await Effect.runPromise(library.effects.update());
  fetch.mockClear();
  const current = effectClient(await Effect.runPromise(library.effects.open({ fuzzy: true })));
  const request = { passageId: "JHN.1.1" };
  expect((await old.search({ query: "First" })).items).toMatchObject([request]);
  expect((await old.search({ query: "Firsr" })).items).toEqual([]);
  expect((await old.getPassage(request)).text).toBe("First");
  expect((await Effect.runPromise(current.search({ query: "Chagned" }))).items).toMatchObject([request]);
  expect((await Effect.runPromise(current.getPassage(request))).text).toBe("Changed");
  await expect(old.getPassage({ passageId: "JHN.1.2" })).rejects.toThrow();
  await expect(old.getPassage({ passageId: "GEN.1.1" })).rejects.toThrow();
  expect(await library.remove("all")).toBeNull();
  expect(await library.status()).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it("rejects unreviewed rights, wrong editions, revisions, duplicate books, bad hashes, order and totals", async () => {
  const { data } = resources();
  await expect(fetchCatalog(url)).resolves.toEqual(data);
  for (const change of [
    { id: "other" }, { license: {} }, { license: { ...data.translation.license, publicDomain: false } },
    { licenseNotes: "Additional restrictions" }, { sha256: "b".repeat(64) }, { totalNumberOfVerses: 133 },
  ]) {
    data.translation = Object.assign(catalog().translation, change);
    await expect(fetchCatalog(url)).rejects.toThrow(/catalog/);
  }
  data.translation = catalog().translation;
  for (const change of [{ id: "EXO" }, { id: "../" }, { order: 3 }, { hash: "invalid" }, { bytes: -1 }, { numberOfChapters: 2 }]) {
    data.books[0] = { ...catalog().books[0], ...change };
    await expect(fetchCatalog(url)).rejects.toThrow(/catalog/);
  }
  data.books = catalog().books.reverse();
  await expect(fetchCatalog(url)).rejects.toThrow(/order/);
});

it("uses catalog IDs across shifts in position and never drops an installed book on update", async () => {
  const { data, fetch, publish } = resources();
  await publish("TOB");
  await installBooks(url, ["TOB"]);
  function omit(id: string) {
    data.books = data.books.filter(book => book.id !== id);
    data.translation.numberOfBooks--;
    data.translation.totalNumberOfChapters--;
    data.translation.totalNumberOfVerses -= 2;
  }
  omit("EXO");
  fetch.mockClear();
  const snapshot = await installBooks(url, "update");
  expect(snapshot.books).toEqual([book("TOB")]);
  expect(fetch).toHaveBeenCalledTimes(1);
  omit("TOB");
  await expect(installBooks(url, "all")).rejects.toThrow(/missing book TOB/);
  expect(await loadSnapshot()).toEqual(snapshot);
});

it("preserves catalog order when later books finish downloading first", async () => {
  const { data, fetch, publish } = resources();
  await Promise.all(ids.map(id => publish(id)));
  let release!: () => void;
  const first = new Promise<void>(resolve => { release = resolve; });
  const original = fetch.getMockImplementation()!;
  fetch.mockImplementation(async input => {
    if (String(input).endsWith(`${data.books[0].hash}.gz`)) await first;
    return original(input);
  });
  const snapshot = await installBooks(url, "all", { onProgress: release });
  expect(snapshot.books).toEqual(ids.map(book));
  expect(await loadSnapshot()).toEqual(snapshot);
});

it("adds in catalog order, refreshes changed installed books only and restores and removes offline", async () => {
  const { data, fetch, publish } = resources();
  await publish("JHN");
  await publish("GEN");
  await installBooks(url, ["JHN"]);
  const progress = vi.fn();
  const added = await installBooks(url, ["GEN"], { onProgress: progress });
  expect(added.books).toEqual([book("GEN"), book("JHN")]);
  expect(progress.mock.calls).toEqual([[1, 2], [2, 2]]);
  expect(fetch).toHaveBeenCalledTimes(4);
  data.revision = data.translation.sha256 = "b".repeat(64);
  const changed = book("GEN");
  changed.chapters[0].chapter.content[0].content = ["Revised"];
  await publish("GEN", changed);
  const updated = await installBooks(url, "update");
  expect(updated.books).toEqual([changed, book("JHN")]);
  expect(updated.generation).not.toEqual(added.generation);
  expect(fetch).toHaveBeenCalledTimes(6);
  fetch.mockClear();
  expect(await loadSnapshot()).toEqual(updated);
  expect((await removeBooks(["JHN"]))?.books).toEqual([changed]);
  expect(await removeBooks("all")).toBeNull();
  expect(await loadSnapshot()).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it("keeps the searchable generation when a correctly hashed update has an unindexable verse", async () => {
  const { data, publish } = resources();
  await publish("GEN");
  const original = await installBooks(url, ["GEN"]);
  data.revision = data.translation.sha256 = "b".repeat(64);
  const changed = book("GEN");
  changed.chapters[0].chapter.content[1].content = ["…", "—"];
  await publish("GEN", changed);
  const library = offlineBible({ catalog: url });
  await expect(library.update()).rejects.toThrow(/Invalid BSB chapter/);
  expect(await loadSnapshot()).toEqual(original);
  const client = createScriptureClient(await library.open());
  expect((await client.search({ query: "Third" })).items).toMatchObject([{ passageId: "GEN.1.3" }]);
});

it("keeps the prior generation on incomplete, corrupt, invalid or cancelled downloads", async () => {
  const { data, publish } = resources();
  await publish("GEN");
  const original = await installBooks(url, ["GEN"]);
  const install = () => installBooks(url, ["EXO"]);
  const bytes = await publish("EXO");
  data.books[1].bytes++;
  await expect(install()).rejects.toThrow(/size/);
  data.books[1].bytes--;
  bytes[0] ^= 1;
  await expect(install()).rejects.toThrow(/SHA-256/);
  for (const change of [{ id: "GEN" }, { order: 1 }, { totalNumberOfVerses: 3 }]) {
    await publish("EXO", { ...book("EXO"), ...change });
    await expect(install()).rejects.toThrow(/book/);
  }
  const bad = book("EXO");
  const chapter = bad.chapters[0].chapter;
  const heading = { type: "heading", content: [{ lineBreak: true }] };
  await publish("EXO", { ...bad, chapters: [{ numberOfVerses: 2, chapter: { ...chapter, content: [heading, ...chapter.content] } }] });
  await expect(install()).rejects.toThrow(/book/);
  bad.chapters[0].chapter.content[1].number = 1;
  await publish("EXO", bad);
  await expect(install()).rejects.toThrow(/chapter/);
  const controller = new AbortController();
  await expect(installBooks(url, ["GEN"], { signal: controller.signal, onProgress: () => controller.abort() }))
    .rejects.toMatchObject({ name: "AbortError" });
  expect(await loadSnapshot()).toEqual(original);
});
