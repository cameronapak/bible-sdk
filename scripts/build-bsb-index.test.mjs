import { expect, it } from "vitest";
import { buildBSBIndex } from "./build-bsb-index.mjs";
import { createScriptureClient } from "../src/data.ts";
import { localSearch } from "../src/local-search.ts";

const translation = {
  id: "BSB", name: "Berean Standard Bible", language: "eng", licenseUrl: "https://berean.bible/",
  license: { attribution: "not-required", commercialUse: "allowed", derivatives: "allowed", copyleft: false, publicDomain: true },
  sha256: "c".repeat(64), numberOfBooks: 1, totalNumberOfVerses: 2,
};
const content = [
  { type: "heading", content: ["A heading"] },
  { type: "verse", number: 16, content: [{ text: "He gave", wordsOfJesus: true }, "His one and only", { noteId: 17 }, "Son,"] },
  { type: "verse", number: 17, content: ["For God did not send His Son into the world"] },
];
const books = [{ id: "JHN", name: "John", numberOfChapters: 1, chapters: [{ chapter: { number: 3, content } }] }];

it("builds a text-free, revision-bound index consumable as bundled JSON", async () => {
  const { index } = buildBSBIndex({ translation: { ...translation, shortName: "BSB", englishName: "Berean Standard Bible" }, books });
  expect(index).not.toHaveProperty("text");
  expect(index.postings.son).toEqual([0, 1]);
  expect(index.postings.heading).toBeUndefined();
  const client = createScriptureClient({ search: localSearch({ index: JSON.parse(JSON.stringify(index)), revision: translation.sha256 }) });
  expect((await client.search({ query: "his gave" })).items).toEqual([{ passageId: "JHN.3.16", sourceId: "JHN.3.16", reference: "John 3:16" }]);
});

it("follows the supplied book list, including additional USFM books in a synthetic fixture", async () => {
  const extra = { ...books[0], id: "TOB", name: "Tobit" };
  const { index } = buildBSBIndex({ translation: { ...translation, numberOfBooks: 2, totalNumberOfVerses: 4 }, books: [extra, ...books] });
  const client = createScriptureClient({ search: localSearch({ index }) });
  expect((await client.search({ query: "son" })).items.map(item => item.passageId)).toEqual([
    "TOB.3.16", "JHN.3.16", "TOB.3.17", "JHN.3.17",
  ]);
  expect((await client.search({ query: "Tobit 3:16" })).items[0].passageId).toBe("TOB.3.16");
});

it.each([
  { shortName: "OTHER" }, { englishName: "Another edition" },
  { shortName: "" }, { englishName: "" },
  { languageName: "Español", languageEnglishName: "English" },
  { languageName: "English", languageEnglishName: "Spanish" },
  { license: { ...translation.license, offline: "not-allowed" } },
])("requires review before indexing disputed BSB evidence: %j", change => {
  expect(() => buildBSBIndex({ translation: { ...translation, ...change }, books })).toThrow(/Review the BSB edition and license/);
});

it("rejects incorrect editions, unknown permissions and truncated data", () => {
  for (const change of [{ id: "other" }, { license: {} }, { license: { ...translation.license, publicDomain: false } },
    { licenseNotes: "No indexes" }, { license: { ...translation.license, commercialUse: "not-allowed" } },
    { sha256: "" }, { totalNumberOfVerses: 3 }]) {
    expect(() => buildBSBIndex({ translation: { ...translation, ...change }, books })).toThrow();
  }
});
