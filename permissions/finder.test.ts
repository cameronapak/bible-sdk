// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { stubAOLab } from "../src/test/ao-lab-fetch";
import guide from "./index.html?raw";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.replaceChildren(); });

it("shows restrictions and incomplete books, but only offers a build for a full match", async () => {
  vi.stubGlobal("fetch", async () => new Response(null, { status: 403 }));
  const open = { language: "eng", languageEnglishName: "English", licenseUrl: "https://example.org/terms",
    license: { publicDomain: true, commercialUse: "allowed", derivatives: "allowed", attribution: "not-required", copyleft: false } };
  const full = { ...open, id: "FULL", name: "Full edition", licenseNotice: "Publisher credit" };
  let changed = false;
  let mismatch = false;
  let incomplete = false;
  const requests = stubAOLab(path => {
    if (path === "/available_translations.json") return { translations: [
      changed ? { ...full, license: undefined } : full,
      { ...open, id: "PART", name: "Partial edition" },
      { ...open, id: "NC", name: "Restricted edition", language: "por", languageEnglishName: "Portuguese",
        license: { ...open.license, publicDomain: false, commercialUse: "not-allowed", attribution: "required" } },
    ] };
    const id = path.split("/")[1];
    if (path === "/FULL/complete.json") return {
      translation: { ...full, numberOfBooks: 1, totalNumberOfChapters: 4, totalNumberOfVerses: 4,
        licenseNotice: mismatch ? "Different credit" : full.licenseNotice },
      books: [{ id: "JON", name: "Jonah", numberOfChapters: 4, totalNumberOfVerses: 4,
        chapters: [1, 2, 3, incomplete ? 3 : 4].map(number => ({ numberOfVerses: 1,
          chapter: { number, content: [{ type: "verse", number: 1, content: [`Fixture ${number}`] }] } })) }],
    };
    if (path.startsWith("/FULL/JON/")) {
      const number = parseInt(path.split("/")[3], 10);
      return {
        translation: mismatch && number === 4 ? { ...full, licenseNotice: "Different credit" } : full,
        book: { id: "JON", name: "Jonah", translationId: id },
        thisChapterReference: { translationId: id, book: "JON", chapter: number },
        chapter: { number, content: [{ type: "verse", number: 1, content: [`Fixture ${number}`] }] },
      };
    }
    return { translation: { id }, books: [{ id: "JON", name: "Jonah", firstChapterNumber: 1, lastChapterNumber: id === "PART" ? 3 : 4 }] };
  });
  const page = new DOMParser().parseFromString(guide, "text/html");
  document.body.append(page.querySelector("#finder")!);
  const { choose, lookup } = await import("./finder");
  choose();
  const form = document.querySelector<HTMLFormElement>("#project-options")!;
  await vi.waitFor(() => expect(form.querySelector<HTMLButtonElement>("[type=submit]")!.disabled).toBe(false));
  expect(document.getElementById("catalog-status")!.textContent).toContain("fetch.bible, bible-api.com");
  expect(form.querySelectorAll("[name=language]")).toHaveLength(1);
  document.getElementById("add-language")!.click();
  form.querySelectorAll<HTMLSelectElement>("[name=language]")[1].value = "pt";
  form.querySelector<HTMLSelectElement>("[name=book]")!.value = "JON";
  for (const use of ["commercial", "ai.prompt", "bundle"]) form.querySelector<HTMLInputElement>(`[value="${use}"]`)!.click();
  const results = document.getElementById("editions")!;
  const search = document.querySelector<HTMLInputElement>('[type="search"]')!;
  function check(edition: string) {
    search.value = edition;
    lookup();
    expect(form.hidden).toBe(false);
    form.requestSubmit();
    expect(form.hidden).toBe(true);
  }
  const book = form.querySelector<HTMLSelectElement>("[name=book]")!;
  const prompt = form.querySelector<HTMLInputElement>('[value="ai.prompt"]')!;
  const bundle = form.querySelector<HTMLInputElement>("[value=bundle]")!;
  prompt.click();
  bundle.click();
  book.value = "";
  const publisher = document.getElementById("publisher-result")!;
  for (const edition of ["NLT", "NIV", "CSB", "ESV"]) {
    check(edition);
    expect(publisher.textContent.includes("Just quoting?")).toBe(edition !== "NLT");
  }
  expect(publisher.querySelector<HTMLAnchorElement>(".route-links a")!.href).toBe("https://www.crossway.org/permissions/");
  expect(publisher.textContent).not.toContain("Fast route");
  book.value = "JON";
  check("esv");
  expect(publisher.textContent).not.toContain("Just quoting?");
  prompt.click();
  bundle.click();
  document.getElementById("back")!.click();
  search.focus();
  search.value = "new";
  search.dispatchEvent(new Event("input"));
  await vi.waitFor(() => expect(search.ariaExpanded).toBe("true"));
  for (const key of ["ArrowDown", "Escape", "ArrowDown", "ArrowDown", "Enter"]) {
    search.dispatchEvent(new KeyboardEvent("keydown", { key, cancelable: true }));
    if (key === "Escape") expect(search.ariaExpanded).toBe("false");
  }
  expect(search.value).toBe("NLT");
  form.requestSubmit();
  const availability = () => [...publisher.querySelectorAll("summary > small:first-child")].map(t => t.textContent);
  expect(availability()).toEqual(["Unconfirmed", "Listed"]);
  const answers = () => [...document.querySelectorAll(".publisher-fit [data-status]")].map(t => t.textContent);
  expect(answers()).toEqual(["Limited", "Prohibited", "Limited", "Permission required"]);
  const training = form.querySelector<HTMLInputElement>('[value="ai.training"]')!;
  document.getElementById("edit")!.click();
  training.click();
  form.requestSubmit();
  expect(answers()[2]).toBe("Unknown · conflicting terms");
  expect(document.querySelectorAll(".publisher-fit dd:nth-of-type(3) a")).toHaveLength(2);
  for (const [edition, expected] of Object.entries({
    esv: ["Permission required", "Prohibited", "Prohibited", "Permission required", "Permission required"],
    csb: ["Limited", "Prohibited", "Unknown · conflicting terms", "Limited", "Permission required"],
    nkjv: ["Limited", "Prohibited", "Unknown · conflicting terms", "Limited", "Permission required"],
    kjv: ["Permission required", "Unknown", "Permission required", "Limited", "Permission required"],
    bsb: Array(5).fill("Allowed"),
    niv: Array(5).fill("Permission required"),
  })) {
    check(edition);
    expect(answers()).toEqual(expected);
    if (edition === "nkjv") expect(publisher.textContent).toContain("5,000 monthly end users");
    if (edition === "kjv") expect(publisher.textContent).toContain("Crown Dependencies");
    if (edition === "niv") expect(availability()).toEqual(["Listed", "Listed"]);
    expect(document.querySelectorAll('.publisher-fit dd > a:first-of-type[href^="https://"]')).toHaveLength(5);
    if (edition === "esv") {
      expect(availability()).toEqual(["Unconfirmed", "Unavailable"]);
      expect(document.querySelector("#publisher-result")!.textContent).not.toContain("API.Bible rules");
      expect(document.querySelector(".publisher-fit")!.textContent).toContain("all of Jonah");
      book.value = "";
      check("esv");
      expect(publisher.textContent).not.toContain("Just quoting?");
      expect(answers().slice(-2)).toEqual(["Limited", "Limited"]);
      book.value = "JON";
    }
  }
  training.click();
  check("niv");
  expect(publisher.querySelector("h2")!.textContent).toContain("permission from Biblica");
  expect(publisher.querySelector("p")!.textContent).toContain("distributing Jonah");
  expect(publisher.querySelector<HTMLAnchorElement>(".primary-action")!.href).toBe("https://biblica.com/permission-request-form/");
  expect(document.getElementById("publisher-result")!.textContent).not.toContain("Fast route: license through a platform");
  expect(answers()).toEqual(Array(4).fill("Permission required"));
  expect(publisher.querySelector("details details .reasons [data-status=prohibited]")!.parentElement!.textContent).toContain("Redistribution");
  expect(results.textContent).toBe("");
  document.getElementById("alternatives")!.click();
  await vi.waitFor(() => expect(results.querySelector("summary small")?.textContent).toBe("1 matching source"));
  expect(publisher.textContent).toBe("Translations for your project");
  expect(results.textContent).toContain("No confirmed match in Portuguese");
  expect(results.querySelector(".no-match")!.textContent).toContain("prohibits commercial use");
  expect(results.textContent).toContain("Commercial use: Prohibited");
  expect(results.textContent).toContain("Check chapter range");
  expect(results.querySelectorAll("table")).toHaveLength(2);
  results.querySelector<HTMLButtonElement>('[aria-label="Why? Restricted edition"]')!.click();
  expect(results.querySelector(".book-download")).toBeNull();
  const report = new URL(results.querySelector<HTMLAnchorElement>('.access a[href*="issues/new"]')!.href);
  expect(report.searchParams.get("title")).toContain("AO Lab · Restricted edition (NC)");
  expect(report.searchParams.toString()).not.toMatch(/JON|commercial|ai.prompt/);
  results.querySelector<HTMLElement>(":scope > details > summary")!.click();
  results.querySelector<HTMLButtonElement>('[aria-label="Get Full edition"]')!.click();
  await vi.waitFor(() => expect(results.querySelector('a[href="/playground/?edition=FULL&chapter=JON.1#passage"]')).toBeTruthy());
  results.querySelector<HTMLElement>("details:has(> #build-FULL) > summary")!.click();
  await vi.waitFor(() => expect(results.textContent).toContain("--require commercial,ai.prompt,offline,redistribution"));
  expect(results.textContent).toContain("--edition FULL");
  expect(results.querySelectorAll("sensible-code")).toHaveLength(2);
  const snippet = results.querySelector("#example-FULL pre code")!.textContent;
  const { createScriptureClient } = await import("../src/data");
  const { createAOLabProvider } = await import("../src/providers/ao-lab");
  const run = new Function("createScriptureClient", "createAOLabProvider", "console",
    `return (async () => {${snippet.replace(/^import .*$/gm, "")} })()`);
  const log = vi.fn();
  await run(createScriptureClient, createAOLabProvider, { log });
  expect(log).toHaveBeenCalledWith(expect.stringContaining("Publisher credit"));
  changed = true;
  requests.length = 0;
  await expect(run(createScriptureClient, createAOLabProvider, { log })).rejects.toThrow();
  expect(requests).toEqual(["/available_translations.json"]);
  changed = false;
  const [download, zip] = results.querySelectorAll<HTMLButtonElement>(".book-download button");
  expect(zip.textContent).toBe("Download Jonah (ZIP)");
  const createURL = vi.fn((_file: Blob | MediaSource) => "blob:test");
  vi.stubGlobal("URL", class extends URL { static createObjectURL = createURL; });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  changed = true;
  download.click();
  await vi.waitFor(() => expect(results.textContent).toContain("Permission changed"));
  changed = false;
  mismatch = true;
  zip.click();
  expect(download.disabled).toBe(true);
  await vi.waitFor(() => expect(results.textContent).toContain("No file was saved"));
  expect(click).not.toHaveBeenCalled();
  mismatch = false;
  download.click();
  await vi.waitFor(() => expect(results.textContent).toContain("Download requested: FULL-JON.json"));
  expect(click).toHaveBeenCalledOnce();
  const data = JSON.parse(await (createURL.mock.calls[0][0] as Blob).text());
  expect(data.provider).toContain("AO Lab");
  expect(data.chapters).toHaveLength(4);
  expect(data.chapters[3].attribution.text).toContain("Publisher credit");
  expect(data.chapters[3].attribution.urls).toContain("https://bible.helloao.org/docs/");
  zip.click();
  await vi.waitFor(() => expect(results.textContent).toContain("Download requested: FULL-JON.zip"));
  const { ZipReader, BlobReader, TextWriter } = await import("@zip.js/zip.js/lib/zip-core-native.js");
  const archive = new ZipReader(new BlobReader(createURL.mock.calls[1][0] as Blob), { useWebWorkers: false });
  const files = new Map<string, string>();
  for (const entry of await archive.getEntries()) {
    if (!entry.directory) files.set(entry.filename, await entry.getData(new TextWriter()));
  }
  await archive.close();
  expect(files.get("README.txt")).toContain("AO Lab");
  expect(JSON.parse(files.get("LICENSES.json")!).usage).toEqual(data.usage);
  for (let chapter = 1; chapter <= 4; chapter++) {
    expect(JSON.parse(files.get(`chapters/00${chapter}.json`)!)).toEqual(data.chapters[chapter - 1]);
  }
  const picker = results.querySelector<HTMLSelectElement>(".book-download select")!;
  picker.value = "";
  picker.dispatchEvent(new Event("change"));
  incomplete = true;
  zip.click();
  await vi.waitFor(() => expect(results.textContent).toContain("No file was saved"));
  incomplete = false;
  mismatch = true;
  download.click();
  await vi.waitFor(() => expect(results.textContent).toContain("No file was saved"));
  expect(click).toHaveBeenCalledTimes(2);
  mismatch = false;
  zip.click();
  await vi.waitFor(() => expect(results.textContent).toContain("Download requested: FULL-complete.zip"));
  const complete = new ZipReader(new BlobReader(createURL.mock.calls[2][0] as Blob), { useWebWorkers: false });
  const jonah = (await complete.getEntries()).find(entry => entry.filename === "books/JON.json");
  if (!jonah || jonah.directory) throw new Error("Missing book file");
  expect(JSON.parse(await jonah.getData(new TextWriter()))).toEqual(data);
  await complete.close();
  document.getElementById("edit")!.click();
  form.querySelector<HTMLInputElement>("[value=bundle]")!.click();
  form.requestSubmit();
  await vi.waitFor(() => expect(results.textContent).toContain("1 matching source"));
  results.querySelector<HTMLButtonElement>('[aria-label="Get Full edition"]')!.click();
  expect(results.textContent).not.toContain("Save chapters for your build");
  document.getElementById("edit")!.click();
  form.querySelector<HTMLButtonElement>("#scope > div button")!.click();
  form.requestSubmit();
  await vi.waitFor(() => expect(results.textContent).toContain("1 matching source"));
  expect(results.textContent).not.toContain("Portuguese");
});

