import { writeSync } from "node:fs";

const reviewed = {
  id: "BSB", name: "Berean Standard Bible", language: "eng", licenseUrl: "https://berean.bible/",
  license: { publicDomain: true, attribution: "not-required", copyleft: false, commercialUse: "allowed", derivatives: "allowed" },
};
const demo = { id: "DEMO", name: "Demo Edition", language: "spa", licenseNotice: "Example credit\x1b[0m",
  license: { commercialUse: "not-allowed" } };

// The parent asserts every request, including failed requests and retries.
globalThis.fetch = async (url, init) => {
  writeSync(3, `${url} ${init.redirect}\n`);
  if (url === "https://bible.helloao.org/api/available_translations.json") {
    return Response.json({ translations: [reviewed, demo] });
  }
  if (url === "https://bible.helloao.org/api/DEMO/books.json") {
    return Response.json({ books: [{ id: "JHN", name: "Example book", firstChapterNumber: 2, lastChapterNumber: 3 }] });
  }
  return new Response("Do not echo provider errors", { status: 404 });
};
