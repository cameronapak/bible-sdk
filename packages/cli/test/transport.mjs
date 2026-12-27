import { writeSync } from "node:fs";

const reviewed = {
  id: "BSB", name: "Berean Standard Bible", language: "eng", licenseUrl: "https://berean.bible/",
  license: { publicDomain: true, attribution: "not-required", copyleft: false, commercialUse: "allowed", derivatives: "allowed" },
};
const demo = { id: "DEMO", name: "Demo Edition", language: "spa", licenseNotice: "Example credit\x1b[0m",
  license: { commercialUse: "not-allowed" } };
const aab = { ...reviewed, id: "AAB", shortName: "AAB", name: "Accessible Ancients Bible", englishName: "Accessible Ancients Bible",
  licenseUrl: "https://github.com/HelloAOLab/bibles/blob/main/AAB/LICENSE" };
const open = { ...reviewed, id: "opaque_42", name: "Example Edition", licenseNotice: "Example Translators", licenseUrl: "https://example.org/terms" };
const credited = { ...open, id: "credited", website: "https://example.org/credit", licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
  license: { ...open.license, publicDomain: false, attribution: "required" } };
const shared = { ...credited, id: "shared", website: "https://example.org/edition", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
  licenseNotice: "© Example Translators. Revised 2025. No warranty.", license: { ...credited.license, copyleft: true } };

const personal = { ...credited, id: "personal", licenseUrl: "https://creativecommons.org/licenses/by-nc-nd/4.0/",
  license: { ...credited.license, commercialUse: "not-allowed", derivatives: "not-allowed" } };
const linked = { ...personal, id: "linked", licenseNotice: null, licenseNotes: "See source for credits and AI processing terms.", licenseUrl: personal.website };

// The parent asserts every request, including failed requests and retries.
globalThis.fetch = async (url, init) => {
  writeSync(3, `${url} ${init.redirect}\n`);
  if (url === "https://bible.helloao.org/api/available_translations.json") {
    return Response.json({ translations: [{ ...reviewed, website: "https://example.org/catalog" }, demo, aab, open, credited, shared,
      personal, linked, { ...open, id: "fin_wp" },
      { ...open, id: "restricted", licenseNotes: "No AI processing" },
      { ...open, id: "conflict", licenseUrl: credited.licenseUrl },
      { ...open, id: "unsupported", license: { ...open.license, ai: "not-allowed" } },
      { ...credited, id: "controls", licenseNotes: "Review\x1b[0m terms" },
      { ...credited, id: "unsafe", website: "https://user@example.org/" }] });
  }
  if (url === "https://bible.helloao.org/api/DEMO/books.json") {
    return Response.json({ translation: demo, books: [{ id: "JHN", translationId: "DEMO", name: "Example book", firstChapterNumber: 2, lastChapterNumber: 3 }] });
  }
  const edition = [reviewed, aab, open, credited, shared, personal, linked].find(item => url.startsWith(`https://bible.helloao.org/api/${item.id}/JHN/`));
  if (edition) {
    const number = url.endsWith("3.json") ? 3 : 4;
    return Response.json({
      translation: { ...edition, website: edition === aab ? "https://github.com/HelloAOLab" : "https://example.org/credit",
        ...(number === 4 && edition === reviewed ? { licenseNotes: "New restrictions" } : {}) },
      thisChapterReference: { translationId: edition === aab && number === 4 ? "OTHER" : edition.id, book: "JHN", chapter: number },
      book: { id: "JHN", name: "John", translationId: edition.id },
      chapter: { number, content: number === 3 ? [
        { type: "verse", number: 16, content: ["Synthetic\tverse."] },
        { type: "verse", number: 17, content: [edition === shared ? "End of chapter." : "Unsafe\x1b[0mcontrol"] },
      ] : [{ type: "verse", number: 1, content: ["Synthetic verse."] }] },
    });
  }
  return new Response("Do not echo provider errors", { status: 404 });
};
