import { writeSync } from "node:fs";

const reviewed = {
  id: "BSB", name: "Berean Standard Bible", language: "eng", licenseUrl: "https://berean.bible/",
  license: { publicDomain: true, attribution: "not-required", copyleft: false, commercialUse: "allowed", derivatives: "allowed" },
};
const demo = { id: "DEMO", name: "Demo Edition", language: "spa", licenseNotice: "Example credit\x1b[0m",
  license: { commercialUse: "not-allowed" } };
const aab = { ...reviewed, id: "AAB", shortName: "AAB", name: "Accessible Ancients Bible", englishName: "Accessible Ancients Bible",
  licenseUrl: "https://github.com/HelloAOLab/bibles/blob/main/AAB/LICENSE" };

// The parent asserts every request, including failed requests and retries.
globalThis.fetch = async (url, init) => {
  writeSync(3, `${url} ${init.redirect}\n`);
  if (url === "https://bible.helloao.org/api/available_translations.json") {
    return Response.json({ translations: [{ ...reviewed, website: "https://example.org/catalog" }, demo, aab, { ...reviewed, id: "opaque_42" }] });
  }
  if (url === "https://bible.helloao.org/api/DEMO/books.json") {
    return Response.json({ translation: demo, books: [{ id: "JHN", translationId: "DEMO", name: "Example book", firstChapterNumber: 2, lastChapterNumber: 3 }] });
  }
  if (/^https:\/\/bible\.helloao\.org\/api\/(BSB|AAB)\/JHN\/[34]\.json$/.test(url)) {
    const number = url.endsWith("3.json") ? 3 : 4;
    const edition = url.includes("/AAB/") ? aab : reviewed;
    return Response.json({
      translation: { ...edition, website: edition === aab ? "https://github.com/HelloAOLab" : "https://example.org/credit",
        ...(number === 4 && edition === reviewed ? { licenseNotes: "New restrictions" } : {}) },
      thisChapterReference: { translationId: edition === aab && number === 4 ? "OTHER" : edition.id, book: "JHN", chapter: number },
      book: { id: "JHN", name: "John", translationId: edition.id },
      chapter: { number, content: number === 3 ? [
        { type: "verse", number: 16, content: ["Synthetic\tverse."] },
        { type: "verse", number: 17, content: ["Unsafe\x1b[0mcontrol"] },
      ] : [{ type: "verse", number: 1, content: ["Synthetic verse."] }] },
    });
  }
  return new Response("Do not echo provider errors", { status: 404 });
};