it("compares related listings without sharing rights, fetching text or scanning book lists", async () => {
  vi.resetModules();
  const translation = { identifier: "blivre", name: "Livre", language: "Portuguese", language_code: "pt", license: "Source credit" };
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo) => {
    const url = input instanceof Request ? input.url : String(input);
    requests.push(url);
    if (url === "https://bible-api.com/data") return Response.json({ translations: [translation] });
    if (url === "https://bible-api.com/data/blivre") return Response.json({ translation, books: [{ id: "JON", name: "Jonas" }] });
    if (url !== "https://v1.fetch.bible/manifest.json") throw Error(url);
    return Response.json({
      languages: { por: { english: "Portuguese" } },
      licenses: { nc: { name: "Noncommercial", restrictions: { forbid_commercial: true, forbid_limitless: true,
        forbid_derivatives: false, forbid_attributionless: false, forbid_other: false } } },
      bibles: { por_blj: { name: { local: "Livre partial" }, year: 2018, books_ot: ["jon"], partial: ["jon"],
        copyright: { licenses: [{ license: "nc", url: "https://example.org/nc" }] } } },
    });
  });
  stubAOLab(path => path === "/available_translations.json" ? { translations: [{ id: "por_blj", name: "Livre full", language: "por",
    licenseUrl: "https://example.org/terms",
    license: { publicDomain: true, commercialUse: "allowed", derivatives: "allowed", attribution: "not-required", copyleft: false } }] }
    : { translation: { id: path.split("/")[1] }, books: [{ id: "JON", name: "Jonah", firstChapterNumber: 1, lastChapterNumber: 4 }] });
  document.body.append(new DOMParser().parseFromString(guide, "text/html").querySelector("#finder")!);
  const { lookup } = await import("./finder");
  await vi.waitFor(() => expect(document.querySelector("fieldset:enabled")).toBeTruthy());
  const search = document.querySelector<HTMLInputElement>('[type="search"]')!;
  const form = document.querySelector<HTMLFormElement>("#project-options")!;
  search.value = "blivre";
  lookup();
  form.requestSubmit();
  const results = document.getElementById("publisher-result")!;
  await vi.waitFor(() => expect(results.querySelectorAll("details details")).toHaveLength(3));
  expect(results.querySelector(".book-download")).toBeNull();
  document.getElementById("edit")!.click();
  document.querySelector<HTMLSelectElement>("[name=book]")!.value = "JON";
  document.querySelector<HTMLInputElement>("[value=commercial]")!.click();
  form.requestSubmit();
  await vi.waitFor(() => expect(results.querySelector("h2")?.textContent).toContain("You can use Livre full"));
  expect(results.querySelector("p")!.textContent).toContain("AO Lab");
  expect(results.textContent).toContain("Partial book");
  expect(results.textContent).toContain("Commercial useProhibited");
  expect(results.querySelectorAll(".book-download")).toHaveLength(1);
  expect(results.textContent!.indexOf("Download Jonah")).toBeLessThan(results.textContent!.indexOf("Other providers"));
  expect(requests).toHaveLength(2);
  results.querySelector<HTMLButtonElement>(".route-links button")!.click();
  await vi.waitFor(() => expect(results.textContent).toContain("Completeness unverified"));
  expect(requests).toHaveLength(3);
  document.getElementById("back")!.click();
  search.value = "missing";
  search.dispatchEvent(new Event("input"));
  expect(document.querySelectorAll("#lookup-status .route-links a")).toHaveLength(2);
  expect(document.querySelector("#lookup-status")!.textContent).toContain("doesn’t mean a use is prohibited");
});
