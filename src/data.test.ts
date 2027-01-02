import { afterEach, expect, vi } from "vitest";
import { it } from "@effect/vitest";
import { Effect, Fiber, Layer, Schema, Tracer } from "effect";
import { RequestInit } from "effect/http/FetchHttpClient";
import { TestClock } from "effect/testing";
import { BibleSource, RequestPolicy, ScriptureError, createScriptureClient, scripture, validatePassageId, type BibleDataProvider } from "./data-effect";
import { createScriptureClient as createAsyncClient, ScriptureError as AsyncScriptureError, usageDecisions } from "./data";
import { aoLabProvider, createAOLabProvider, createHelloAOProvider, createYouVersionProvider, fetchDisplay, type BibleProvider } from "./providers";
import { createFetchBibleProvider } from "./providers/fetch-bible";
import { createBibleApiProvider } from "./providers/bible-api";
import { stubAOLab } from "./test/ao-lab-fetch";
import { stubYouVersion } from "./test/youversion-fetch";
import { renderYouVersionPassage } from "./server";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const bsb = { id: 3034, localized_title: "BSB", localized_abbreviation: "BSB", language_tag: "en", copyright: "Required notice" };

const reviewed = { id: "BSB", name: "Berean Standard Bible", language: "eng", licenseUrl: "https://berean.bible/",
  license: { publicDomain: true, commercialUse: "allowed", attribution: "not-required", derivatives: "allowed", copyleft: false } };

it("checks edition rights lazily from the catalog alone and never infers grants from an ID", async () => {
  const { license, ...edition } = reviewed;
  const paths = stubAOLab(() => ({ translations: [
    { ...edition, license }, { ...edition, id: "unknown", licenseUrl: "javascript:alert(1)" },
    { ...edition, id: "NC", license: { commercialUse: "not-allowed" }, licenseNotes: "Contact publisher" },
  ] }));
  const provider = createAOLabProvider();
  const client = createAsyncClient({ provider });
  const native = createScriptureClient({ provider });
  const program = native.getUsage({ versionId: "BSB" });
  expect(paths).toEqual([]);
  const usage = await Effect.runPromise(program);
  expect(usage.redistribution?.status).toBe("allowed");
  expect(usage).toMatchObject({ provider: "helloao", commercial: { status: "allowed" }, offline: { status: "allowed" }, ai: { prompt: { status: "allowed" } }, reporting: { kind: "none" } });
  expect(await client.getUsage()).toEqual(usage);
  expect(await Effect.runPromise(scripture.getUsage().pipe(Effect.provide(native.layer)))).toEqual(usage);
  const unknown = await client.getUsage({ versionId: "unknown" });
  expect(unknown.redistribution).toBeUndefined();
  expect(usageDecisions(unknown).redistribution.status).toBe("unknown");
  expect(usageDecisions(usage).commercial.sources.map(s => s.url)).toEqual(["https://bible.helloao.org/docs/terms.html", reviewed.licenseUrl]);
  expect(unknown.commercial.status).toBe("unknown");
  expect(unknown.sources.every(({ url }) => url.startsWith("https://"))).toBe(true);
  expect(await client.getUsage({ versionId: "NC" })).toMatchObject({ commercial: { status: "prohibited" }, attribution: expect.stringContaining("Contact publisher") });
  await expect(client.getUsage({ versionId: "missing" })).rejects.toMatchObject({ code: "unavailable" });
  expect(paths).toEqual(["/available_translations.json"]);
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ translations: [{ ...edition, license }] })));
  const mirror = createAsyncClient({ provider: createAOLabProvider({ baseUrl: "https://example.org" }) });
  expect((await mirror.getUsage()).ai.prompt.status).toBe("unknown");
});

const restricted = { ...reviewed, license: { commercialUse: "not-allowed" }, licenseNotice: "Publisher", licenseNotes: "Noncommercial only" };

const strictChapter = {
  translation: reviewed, book: { id: "JHN", name: "John", translationId: "BSB" },
  thisChapterReference: { translationId: "BSB", book: "JHN", chapter: 3 },
  chapter: { number: 3, content: [{ type: "verse", number: 16, content: ["Fixture"] }] },
};

it("checks passage terms before requesting chapters and again against returned edition metadata", async () => {
  let catalog = restricted;
  let translation = { ...reviewed, license: { ...reviewed.license, copyleft: true } };
  const paths = stubAOLab(path => path === "/available_translations.json" ? { translations: [catalog] } : { ...strictChapter, translation });
  const client = createAsyncClient({ provider: createAOLabProvider({ verifyPassage: true }) });
  const read = () => client.getPassage({ passageId: "JHN.3.16" });
  await expect(read()).rejects.toMatchObject({ code: "unsupported" });
  expect(paths).toEqual(["/available_translations.json"]);
  catalog = { ...reviewed, licenseNotice: "", licenseNotes: "" };
  client.clearCache();
  await expect(read()).rejects.toMatchObject({ code: "invalid_response" });
  translation = reviewed;
  await expect(read()).resolves.toMatchObject({ text: "Fixture" });
});

it("withholds an in-flight strict chapter after a cache clear and withdrawal", async () => {
  let release!: (value: typeof strictChapter) => void;
  const pending = new Promise<typeof strictChapter>(resolve => { release = resolve; });
  let withdrawn = false;
  const paths = stubAOLab(path => path === "/available_translations.json"
    ? { translations: [withdrawn ? restricted : reviewed] } : pending);
  const client = createAsyncClient({ provider: createAOLabProvider({ verifyPassage: true }) });
  const read = client.getPassage({ passageId: "JHN.3.16" });
  await vi.waitFor(() => expect(paths).toContain("/BSB/JHN/3.json"));
  withdrawn = true;
  await client.clearCache();
  expect((await client.getUsage()).commercial.status).toBe("prohibited");
  release(strictChapter);
  await expect(read).rejects.toMatchObject({ code: "unavailable" });
});

it("rejects unsafe credit before loading a chapter without changing public-domain rights", async () => {
  const paths = stubAOLab(() => ({ translations: [{ ...reviewed, website: "https://user@example.org" }] }));
  const client = createAsyncClient({ provider: createAOLabProvider({ verifyPassage: true }) });
  const usage = await client.getUsage();
  expect(usage.commercial.status).toBe("allowed");
  expect(usage.redistribution?.status).toBe("allowed");
  await expect(client.getPassage({ passageId: "JHN.3.16" })).rejects.toMatchObject({ code: "unsupported" });
  expect(paths).toEqual(["/available_translations.json"]);
});

it.each([
  { thisChapterReference: undefined },
  { thisChapterReference: { ...strictChapter.thisChapterReference, translationId: "OTHER" } },
  { thisChapterReference: { ...strictChapter.thisChapterReference, book: "ROM" } },
  { thisChapterReference: { ...strictChapter.thisChapterReference, chapter: 4 } },
  { book: { ...strictChapter.book, translationId: "OTHER" } },
  { translation: { ...reviewed, website: "javascript:alert(1)" } },
  { translation: { ...reviewed, website: "https://user@example.org" } },
  { translation: { ...reviewed, licenseNotice: "Changed notice" } },
  { translation: { ...reviewed, licenseNotes: "Changed conditions" } },
  { translation: { ...reviewed, license: { ...reviewed.license, publicDomain: false, commercialUse: "not-allowed" } } },
])("withholds inconsistent identity or unsafe credit in strict reads: %j", async fields => {
  stubAOLab(path => path === "/available_translations.json" ? { translations: [reviewed] } : { ...strictChapter, ...fields });
  const client = createAsyncClient({ provider: createAOLabProvider({ verifyPassage: true }) });
  await expect(client.getPassage({ passageId: "JHN.3.16" })).rejects.toMatchObject({ code: "invalid_response" });
});

it.each([["OTHER", "BSB"], ["BSB", "OTHER"]])("checks both discovery identities (%s, %s)", async (id, translationId) => {
  stubAOLab(() => ({ translation: { id }, books: [{ ...strictChapter.book, translationId, firstChapterNumber: 1, lastChapterNumber: 3 }] }));
  const client = createAsyncClient({ provider: createAOLabProvider({ verifyPassage: true }) });
  await expect(client.listBooks()).rejects.toMatchObject({ code: "invalid_response" });
  await expect(client.listChapters({ bookId: "JHN" })).rejects.toMatchObject({ code: "invalid_response" });
});

it("honors a newer catalog denial even when the approved chapter is still cached", async () => {
  let withdrawn = false;
  const paths = stubAOLab(path => {
    if (path === "/available_translations.json") return { translations: [withdrawn ? restricted : reviewed] };
    if (path.endsWith("/books.json")) return { translation: { id: path.split("/")[1] }, books: [] };
    return strictChapter;
  });
  const provider = createAOLabProvider({ verifyPassage: true });
  const client = createAsyncClient({ provider });
  const read = () => client.getPassage({ passageId: "JHN.3.16" });
  const display = () => fetchDisplay(provider, "BSB", "JHN.3.16");
  await display();
  await read();
  withdrawn = true;
  // Evict the older catalog while keeping the last chapter in the 256-entry adapter cache.
  for (let i = 0; i < 255; i++) await client.listBooks({ versionId: `test${i}` });
  await expect(read()).rejects.toMatchObject({ code: "unsupported" });
  expect((await client.getUsage()).commercial.status).toBe("prohibited");
  await expect(display()).rejects.toMatchObject({ code: "unsupported" });
  expect(paths.filter(path => path === "/BSB/JHN/3.json")).toHaveLength(1);
});

const openEdition = { id: "spa_fixture", name: "Edición de prueba", language: "spa",
  licenseUrl: "https://publisher.example/license", license: reviewed.license };

it.each([
  ["zh-Hans", "zh-Hant"],
  ["es-MX", "es-ES"],
])("verifies the full catalog language %s and rejects %s", async (language, other) => {
  const edition = { ...openEdition, language };
  let chapterLanguage = other;
  stubAOLab(path => path === "/available_translations.json" ? { translations: [edition] } : {
    ...strictChapter, translation: { ...edition, language: chapterLanguage },
    book: { ...strictChapter.book, translationId: edition.id },
    thisChapterReference: { ...strictChapter.thisChapterReference, translationId: edition.id },
  });
  const client = createAsyncClient({ provider: createAOLabProvider({ verifyPassage: true }) });
  const read = () => client.getPassage({ versionId: edition.id, passageId: "JHN.3.16" });
  await expect(read()).rejects.toMatchObject({ code: "invalid_response" });
  chapterLanguage = language.toLowerCase();
  await client.clearCache();
  await expect(read()).resolves.toMatchObject({ text: "Fixture" });
});

it("trusts hosted public-domain terms with or without credit and preserves additional notes for review", async () => {
  const paths = stubAOLab(() => ({ translations: [openEdition,
    { ...openEdition, id: "credited", licenseNotice: "Example Translation Society" },
    { ...openEdition, id: "renamed", licenseNotice: "Example Translators", licenseNotes: "Edition note" },
  ] }));
  const provider = createAOLabProvider();
  const client = createAsyncClient({ provider });
  for (const versionId of [openEdition.id, "credited", "renamed"]) {
    const usage = await client.getUsage({ versionId });
    expect(await Effect.runPromise(createScriptureClient({ provider }).getUsage({ versionId }))).toEqual(usage);
    for (const use of [usage.commercial, usage.offline, usage.cache, usage.ai.prompt, usage.ai.training, usage.redistribution]) {
      expect(use?.status).toBe(versionId === "renamed" ? "conditional" : "allowed");
    }
    expect(usage.attribution).toContain(openEdition.name);
    if (versionId === "credited") expect(usage.attribution).toContain("Example Translation Society");
    if (versionId === "renamed") {
      expect(usage.attribution).toContain("Example Translators Edition note");
      for (const use of [usage.ai.prompt, usage.ai.training]) {
        expect(use.reason).toMatch(/review.*Edition note/i);
        expect(use.reason).not.toMatch(/Use the text in model context|permits model development/);
      }
    }
    expect(usage.sources.map(s => s.url)).toContain(openEdition.licenseUrl);
    expect(JSON.stringify(usage)).not.toMatch(/BSB|berean\.bible/);
  }
  expect(paths).toEqual(["/available_translations.json"]);
});

it.each(["https://example.org/details?id=example", "https://creativecommons.org/licenses/by-nd/4.0/", "http://creativecommons.org/licenses/by-nd/3.0/br/"])("keeps linked attribution and notes for %s without requiring a notice or second link", async licenseUrl => {
  const edition = { ...openEdition, licenseUrl, website: licenseUrl, licenseNotes: "Source <edition> & credits",
    license: { ...openEdition.license, publicDomain: false, attribution: "required", derivatives: "not-allowed" } };
  stubAOLab(path => path === "/available_translations.json" ? { translations: [edition] } : {
    ...strictChapter, translation: edition,
    book: { ...strictChapter.book, translationId: edition.id },
    thisChapterReference: { ...strictChapter.thisChapterReference, translationId: edition.id },
  });
  const provider = createAOLabProvider({ verifyPassage: true });
  const client = createAsyncClient({ provider });
  const result = await client.getPassage({ versionId: edition.id, passageId: "JHN.3.16" });
  expect(result.attribution.text).toContain(edition.name);
  expect(result.attribution.text).toContain("Free Use Bible API");
  expect(result.attribution.urls).toEqual([licenseUrl, "https://bible.helloao.org/docs/"]);
  expect(result.instructions.some(i => i.text === edition.licenseNotes)).toBe(true);
  const display = await provider.getPassage(edition.id, "JHN.3.16");
  expect(display.attributionHtml).toContain("Source &lt;edition&gt; &amp; credits");
  expect(display.attributionHtml).not.toContain("<edition>");
});

it.each(["ron_bayash", "ARBNAV", "car_wbt", "amh_amh", "eng_leb"])("holds known unresolved evidence for %s before requesting a chapter", async id => {
  const paths = stubAOLab(() => ({ translations: [{ ...openEdition, id, license: { ...openEdition.license, publicDomain: false, commercialUse: "not-allowed" } }] }));
  const client = createAsyncClient({ provider: createAOLabProvider({ verifyPassage: true }) });
  const usage = await client.getUsage({ versionId: id });
  expect(usage.commercial.status).toBe("prohibited");
  if (id === "eng_leb") {
    expect(usage.commercial.reason).toMatch(/AO Lab.*Lexham/);
    expect(usage.sources.some(s => s.url === "https://biblia.com/books/leb/article/TITLE")).toBe(true);
  }
  expect(usage.ai.prompt.status).toBe(id === "car_wbt" ? "conflicting" : "unknown");
  expect(usage.reporting.text).toContain("AO Lab");
  await expect(client.getPassage({ versionId: id, passageId: "JHN.3.16", noncommercial: true })).rejects.toMatchObject({ code: "unsupported" });
  expect(paths).toEqual(["/available_translations.json"]);
});

it.each([
  { license: null }, { license: { publicDomain: true } }, { licenseUrl: null },
  { license: { ...reviewed.license, training: "not-allowed" } },
  { licenseNotes: "Written permission required", license: null },
])("does not infer grants from incomplete or unresolved evidence: %j", async fields => {
  stubAOLab(() => ({ translations: [{ ...openEdition, ...fields }] }));
  const usage = await createAsyncClient().getUsage({ versionId: openEdition.id });
  expect(usage).toMatchObject({
    commercial: { status: "unknown" }, offline: { status: "unknown" }, cache: { status: "unknown" },
    ai: { prompt: { status: "unknown" }, training: { status: "unknown" } }, reporting: { kind: "none" },
  });
});

it.each([
  { license: { ...reviewed.license, copyleft: true } },
  { license: { ...reviewed.license, derivatives: "not-allowed" } },
  { license: { ...reviewed.license, attribution: "required" } },
  { licenseUrl: "https://creativecommons.org/licenses/by-nc/4.0/" },
  { licenseUrl: "https://creativecommons.org./licenses/by-nc/4.0/" },
])("reports conflicts with the public-domain declaration: %j", async fields => {
  const paths = stubAOLab(() => ({ translations: [{ ...openEdition, ...fields }] }));
  const client = createAsyncClient({ provider: createAOLabProvider({ verifyPassage: true }) });
  const usage = await client.getUsage({ versionId: openEdition.id });
  for (const use of [usage.commercial, usage.offline, usage.cache, usage.ai.prompt, usage.ai.training]) {
    expect(use.status).toBe("conflicting");
  }
  await expect(client.getPassage({ versionId: openEdition.id, passageId: "JHN.3.16" })).rejects.toMatchObject({ code: "unsupported" });
  expect(paths).toEqual(["/available_translations.json"]);
});

it("rejects redirected catalogs without requiring Workers support for redirect: error", async () => {
  let redirect = false;
  vi.stubGlobal("fetch", async (_input: string, init: globalThis.RequestInit) => {
    if (init.redirect === "error") throw new TypeError("Unsupported redirect mode");
    if (redirect && init.redirect === "manual") return Response.redirect("https://mirror.example/", 302);
    return Response.json({ translations: [reviewed] });
  });
  const client = createAsyncClient();
  expect((await client.getUsage()).commercial.status).toBe("allowed");
  client.clearCache();
  redirect = true;
  await expect(client.getUsage()).rejects.toBeInstanceOf(ScriptureError);
});

it.each(["AAB", "BSB"])("uses catalog rights without inferring a publisher from %s", async id => {
  stubAOLab(() => ({ translations: [{ ...openEdition, id }] }));
  const usage = await createAsyncClient().getUsage({ versionId: id });
  expect(usage.commercial.status).toBe("allowed");
  expect(usage.sources.map(s => s.url)).toContain(openEdition.licenseUrl);
  expect(JSON.stringify(usage)).not.toMatch(/berean\.bible|CC0|translations\/AAB/);
});

it.each(["by-nc", "by-nd", "by-sa"])("flags incompatible CC %s links even on copyrighted editions", async code => {
  const license = { ...reviewed.license, publicDomain: false, attribution: "required" };
  stubAOLab(() => ({ translations: [{ ...openEdition, license, licenseUrl: `https://creativecommons.org/licenses/${code}/4.0/` }] }));
  expect((await createAsyncClient().getUsage({ versionId: openEdition.id })).commercial.status).toBe("conflicting");
});

it.each(["by-nc", "by-nc-sa", "by-nc-nd"])("requires a fresh declaration for each verified CC %s excerpt", async code => {
  const license = { publicDomain: false, attribution: "required", commercialUse: "not-allowed",
    copyleft: code.endsWith("-sa"), derivatives: code.endsWith("-nd") ? "not-allowed" : "allowed" };
  const edition = { ...openEdition, license, licenseNotice: "Example Society", website: "https://publisher.example/",
    licenseUrl: `https://creativecommons.org/licenses/${code}/4.0/` };
  const versionId = edition.id;
  let translation = edition;
  const paths = stubAOLab(path => path === "/available_translations.json" ? { translations: [edition] } : {
    ...strictChapter, translation, book: { ...strictChapter.book, translationId: versionId },
    thisChapterReference: { ...strictChapter.thisChapterReference, translationId: versionId },
  });
  const client = createAsyncClient({ provider: createAOLabProvider({ verifyPassage: true }) });
  const usage = await client.getUsage({ versionId });
  expect(usage.commercial.status).toBe("prohibited");
  expect(usage.redistribution?.reason).toMatch(/noncommercial/i);
  expect(usage.ai.prompt).toMatchObject({ status: "conditional", reason: expect.stringMatching(/Noncommercial only/) });
  if (license.copyleft) expect(usage.attribution).toContain("same license");
  if (license.derivatives === "not-allowed") expect(usage.attribution).toContain("unchanged");
  const request = { versionId, passageId: "JHN.3.16" };
  await expect(client.getPassage(request)).rejects.toMatchObject({ requiredDeclaration: "noncommercial" });
  expect(paths).toEqual(["/available_translations.json"]);
  const result = await client.getPassage({ ...request, noncommercial: true });
  expect(result.text).toBe("Fixture");
  expect(result.attribution.text).toContain(`CC ${code.toUpperCase()} 4.0`);
  await expect(client.getPassage(request)).rejects.toMatchObject({ code: "unsupported" });
  translation = { ...edition, license: { ...license, commercialUse: "allowed" } };
  client.clearCache();
  await expect(client.getPassage({ ...request, noncommercial: true })).rejects.toMatchObject({ code: "invalid_response" });
});

it.each([undefined, "Example Society"])("preserves ShareAlike conditions on AO Lab’s AI grant with credit %s", async licenseNotice => {
  const license = { ...reviewed.license, publicDomain: false, attribution: "required", copyleft: true };
  const edition = { ...openEdition, license, licenseNotice, licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/", website: "https://publisher.example/" };
  const paths = stubAOLab(() => ({ translations: [edition] }));
  const client = createAsyncClient({ provider: createAOLabProvider({ verifyPassage: true }) });
  const usage = await client.getUsage({ versionId: edition.id });
  expect(usage.commercial).toMatchObject({ status: "conditional", reason: expect.stringMatching(/attribution.*same license/) });
  expect(usage.attribution).toMatch(/rename/i);
  expect(usage.cache.status).toBe("conditional");
  expect(usage.offline).toMatchObject({ status: "conditional", reason: expect.stringMatching(/unchanged/) });
  expect(usage.ai.prompt.status).toBe("conditional");
  expect(usage.ai.training).toMatchObject({ status: "conditional", reason: expect.stringMatching(/review.*same license/i) });
  if (licenseNotice) {
    expect(usage.attribution).toContain(licenseNotice);
    expect(usage.attribution).toContain("compatible license");
    expect(usage.redistribution?.reason).toContain("compatible license");
    expect(usage.redistribution).toMatchObject({ status: "conditional", reason: expect.stringContaining("CC BY-SA 4.0") });
  }
  expect(paths).toEqual(["/available_translations.json"]);
});

it("keeps known conditions visible when another permission is prohibited or unresolved", async () => {
  const license = { ...reviewed.license, publicDomain: false, attribution: "required", derivatives: "not-allowed" };
  stubAOLab(() => ({ translations: [
    { ...openEdition, license },
    { ...openEdition, id: "limited", license: { ...license, commercialUse: "not-allowed" } },
    { ...openEdition, id: "notice", licenseNotice: "Example Society", licenseNotes: "Additional conditions", license: { ...license, derivatives: "allowed", copyleft: true } },
    { ...openEdition, id: "broken", licenseNotice: "Example Society", license: { ...license, derivatives: "allowed", copyleft: true },
      licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/](https://creativecommons.org/licenses/by-sa/4.0/)/" },
  ] }));
  const client = createAsyncClient();
  const unchanged = await client.getUsage({ versionId: openEdition.id });
  for (const use of [unchanged.commercial, unchanged.offline, unchanged.cache]) {
    expect(use.status).toBe("conditional");
    expect(use.reason).toContain("creating or distributing adaptations");
  }
  const limited = await client.getUsage({ versionId: "limited" });
  expect(limited.commercial.status).toBe("prohibited");
  expect(limited.attribution).toMatch(/attribution.*creating or distributing adaptations/);
  for (const versionId of ["notice", "broken"]) {
    const usage = await client.getUsage({ versionId });
    for (const use of [usage.commercial, usage.offline, usage.cache]) expect(use.status).toBe(versionId === "broken" ? "unknown" : "conditional");
    expect(usage.attribution).toContain("Example Society");
    expect(usage.attribution).toContain("same license");
  }
});

it("applies UK reproduction guidance only to the identified Authorized Version editions", async () => {
  const paths = stubAOLab(() => ({ translations: [
    ...["eng_kjv", "eng_kja", "eng_cpb"].map(id => ({ ...openEdition, id })),
    { ...openEdition, id: "tha_kjv", shortName: "KJV" },
  ] }));
  const client = createAsyncClient();
  for (const versionId of ["eng_kjv", "eng_kja", "eng_cpb"]) {
    const usage = await client.getUsage({ versionId });
    expect(usage.commercial).toMatchObject({ status: "conditional", reason: expect.stringContaining("United Kingdom") });
    for (const use of [usage.offline, usage.cache, usage.ai.prompt, usage.ai.training]) {
      expect(use.status).toBe("conditional");
      expect(use.reason).toMatch(/reproduction by any means/i);
    }
  }
  expect((await client.getUsage({ versionId: "tha_kjv" })).sources.some(s => s.url.includes("cambridge.org"))).toBe(false);
  expect(paths).toEqual(["/available_translations.json"]);
});

it.each(["fin_wp", "sin_wp", "ron_wp"])("retains AO Lab’s territorial qualification for %s alongside credit", async id => {
  const translation = { ...openEdition, id, licenseNotice: "Example credit" };
  stubAOLab(path => path === "/available_translations.json" ? { translations: [translation] } : {
    ...strictChapter, translation, book: { ...strictChapter.book, translationId: id },
    thisChapterReference: { ...strictChapter.thisChapterReference, translationId: id },
  });
  const client = createAsyncClient({ provider: createAOLabProvider({ verifyPassage: true }) });
  const usage = await client.getUsage({ versionId: id });
  expect(usage.redistribution).toMatchObject({ status: "conditional", reason: expect.stringContaining(id === "ron_wp" ? "death" : "United States") });
  expect(usage.attribution).toContain("Example credit");
  const passage = await client.getPassage({ versionId: id, passageId: "JHN.3" });
  expect(passage.attribution.text).toContain(id === "ron_wp" ? "death" : "United States");
});

it("rechecks a changed edition license after clearing the catalog", async () => {
  let license = openEdition.license;
  stubAOLab(() => ({ translations: [{ ...openEdition, license }] }));
  const client = createAsyncClient();
  const options = { versionId: openEdition.id };
  expect((await client.getUsage(options)).ai.prompt.status).toBe("allowed");
  license = { ...license, commercialUse: "not-allowed" };
  client.clearCache();
  expect(await client.getUsage(options)).toMatchObject({ commercial: { status: "prohibited" }, ai: { prompt: { status: "conflicting" } } });
});

it("recognizes the hosted BSB names and keeps explicit prohibitions even when names conflict", async () => {
  const names = { shortName: "BSB", englishName: "Berean Standard Bible" };
  let edition = { ...reviewed, ...names };
  stubAOLab(() => ({ translations: [edition] }));
  const client = createAsyncClient({ provider: createAOLabProvider() });
  expect((await client.getUsage()).commercial.status).toBe("allowed");
  edition = { ...edition, shortName: "OTHER", license: { ...edition.license, commercialUse: "not-allowed" } };
  client.clearCache();
  expect((await client.getUsage()).commercial.status).toBe("prohibited");
});

it("withholds blanket BSB grants when the license adds a restriction", async () => {
  stubAOLab(() => ({ translations: [{ ...reviewed, license: { ...reviewed.license, training: "not-allowed" } }] }));
  const client = createAsyncClient({ provider: createAOLabProvider() });
  expect(await client.getUsage()).toMatchObject({
    offline: { status: "unknown" }, ai: { training: { status: "unknown" } },
  });
});

it.each([[reviewed, restricted], [restricted, reviewed]])("rejects ambiguous AO rights regardless of order", async (first, second) => {
  const paths = stubAOLab(() => ({ translations: [first, second] }));
  const provider = createAOLabProvider();
  await expect(createAsyncClient({ provider }).getUsage()).rejects.toMatchObject({ code: "invalid_response" });
  await expect(Effect.runPromise(createScriptureClient({ provider }).getUsage())).rejects.toMatchObject({ code: "invalid_response" });
  expect(paths).toEqual(["/available_translations.json"]);
});

it("isolates malformed rights and requires usable, consistent evidence for commercial guidance", async () => {
  const paths = stubAOLab(() => ({ translations: [reviewed,
    { ...reviewed, id: "broken", license: { commercialUse: null } },
    { ...reviewed, id: "unsafe", licenseUrl: "https://publisher.example@other.example/license" },
    { ...reviewed, id: "notes", licenseNotes: "Noncommercial only" },
  ] }));
  const client = createAsyncClient({ provider: createAOLabProvider({ baseUrl: "https://bible.helloao.org/api/" }) });
  expect(await client.listVersions()).toHaveLength(4);
  expect((await client.getUsage()).commercial.status).toBe("allowed");
  await expect(client.getUsage({ versionId: "broken" })).rejects.toMatchObject({ code: "invalid_response" });
  const unsafe = await client.getUsage({ versionId: "unsafe" });
  expect(unsafe.sources.map(s => s.url).join()).not.toContain("other.example");
  expect(unsafe.commercial.status).toBe("unknown");
  expect(await client.getUsage({ versionId: "notes" })).toMatchObject({ commercial: { status: "conditional" }, attribution: expect.stringContaining("Noncommercial only"), reporting: { kind: "none" } });
  expect(paths).toEqual(["/available_translations.json"]);
});

it("keeps AO mirror restrictions, notes and sources without inheriting permissions", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ translations: [{ ...restricted, website: "https://publisher.example/" }] })));
  const usage = await createAsyncClient({ provider: createAOLabProvider({ baseUrl: "https://mirror.example" }) }).getUsage();
  expect(usage.commercial.status).toBe("prohibited");
  expect(usage.attribution).toContain("Publisher Noncommercial only");
  expect(usage.sources.map(s => s.url)).toEqual(expect.arrayContaining([restricted.licenseUrl, "https://publisher.example/"]));
});

it("keeps YouVersion restrictions on BSB and requests only edition details", async () => {
  const requests = stubYouVersion(() => bsb);
  const client = createAsyncClient({ provider: createYouVersionProvider({ yvpPublicAppKey: "test" }) });
  const usage = await client.getUsage({ versionId: "3034" });
  expect(usage).toMatchObject({ commercial: { status: "conflicting" }, cache: { followResponseHeaders: true },
    ai: { training: { status: "prohibited" } }, attribution: "Required notice", reporting: { kind: "youversion" } });
  expect(usage.privacy).toContain("installation ID");
  expect(usage.cache.reason).toMatch(/no-store.*no-cache.*5xx/);
  expect(usage.offline.status).toBe("unknown");
  expect(usage.redistribution).toMatchObject({ status: "prohibited", reason: expect.stringContaining("permanent copies") });
  expect(usageDecisions(usage).redistribution.sources.map(s => s.url)).toContain("https://developers.youversion.com/guides/caching");
  expect(await Effect.runPromise(createScriptureClient({ provider: createYouVersionProvider({ yvpPublicAppKey: "test" }) }).getUsage())).toEqual(usage);
  expect(requests.map(r => r.url.pathname)).toEqual(["/v1/bibles/3034", "/v1/bibles/3034"]);
});

it("identifies external YouVersion HTML requests even with a custom API host", async () => {
  const transport = vi.fn(async (_input: RequestInfo | URL) => Response.json({ ...bsb, publisher_url: "https://publisher.example" }));
  vi.stubGlobal("fetch", transport);
  const provider = createYouVersionProvider({ yvpPublicAppKey: "test", yvpApiHost: "mirror.example" });
  const usage = await createAsyncClient({ provider }).getUsage();
  expect(usage.privacy).toMatch(/cdn.youversion.com.*public app key.*font stylesheet/);
  expect(usage.sources).toEqual([{ label: "Publisher", url: "https://publisher.example" }]);
  expect(transport.mock.calls.map(([url]) => String(url))).toEqual(["https://mirror.example/v1/bibles/3034"]);
});

it("never borrows guidance from a built-in with the same provider ID", async () => {
  const provider = { ...createAOLabProvider().effects, getUsage: undefined, getPassageData: vi.fn() };
  await expect(createAsyncClient({ provider }).getUsage()).rejects.toMatchObject({ code: "unsupported" });
  expect(provider.getPassageData).not.toHaveBeenCalled();
});

it("never downloads data or switches sources for providers without native search", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  for (const provider of [undefined, createAOLabProvider(), createHelloAOProvider(), createBibleApiProvider(), createFetchBibleProvider({ usage: { commercial: false, derivatives: "same-license" } })]) {
    const client = createAsyncClient<string>({ provider });
    const native = createScriptureClient<string>({ provider });
    expect(client.capabilities.search).toBe(false);
    expect(native.capabilities.search).toBe(false);
    await expect(client.search({ query: "hope" })).rejects.toMatchObject({ code: "unsupported" });
    await expect(Effect.runPromise(native.search({ query: "John 3:16" }))).rejects.toMatchObject({ code: "unsupported" });
  }
  expect(fetch).not.toHaveBeenCalled();
});

it("continues a lazy YouVersion search across a Layer and the Promise boundary without losing intent or page size", async () => {
  const requests = stubYouVersion((_, url) => url.searchParams.has("page_token") ? { verses: [] } : {
    verses: [{ reference: "ROM.5.8" }], user_intent: "text", did_you_mean: ["love"], search_instead_for: "", next_page_token: " a+b&c ",
  });
  const provider = createYouVersionProvider({ yvpPublicAppKey: "test" });
  const native = createScriptureClient({ provider });
  const program = scripture.search({ query: " lov ", pageSize: 9, versionId: "111", youversion: { intent: "text" } }).pipe(Effect.provide(native.layer));
  expect(requests).toHaveLength(0);
  const page = await Effect.runPromise(program);
  expect(page.items).toEqual([{ sourceId: "ROM.5.8", passageId: "ROM.5.8" }]);
  expect(page).not.toHaveProperty("passages");
  expect(page.feedback).toEqual({ didYouMean: ["love"], resolvedIntent: "text" });
  expect(await createAsyncClient({ provider }).search({ cursor: page.nextCursor! })).toMatchObject({ kind: "passages", items: [], nextCursor: null });
  expect(requests).toHaveLength(2);
  expect(requests[1].url.pathname).toBe("/v1/search-verses");
  expect(Object.fromEntries(requests[1].url.searchParams)).toEqual({ query: "lov", bible_id: "111", user_intent: "text", page_size: "9", page_token: " a+b&c " });
  expect(requests[1].headers.get("X-YVP-Sdk")).toMatch(/^BibleSDK=/);
});

it("keeps unified previews separate from paged media and language-only topics", async () => {
  const images = [{ id: "i", passage_id: "ROM.5.8" }];
  const topics = [{ text: "Peace", subtopics: ["calm"] }];
  const requests = stubYouVersion(path => {
    if (path === "/search-unified") return { verses: [], images, videos: [{ id: "v", title: "Extra" }], topics };
    if (path === "/search-images") return { images, next_page_token: "more" };
    if (path === "/search-topics") return { topics };
    if (path === "/search-videos") return { videos: [{ id: "v", title: "Hope", passage_ids: null }, { id: "w", title: "Peace", passage_ids: ["ROM.5.8"] }] };
  });
  const client = createAsyncClient({ provider: createYouVersionProvider({ yvpPublicAppKey: "test" }) });
  const query = "peace";
  expect(client.capabilities.search).toEqual({
    passages: { scope: "version", maxPageSize: 99 }, images: { scope: "version", maxPageSize: 99 },
    videos: { scope: "language", maxPageSize: 99 }, topics: { scope: "language" }, all: { scope: "version-and-language" },
  });
  expect(await client.search({ query, kind: "all", language: "en" })).toEqual({
    provider: "youversion", versionId: "3034", query, kind: "all", passages: [],
    images: [{ id: "i", passageId: "ROM.5.8" }], videos: [{ id: "v" }], topics, nextCursor: null,
  });
  const imagePage = await client.search({ query, kind: "images" });
  expect(imagePage.items).toEqual([{ id: "i", passageId: "ROM.5.8" }]);
  expect(imagePage.nextCursor).toBeTruthy();
  expect(await client.search({ query, kind: "topics", language: "es" })).toEqual({
    provider: "youversion", query, kind: "topics", items: topics, nextCursor: null,
  });
  expect((await client.search({ query, kind: "videos", language: "fr" })).items).toEqual([
    { id: "v", title: "Hope" }, { id: "w", title: "Peace", passageIds: ["ROM.5.8"] },
  ]);
  expect(requests.map(({ url }) => Object.fromEntries(url.searchParams))).toEqual([
    { query, bible_id: "3034", "language_ranges[]": "en" }, { query, bible_id: "3034", page_size: "25" },
    { query, "language_ranges[]": "es" }, { query, page_size: "25" },
  ]);
  expect(requests[3].headers.get("Accept-Language")).toBe("fr");
});

it("rejects malformed search options, repeated tokens and missing groups", async () => {
  const requests = stubYouVersion(() => ({ verses: [], next_page_token: "same" }));
  const client = createAsyncClient<string>({ provider: createYouVersionProvider({ yvpPublicAppKey: "test" }) });
  for (const options of [{ query: " " }, { query: "é".repeat(101) }, { query: "love", pageSize: 100 }, { cursor: "bad" },
    { query: "love", kind: "topics" as const, language: "en", pageSize: 5 }]) {
    // @ts-expect-error JavaScript can supply a page size for unpaged topics.
    await expect(client.search(options)).rejects.toMatchObject({ code: "invalid_reference" });
  }
  await expect(client.search({ query: "hope", apiBible: { range: "ROM" } })).rejects.toMatchObject({ code: "unsupported" });
  expect(requests).toHaveLength(0);
  const page = await client.search({ query: "hope" });
  // @ts-expect-error A continuation cannot change its query.
  await expect(client.search({ cursor: page.nextCursor!, query: "other" })).rejects.toMatchObject({ code: "invalid_reference" });
  await expect(client.search({ cursor: page.nextCursor! })).rejects.toMatchObject({ code: "invalid_response" });
  await expect(client.search({ query: "hope", kind: "images" })).rejects.toMatchObject({ code: "invalid_response" });
});

it("resolves AO Lab's holiday range through the selected version with full passage guidance", async () => {
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
    if (String(input).endsWith("/verses.json")) return Response.json({
      verses: [
        { book: "JHN", chapter: 3, verse: 1, categories: ["faith"] },
        { book: "JHN", chapter: 3, verse: 16, endVerse: 17, categories: ["christmas"] },
      ],
      holidays: [{ id: "christmas", month: 12, day: 25 }],
    });
    return Response.json({
      translation: { id: "custom-version", name: "Chosen Bible", language: "eng", licenseUrl: "https://example.com/license", licenseNotice: "Owner notice" },
      book: { name: "John" },
      chapter: { content: [{ type: "verse", number: 16, content: ["First selected."] }, { type: "verse", number: 17, content: ["Second selected."] }] },
    });
  }));
  const client = createAsyncClient();
  expect(client.capabilities.verseOfTheDay).toBe(true);
  const daily = await client.getVerseOfTheDay({ date: "2026-12-25", versionId: "custom-version" });
  expect(daily).toMatchObject({
    date: "2026-12-25",
    calendarSource: { provider: "helloao", sourceUrl: "https://bible.helloao.org/api/d/verse-of-the-day/verses.json" },
    passage: { provider: "helloao", passageId: "JHN.3.16-17", text: "First selected. Second selected.", version: { id: "custom-version" }, attribution: { text: "Owner notice · Source: Free Use Bible API" } },
  });
  expect(daily.passage.instructions).toContainEqual(expect.objectContaining({ code: "display-attribution" }));
  expect(daily.passage.licenses).toEqual([{ url: "https://example.com/license" }]);

  const provider = { ...createAOLabProvider().effects, getVerseOfTheDay: undefined };
  const custom = createAsyncClient({ provider });
  await expect(custom.getVerseOfTheDay()).rejects.toMatchObject({ code: "unsupported" });
  for (const calendarSource of ["ao-lab", "helloao"] as const) {
    expect(await custom.getVerseOfTheDay({ date: daily.date, versionId: "custom-version", calendarSource })).toEqual(daily);
  }
});

it.effect("requires explicit shared-calendar selection and never substitutes the text provider", () => Effect.gen(function*() {
  fetchResources();
  const client = createScriptureClient({ provider: createFetchBibleProvider({ usage: { commercial: true } }) });
  expect(client.capabilities.verseOfTheDay).toBe(false);
  expect(yield* Effect.flip(client.getVerseOfTheDay({ date: "2026-01-01" }))).toMatchObject({ code: "unsupported" });
  let calendar: unknown = { verses: [{ book: "3JN", chapter: 1, verse: 2, categories: ["faith"] }] };
  stubAOLab(() => calendar);
  const daily = yield* client.getVerseOfTheDay({ date: "2026-01-01", calendarSource: "ao-lab" });
  expect(yield* client.getVerseOfTheDay({ date: "2026-01-01", calendarSource: "helloao" })).toEqual(daily);
  expect(daily.calendarSource.provider).toBe("helloao");
  expect(daily.passage).toMatchObject({ provider: "fetch-bible", text: "Selected words.", version: { id: "eng_bsb" }, attribution: { text: "[Public domain - Required owner credit] · Source: fetch.bible" } });
  calendar = { verses: [{ book: "GEN", chapter: 1, verse: 1, categories: ["faith"] }] };
  expect(yield* Effect.flip(client.getVerseOfTheDay({ date: "2026-01-01", calendarSource: "helloao" }))).toMatchObject({ code: "unavailable" });
  calendar = new Response(null, { status: 403 });
  expect(yield* Effect.flip(client.getVerseOfTheDay({ calendarSource: "helloao" }))).toMatchObject({ code: "authentication" });
}));

it.effect("uses YouVersion's current-year day number across leap day without DST drift", () => Effect.gen(function*() {
  yield* TestClock.setTime(Date.parse("2028-07-10T12:00:00Z"));
  const client = createScriptureClient({ provider: createYouVersionProvider({ yvpPublicAppKey: "test" }) });
  expect(client.capabilities.verseOfTheDay).toBe(true);
  let fixedDay: number | undefined;
  stubYouVersion((path) => {
    const daily = /^\/verse-of-the-days\/(\d+)$/.exec(path);
    if (daily) return { day: fixedDay ?? Number(daily[1]), passage_id: "JHN.3.16", image_id: null };
    if (path.endsWith("/verses")) return { data: [{ id: "16" }] };
    if (path.includes("/passages/")) return { id: "JHN.3.16", reference: "John 3:16", content: "Exact Scripture." };
    return bsb;
  });
  for (const [date, day] of [["2028-01-01", 1], ["2028-02-29", 60], ["2028-03-01", 61], ["2028-12-31", 366]] as const) {
    const daily = yield* client.getVerseOfTheDay({ date });
    expect(daily.calendarSource).toEqual({ provider: "youversion", sourceUrl: `https://api.youversion.com/v1/verse-of-the-days/${day}` });
    expect(daily.passage.text).toBe("Exact Scripture.");
    expect(daily.passage.instructions).toContainEqual(expect.objectContaining({ code: "youversion-terms" }));
  }
  expect(yield* Effect.flip(client.getVerseOfTheDay({ date: "2027-12-31" }))).toMatchObject({ code: "unsupported" });
  fixedDay = 2;
  expect(yield* Effect.flip(client.getVerseOfTheDay({ date: "2028-01-01" }))).toMatchObject({ code: "invalid_response" });
}));

it("rejects malformed YouVersion hosts through both error channels before fetching", async () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  const provider = createYouVersionProvider({ yvpPublicAppKey: "test", yvpApiHost: "bad host" });
  const failure = { _tag: "ScriptureError", retryable: false };
  expect(await Effect.runPromise(Effect.flip(provider.effects.listVersions()))).toMatchObject(failure);
  await expect(provider.listVersions!()).rejects.toMatchObject(failure);
  expect(fetch).not.toHaveBeenCalled();
});

it("interrupts both YouVersion display downloads without cancelling another caller", async () => {
  const signals: AbortSignal[] = [];
  stubYouVersion((_, __, signal) => {
    signals.push(signal!);
    return new Promise((_, reject) => signal!.addEventListener("abort", () => reject(signal!.reason)));
  });
  const provider = createYouVersionProvider({ yvpPublicAppKey: "test" });
  const load = provider.effects.getPassageDisplay("3034", "JHN.3.16");
  const first = Effect.runFork(load);
  await vi.waitFor(() => expect(signals).toHaveLength(2));
  const second = Effect.runFork(load);
  await vi.waitFor(() => expect(signals).toHaveLength(4));
  await Effect.runPromise(Fiber.interrupt(first));
  const aborted = signals.map((s) => s.aborted);
  await Effect.runPromise(Fiber.interrupt(second));
  expect(aborted).toEqual([true, true, false, false]);
});

it("reads YouVersion's empty 204 collections and doesn't retry rate limits or browser-blocked 429s", async () => {
  const listBooks = () => createAsyncClient({ provider: createYouVersionProvider({ yvpPublicAppKey: "test" }) }).listBooks({ versionId: "3034" });
  let answer: () => unknown = () => undefined;
  const requests = stubYouVersion(() => answer());
  // 204 No Content, with and without a JSON content type.
  for (const empty of [() => new Response(null, { status: 204 }), () => new Response(null, { status: 204, headers: { "content-type": "application/json" } })]) {
    answer = empty;
    expect(await listBooks()).toEqual([]);
  }
  // A browser sees a 429 without CORS headers as a rejected fetch.
  for (const [respond, code, attempts] of [
    [() => new Response(""), "invalid_response", 1],
    [() => { throw new TypeError("Failed to fetch"); }, "network", 1],
    [() => new Response(null, { status: 429, headers: { "retry-after": "7" } }), "rate_limit", 1],
    [() => new Response(null, { status: 503 }), "network", 3],
  ] as const) {
    answer = respond;
    requests.length = 0;
    await expect(listBooks()).rejects.toMatchObject({ code });
    expect(requests).toHaveLength(attempts);
  }
});

it("recovers a listed YouVersion verse only when matching HTML confirms a footnote and no Scripture", async () => {
  const passageId = "MAT.17.21";
  const marker = '<span class="yv-v" v="21"></span><span class="yv-vlbl">21</span>';
  const note = '<span class="yv-n f"><span class="ft">Publisher note</span></span>';
  let content = marker + note, id = passageId, status = 404;
  const requests = stubYouVersion((path, url) => {
    if (path.endsWith("/verses")) return { data: [{ id: "21" }, { id: "22" }] };
    if (!path.includes("/passages/")) return bsb;
    return url.searchParams.get("format") === "text" ? new Response(null, { status }) : { id, reference: "Matthew 17:21", content };
  });
  const client = createAsyncClient({ provider: createYouVersionProvider({ yvpPublicAppKey: "test" }) });
  expect(await client.getPassage({ passageId, includeNotes: true })).toMatchObject({
    text: "", notes: [{ passageId, offset: 0, text: "Publisher note" }],
  });
  expect((await client.getPassage({ passageId })).text).toBe("");
  expect(requests.filter(r => r.url.searchParams.get("format") === "html")).toHaveLength(2);
  for (content of [marker, marker + "Words" + note, marker.replace('v="21"', 'v="22"') + note, marker + note.replace("yv-n f", "yv-n x")]) {
    await expect(client.getPassage({ passageId })).rejects.toMatchObject({ code: "unavailable" });
  }
  content = marker + '<span class="yv-v" v="22-23"></span>' + note;
  for (const includeNotes of [false, true]) {
    await expect.soft(client.getPassage({ passageId, includeNotes })).rejects.toMatchObject({ code: "unavailable" });
  }
  content = marker + note;
  id = "MAT.17.22";
  await expect(client.getPassage({ passageId })).rejects.toMatchObject({ code: "unavailable" });
  await expect(client.getPassage({ passageId, includeNotes: true })).rejects.toMatchObject({ code: "unavailable" });
  id = passageId;
  status = 403;
  await expect(client.getPassage({ passageId })).rejects.toMatchObject({ code: "authentication" });
});

it.effect("places YouVersion footnotes in plain text, skipping verse labels, references, and cross references", () => Effect.gen(function*() {
  const client = createScriptureClient({ provider: createYouVersionProvider({ yvpPublicAppKey: "test" }) });
  expect(client.capabilities.notes).toBe(true);
  let plain = "that everyone may have life. For God gave His one and only Son.";
  let html = '<div class="p"><span class="yv-v" v="15"></span><span class="yv-vlbl">15</span>that everyone may have life.<span class="yv-n x"><span class="xt">Num 21:9</span></span><span class="yv-n f"><span class="fr">3:15 </span><span class="ft">Or </span><span class="fqa">in Him</span><span class="ft">.</span></span> <span class="yv-v" v="16"></span><span class="yv-vlbl">16</span> <span class="wj">For God gave <span class="add">His</span> one and only</span> <span class="yv-n f"><span class="fr">3:16 </span><span class="ft">Or </span><span class="fqa">unique</span><span class="ft"> ; &amp; more</span></span><span class="wj">Son.</span></div>';
  const requests = stubYouVersion((path, url) => {
    if (path.endsWith("/verses")) return { data: [{ id: "15" }, { id: "16" }] };
    if (path.includes("/passages/")) return { id: decodeURIComponent(path.split("/").pop()!), reference: "John 3:15-16", content: url.searchParams.get("format") === "text" ? plain : html };
    return bsb;
  });
  const passage = yield* client.getPassage({ versionId: "3034", passageId: "JHN.3.15-16", includeNotes: true });
  expect(passage.text).toBe(plain);
  expect(passage.notes).toEqual([
    { passageId: "JHN.3.15", offset: "that everyone may have life.".length, text: "Or in Him." },
    { passageId: "JHN.3.16", offset: plain.indexOf(" Son."), text: "Or unique; & more" },
  ]);
  // Notes come from YouVersion's untransformed HTML.
  expect(requests.filter(({ url }) => url.searchParams.get("format") === "html").map(({ url }) => url.search)).toEqual(["?format=html&include_headings=false&include_notes=true"]);
  // Entities and single quotes decode like HTML. Different Scripture of the same length places nothing.
  const cases: [string, string, number[]][] = [
    ["God’s Son.", "<span class='yv-v' v='16'></span>God&rsquo;s<span class='yv-n f'><span class='ft'>Note</span></span> Son.", [5]],
    ["Word—next.", '<span class="yv-v" v="16"></span>Word&mdash;<span class="yv-n f"><span class="ft">Note</span></span>next.', [5]],
    ["Alpha beta.", '<span class="yv-v" v="16"></span>His<span class="yv-n f"><span class="ft">Note</span></span> one Son.', []],
  ];
  for (const [text, markup, offsets] of cases) {
    plain = text; html = markup;
    expect((yield* client.getPassage({ versionId: "3034", passageId: "JHN.3.16", includeNotes: true })).notes!.map((note) => note.offset)).toEqual(offsets);
  }
  // Without includeNotes, YouVersion's HTML is not requested.
  requests.length = 0;
  expect(yield* client.getPassage({ versionId: "3034", passageId: "JHN.3.15-16" })).not.toHaveProperty("notes");
  expect(requests.filter(({ url }) => url.pathname.includes("/passages/")).map(({ url }) => url.searchParams.get("format"))).toEqual(["text"]);
}));

it.effect("validates dates and calendar references, and evaluates today when the Effect runs", () => Effect.gen(function*() {
  // Only New Year's Day has a verse, and it is an invalid range, so each date gives a different error.
  let calendar: unknown = { verses: [{ book: "JHN", chapter: 3, verse: 17, endVerse: 16, categories: ["new-year"] }], holidays: [{ id: "new-year", month: 1, day: 1 }] };
  const requests = stubAOLab(() => calendar);
  const client = createScriptureClient();
  for (const date of ["2027-02-29", "2028-02-30", "2026-04-31", "2026-13-01", "2026-1-01", "2026-01-01T00:00:00Z", ""]) {
    expect(yield* Effect.flip(client.getVerseOfTheDay({ date }))).toMatchObject({ code: "invalid_reference" });
  }
  expect(requests).toEqual([]);
  const today = client.getVerseOfTheDay();
  yield* TestClock.setTime(new Date(2028, 11, 31, 23, 59).getTime());
  expect(yield* Effect.flip(today)).toMatchObject({ code: "unavailable" });
  yield* TestClock.adjust("2 minutes");
  expect(yield* Effect.flip(today)).toMatchObject({ code: "invalid_response" });
  calendar = { verses: [{ book: "jhn", chapter: 3, verse: 16, categories: [] }] };
  expect(yield* Effect.flip(client.getVerseOfTheDay())).toMatchObject({ code: "invalid_response" });
}));

it.effect("returns clean default-provider text and actionable RTL guidance without a DOM", () => Effect.gen(function*() {
  expect(typeof document).toBe("undefined");
  stubAOLab(() => ({
    translation: { id: "BSB", name: "Test Bible", shortName: "TB", language: "heb", textDirection: "rtl", licenseNotice: "Copyright notice", licenseUrl: "https://example.com/license" },
    book: { name: "John" },
    chapter: { number: 3, content: [
      { type: "hebrew_subtitle", content: ["Scriptural title"] },
      { type: "verse", number: 1, content: ["Outside before"] },
      { type: "heading", content: ["Editorial heading"] },
      { type: "verse", number: 2, content: ["Word", { heading: "Editorial" }, { noteId: 1 }, "next", { lineBreak: true }, { heading: "Section" }, { text: "Poetry", poem: 1 }, "Selah", { text: "Second line", poem: 2 }, { noteId: 3 }, "After poem. Jesus said,", { text: "“Follow me.”", wordsOfJesus: true }] },
      { type: "line_break" },
      { type: "verse", number: 3, content: ["Last selected", { noteId: 2 }, "."] },
      { type: "verse", number: 4, content: ["Outside after"] },
    ], footnotes: [{ noteId: 1, text: "First note" }, { noteId: 2, text: " Second note " }] },
  }));
  const client = createScriptureClient();
  const passage = yield* client.getPassage({ passageId: "JHN.3.2-3" });
  const text = "Word next\nPoetry\nSelah\nSecond line\nAfter poem. Jesus said, “Follow me.”\n\nLast selected.";
  expect(passage.text).toBe(text);
  // Notes are opt-in. With them, text is unchanged and each note sits after its word.
  expect(passage).not.toHaveProperty("notes");
  expect(client.capabilities.notes).toBe(true);
  const noted = yield* client.getPassage({ passageId: "JHN.3.2-3", includeNotes: true });
  expect(noted.text).toBe(text);
  // noteId 3 has no footnote text, so it is left out rather than invented.
  expect(noted.notes).toEqual([
    { passageId: "JHN.3.2", offset: "Word".length, text: "First note" },
    { passageId: "JHN.3.3", offset: text.indexOf("Last selected") + "Last selected".length, text: "Second note" },
  ]);
  expect(passage).toMatchObject({ provider: "helloao", reference: "John 3:2-3", version: { id: "BSB", sourceLanguage: "heb" }, numbering: "unknown" });
  expect(passage.attribution.text).toBe("Copyright notice · Source: Free Use Bible API");
  expect(passage.licenses).toEqual([{ url: "https://example.com/license" }]);
  expect(passage.display).toMatchObject({ format: "text", direction: "rtl", whitespace: "pre-wrap", attributionPlacement: "after-passage" });
  expect(passage.instructions).toContainEqual(expect.objectContaining({ code: "display-attribution", level: "required", appliesTo: "all" }));
  expect((yield* client.getPassage({ passageId: "JHN.3.1" })).text).toBe("Scriptural title\n\nOutside before");
  expect(yield* Effect.flip(client.getPassage({ passageId: "JHN.3.4-5" }))).toMatchObject({ code: "unavailable" });
}));

it("resolves only confirmed AO Lab TfTP ranges and respects a split endpoint", async () => {
  const versionId = "por_tft";
  stubAOLab(() => ({
    translation: { ...reviewed, id: versionId, language: "por" }, book: { name: "João" },
    chapter: { number: 4, content: [1, 2, 6, 9].map(number => ({ type: "verse", number, content: [`Word${number}`] })) },
  }));
  const provider = createAOLabProvider();
  const client = createAsyncClient({ provider });
  expect(await client.getPassage({ versionId, passageId: "JHN.4.2-7" })).toMatchObject({
    requestedPassageId: "JHN.4.2-7", passageId: "JHN.4.2-8", text: "Word2 Word6", reference: "João 4:2-8",
  });
  const display = await provider.getPassage(versionId, "JHN.4.7");
  expect(display.html).toContain('data-scripture-passage-id="JHN.4.6-8"');
  expect(display.html).toContain('>6-8</sup> Word6');
  await expect(client.getPassage({ versionId, passageId: "JHN.4.5" })).rejects.toMatchObject({ code: "unavailable" });
});

it("keeps AO Lab's note-only verse without adding Scripture or a text target", async () => {
  stubAOLab(() => ({
    translation: { id: "BSB", name: "Test", language: "eng", licenseUrl: "https://example.com" },
    book: { name: "Matthew" },
    chapter: { number: 17, content: [
      { type: "verse", number: 20, content: ["Before."] },
      { type: "verse", number: 21, content: [{ noteId: 103 }] },
      { type: "verse", number: 22, content: ["After."] },
    ], footnotes: [{ noteId: 103, text: "Publisher <note>" }] },
  }));
  const provider = createAOLabProvider();
  const client = createAsyncClient({ provider });
  const passageId = "MAT.17.21";
  expect(await client.getPassage({ passageId, includeNotes: true })).toMatchObject({
    text: "", notes: [{ passageId, offset: 0, text: "Publisher <note>" }],
  });
  expect(await client.getPassage({ passageId: "MAT.17.20-22", includeNotes: true })).toMatchObject({
    text: "Before. After.", notes: [{ passageId, offset: 7, text: "Publisher <note>" }],
  });
  const { html } = await provider.getPassage("BSB", passageId);
  expect(html).toContain('class="scripture-verse-number">21</sup>');
  expect(html).toContain("Publisher &lt;note&gt;");
  expect(html).not.toContain("data-scripture-passage-id");
});

it.effect("keeps poetry on one line across footnotes, and spaces words only in scripts that use spaces", () => Effect.gen(function*() {
  stubAOLab(() => ({
    translation: { id: "BSB", name: "Berean Standard Bible", language: "eng", licenseUrl: "https://berean.bible/" },
    book: { name: "Psalms" },
    chapter: { number: 119, content: [{ type: "verse", number: 1, content: [
      { text: "Blessed", poem: 1 }, { noteId: 258 },
      { text: "are those whose way is blameless,", poem: 1 },
      { text: "who walk in the Law of the LORD.", poem: 2 },
      { text: "A separate line at the same indent.", poem: 2 },
    ] }, { type: "verse", number: 2, content: [
      "耶稣回答说：", { text: "“我告诉你：人若不重生", wordsOfJesus: true }, { noteId: 1 }, { text: "，就不能见神的国。”", wordsOfJesus: true },
    ] }] },
  }));
  const passage = yield* createScriptureClient().getPassage({ passageId: "PSA.119.1" });
  expect(passage.text).toBe("Blessed are those whose way is blameless,\nwho walk in the Law of the LORD.\nA separate line at the same indent.");
  expect((yield* createScriptureClient().getPassage({ passageId: "PSA.119.2" })).text).toBe("耶稣回答说：“我告诉你：人若不重生，就不能见神的国。”");
}));

it.effect("sets a descriptive Psalm superscription apart once in plain text", () => Effect.gen(function*() {
  stubAOLab(() => ({
    translation: { id: "BSB", name: "Berean Standard Bible", language: "eng", licenseUrl: "https://berean.bible/" },
    book: { name: "Psalms" },
    chapter: { number: 3, content: [
      { type: "heading", content: ["Deliver Me, O LORD!"] },
      { type: "verse", number: 1, content: [{ text: "A Psalm of David,", descriptive: true }, { noteId: 1 }, { text: "when he fled.", descriptive: true }, { lineBreak: true }, { text: "O LORD, how my foes have increased!", poem: 1 }] },
      { type: "verse", number: 2, content: ["Many say of me"] },
    ], footnotes: [{ noteId: 1, text: "Title note" }] },
  }));
  const client = createScriptureClient();
  const passage = yield* client.getPassage({ passageId: "PSA.3.1-2", includeNotes: true });
  expect(passage.text).toBe("A Psalm of David, when he fled.\n\nO LORD, how my foes have increased!\nMany say of me");
  expect(passage.notes).toEqual([{ passageId: "PSA.3.1", offset: "A Psalm of David,".length, text: "Title note" }]);
  expect((yield* client.getPassage({ passageId: "PSA.3.2" })).text).toBe("Many say of me");
}));

it.effect("discovers AO Lab and YouVersion books and chapters through the same public API", () => Effect.gen(function*() {
  stubAOLab(() => ({ books: [
    { id: "JHN", name: "John", firstChapterNumber: 2, lastChapterNumber: 3 },
  ] }));
  const helloao = createScriptureClient();
  expect(yield* helloao.listBooks()).toEqual([{ id: "JHN", title: "John" }]);
  expect(yield* helloao.listChapters({ bookId: "JHN" })).toEqual([{ number: 2, passageId: "JHN.2" }, { number: 3, passageId: "JHN.3" }]);
  expect(yield* Effect.flip(helloao.listChapters({ bookId: "GEN" }))).toMatchObject({ code: "unavailable" });
  stubYouVersion((path) => path.endsWith("/chapters") ? { data: [{ id: "2", passage_id: "JHN.2" }] }
    : path === "/bibles/3034/books/JHN" ? { id: "JHN", intro: { id: "INTRO", passage_id: "JHN.INTRO", title: "Intro" } }
    : { data: [{ id: "JHN", title: "John" }] });
  const yv = createScriptureClient({ provider: createYouVersionProvider({ yvpPublicAppKey: "test" }) });
  expect(yv.capabilities.introductions).toBe(true);
  expect(yield* yv.listBooks()).toEqual([{ id: "JHN", title: "John" }]);
  expect(yield* yv.listChapters({ bookId: "JHN" })).toEqual([
    { passageId: "JHN.INTRO", kind: "intro" }, { number: 2, passageId: "JHN.2" },
  ]);
  expect(helloao.capabilities.introductions).toBe(false);
}));

it.effect("accepts introduction IDs in validation and rejects them before providers without support", () => Effect.gen(function*() {
  yield* validatePassageId("GEN.INTRO");
  expect(yield* Effect.flip(validatePassageId("GEN.INTRO.1"))).toMatchObject({ code: "invalid_reference" });
  const paths = stubAOLab(() => ({ books: [] }));
  const client = createScriptureClient();
  expect(client.capabilities.introductions).toBe(false);
  expect(yield* Effect.flip(client.getPassage({ passageId: "GEN.INTRO" }))).toMatchObject({ code: "unsupported" });
  expect(yield* Effect.flip(Effect.tryPromise({
    try: () => aoLabProvider.getPassage("BSB", "GEN.INTRO"), catch: (error) => error instanceof ScriptureError ? error : new ScriptureError({ code: "invalid_response", message: "Unexpected failure." }),
  }))).toMatchObject({ code: "unsupported" });
  expect(paths).toEqual([]);
}));

it("classifies source HTTP failures without exposing upstream diagnostics in the message", async () => {
  for (const [status, code] of [[401, "authentication"], [404, "unavailable"], [429, "rate_limit"], [503, "network"]] as const) {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Upstream diagnostics", { status })));
    const error = await Effect.runPromise(Effect.flip(createScriptureClient().listBooks()));
    expect(error).toMatchObject({ code, message: `Bible provider request failed (${code}).`, cause: expect.any(Error) });
  }
});

// Real upstream resource formats, deliberately tiny and asymmetric. The client library,
// collection filtering, passage extraction, and adapter all run, not mocked book getters.
function fetchCollection() {
  const restrictions = { forbid_limitless: false, forbid_commercial: false, forbid_derivatives: false, forbid_attributionless: false, forbid_other: false };
  const resource = (licenses: string[]) => ({
    name: { local: "Test Bible", local_abbrev: "TB", english: "Test Bible", english_abbrev: "TB" },
    year: 2020, books_ot: ["psa"], books_nt: ["3jn"], direction: "rtl", tags: [],
    copyright: { attribution: "Required owner credit", attribution_url: "https://example.com/owner", licenses: licenses.map((license) => ({ license, url: `https://example.com/${license}` })) },
  });
  const manifest = {
    bibles: { eng_bsb: resource(["nc", "public"]), eng_nc: resource(["nc"]) }, glosses: {}, notes: {},
    languages: { eng: { local: "English", english: "English", pop: 1, direction: "ltr" } },
    language2to3: { en: "eng" }, languages_most_spoken: ["eng"], books_ordered: ["psa", "3jn"], book_names_english: { psa: "Psalms", "3jn": "3 John" },
    licenses: { public: { name: "Public domain", restrictions }, nc: { name: "Noncommercial", restrictions: { ...restrictions, forbid_commercial: true } } },
  };
  const name = { normal: "Third John", long: "Third John", abbrev: "3Jn" };
  const txt = { book: "3jn", name, contents: [[], [[], ["Before. "], [{ type: "heading", level: 1, contents: "Editorial title" }, "Selected ", { type: "note", contents: "Footnote" }, "words.\n\n"], [], ["After."]]] };
  const html = { book: "3jn", name, contents: [[], [["", "", ""], ["", "<p>Before.</p>", ""], ["", '<h4 class="fb-s1">Editorial title</h4><p onclick="bad()"><sup data-v="1:2">2</sup><a href="javascript:bad()">Selected</a> <span class="fb-note"><span>Footnote</span></span>words.<script>bad()</script>', "</p>"], ["", "", ""], ["", "<p>After.</p>", ""]]] };
  return { manifest, name, txt, html };
}

function fetchResources() {
  const { manifest, name, txt, html } = fetchCollection();
  const counts = new Map<string, number>();
  let failBook = false;
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    counts.set(url, (counts.get(url) ?? 0) + 1);
    if (url.endsWith("manifest.json")) return Response.json(manifest);
    if (url.endsWith("extra.json")) return Response.json({ book_names: { "3jn": name, psa: { normal: "Psalms", long: "Psalms", abbrev: "Ps" } }, chapter_headings: {}, sections: {}, wj_markup: false });
    if (url.endsWith("/txt/jer.json")) return Response.json({ book: "jer", name, contents: Array.from({ length: 53 }, (_, chapter) => chapter >= 24 ? [[], ...Array.from({ length: 34 }, () => ["Verse."])] : []) });
    if (url.endsWith("/html/jer.json")) return Response.json({ book: "jer", name, contents: Array.from({ length: 53 }, (_, chapter) => chapter >= 24 ? [[], ...Array.from({ length: 34 }, () => ["", "Verse.", ""])] : []) });
    if (url.endsWith("/txt/psa.json")) return Response.json({ book: "psa", name, contents: [[], [[], [{ type: "heading", level: 1, contents: "Editorial" }, { type: "heading", level: 3, contents: "A Psalm of David & Asaph." }, "First verse. "], ["Second verse."]]] });
    if (url.endsWith("/html/psa.json")) return Response.json({ book: "psa", name, contents: [[], [["", "", ""], ["", '<h3 class="fb-s1">Editorial</h3><p class="fb-d">A Psalm of <em>David &amp; Asaph</em>.<span class="fb-note">Note</span></p><p><sup>1</sup>First verse.</p>', ""], ["", "<p>Second verse.</p>", ""]]] });
    if (url.endsWith(`/txt/${txt.book}.json`)) {
      if (failBook) { failBook = false; return new Response("Unavailable", { status: 503 }); }
      return Response.json(txt);
    }
    if (url.endsWith(`/html/${html.book}.json`)) return Response.json(html);
    throw new Error(`Unexpected URL: ${url}`);
  }));
  return { counts, txt, html, manifest, failNextBook: () => { failBook = true; } };
}

it.each(["txt", "html", "both"])("rejects misrouted fetch.bible %s files without caching them", async (wrong) => {
  const { manifest, txt, html, name } = fetchCollection();
  const provider = createFetchBibleProvider({ usage: { commercial: true } });
  let corrected = false;
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = String(input);
    if (url.endsWith("manifest.json")) return Response.json(manifest);
    if (url.endsWith("extra.json")) return Response.json({ book_names: { "3jn": name } });
    const format = url.includes("/txt/") ? "txt" : "html";
    const file = format === "txt" ? txt : html;
    return Response.json(!corrected && (wrong === format || wrong === "both") ? { ...file, book: "jhn" } : file);
  });
  const read = () => provider.getPassage("eng_bsb", "3JN.1.2");
  await expect(read()).rejects.toMatchObject({ code: "invalid_response" });
  corrected = true;
  expect((await read()).html).toContain("Selected");
});

it("labels verified fetch.bible TfTP slots without consuming a populated neighbor or changing mirror numbering", async () => {
  const { manifest, txt, html } = fetchResources();
  const versionId = "por_tft", passageId = "JHN.4.7";
  Object.assign(manifest.bibles, { por_tft: { ...manifest.bibles.eng_bsb, books_nt: ["jhn"] } });
  Object.assign(manifest.languages, { por: manifest.languages.eng });
  manifest.books_ordered.push("jhn");
  txt.book = html.book = "jhn";
  txt.contents = [[], [], [], [], [[], [], [], [], [], [], ["Together"], [], []]];
  html.contents = [[], [], [], [], Array.from({ length: 9 }, (_, i) => ["", i === 6 ? '<sup data-v="4:6">6</sup>Together' : "", ""])];
  const provider = createFetchBibleProvider({ usage: { commercial: false } });
  expect(await createAsyncClient({ provider }).getPassage({ versionId, passageId })).toMatchObject({
    requestedPassageId: passageId, passageId: "JHN.4.6-8", text: "Together",
  });
  expect((await provider.getPassage(versionId, passageId)).html).toContain('<sup data-v="4:6">6-8</sup>Together');
  const read = (baseUrl?: string) => createAsyncClient({ provider: createFetchBibleProvider({ usage: { commercial: false }, baseUrl }) }).getPassage({ versionId, passageId });
  expect(await read("https://mirror.example")).toMatchObject({ passageId, text: "" });
  txt.contents[4][7] = ["Separate"];
  expect(await read()).toMatchObject({ passageId, text: "Separate" });
});

it("retains fetch.bible mirror restrictions and license links without hosted grants", async () => {
  const { counts } = fetchResources();
  const provider = createFetchBibleProvider({ baseUrl: "https://mirror.example", usage: { commercial: false } });
  const usage = await Effect.runPromise(createScriptureClient({ provider }).getUsage({ versionId: "eng_nc" }));
  expect(usage.commercial.status).toBe("prohibited");
  expect(usage.sources.map(s => s.url)).toEqual(["https://example.com/owner", "https://example.com/nc"]);
  expect((await createAsyncClient({ provider }).getUsage()).commercial.status).toBe("unknown");
  expect([...counts]).toEqual([["https://mirror.example/manifest.json", 1]]);
});

it("does not infer reporting or commercial permission from an incomplete fetch.bible license", async () => {
  const { manifest } = fetchResources();
  manifest.licenses.public.restrictions.forbid_other = true;
  const client = createAsyncClient({ provider: createFetchBibleProvider({ usage: { commercial: true } }) });
  expect(await client.getUsage()).toMatchObject({ commercial: { status: "unknown" }, reporting: { kind: "unknown" } });
});

it("checks only matching fetch.bible licenses without requesting book files", async () => {
  const { counts } = fetchResources();
  const client = createAsyncClient({ provider: createFetchBibleProvider({ usage: { commercial: false } }) });
  expect((await client.getUsage({ versionId: "eng_nc" })).commercial.status).toBe("prohibited");
  expect(await client.getUsage()).toMatchObject({ commercial: { status: "conditional" }, ai: { prompt: { status: "unknown" } } });
  const commercial = createScriptureClient({ provider: createFetchBibleProvider({ usage: { commercial: true } }) });
  await expect(Effect.runPromise(commercial.getUsage({ versionId: "eng_nc" }))).rejects.toMatchObject({ code: "unavailable" });
  expect([...counts]).toEqual([["https://v1.fetch.bible/manifest.json", 2]]);
});

it("keeps discovery, data, calendars and displays on their configured collections", async () => {
  const translation = { id: "BSB", name: "Local Bible", language: "eng", licenseNotice: "Local credit", licenseUrl: "https://example.org/license" };
  const { manifest, name, txt, html } = fetchCollection();
  const files: Record<string, unknown> = {
    "/ao/api/available_translations.json": { translations: [translation] },
    "/ao/api/BSB/books.json": { books: [{ id: "3JN", name: "Local John", firstChapterNumber: 1, lastChapterNumber: 1 }] },
    "/ao/api/BSB/3JN/1.json": { translation, book: { name: "Local John" }, chapter: { content: [{ type: "verse", number: 2, content: ["Local words."] }] } },
    "/ao/api/d/verse-of-the-day/verses.json": { verses: [{ book: "3JN", chapter: 1, verse: 2 }] },
    "/fb/manifest.json": manifest,
    "/fb/bibles/eng_bsb/extra.json": { book_names: { "3jn": name } },
    "/fb/bibles/eng_bsb/txt/3jn.json": txt,
    "/fb/bibles/eng_bsb/html/3jn.json": html,
  };
  const origin = "http://127.0.0.1:8080";
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (input: string, init: globalThis.RequestInit) => {
    requests.push(input);
    const url = new URL(input);
    if (url.origin !== origin || init.redirect !== "error") throw new Error("Blocked external request or redirect");
    const file = files[url.pathname];
    return file ? Response.json(file) : new Response(null, { status: 404 });
  });
  const ao = createAOLabProvider({ baseUrl: `${origin}/ao/api/` });
  const stylesheetUrl = `${origin}/assets/client.css?v=2.6.0`;
  const fb = createFetchBibleProvider({ baseUrl: `${origin}/fb`, stylesheetUrl, usage: { commercial: true } });
  const local = createAsyncClient({ provider: ao });
  const collection = createAsyncClient({ provider: fb });
  expect(await local.listVersions()).toMatchObject([{ id: "BSB", title: "Local Bible" }]);
  expect(await local.listBooks()).toEqual([{ id: "3JN", title: "Local John" }]);
  expect(await collection.listVersions()).toMatchObject([{ id: "eng_bsb" }]);
  expect(await collection.listBooks()).toContainEqual({ id: "3JN", title: "Third John" });
  for (const client of [local, collection]) {
    expect(await client.listChapters({ bookId: "3JN" })).toEqual([{ number: 1, passageId: "3JN.1" }]);
  }
  for (const calendarSource of ["provider", "ao-lab", "helloao"] as const) {
    expect(await local.getVerseOfTheDay({ calendarSource, date: "2026-01-01" })).toMatchObject({
      calendarSource: { sourceUrl: `${origin}/ao/api/d/verse-of-the-day/verses.json` },
      passage: { text: "Local words.", source: { url: `${origin}/ao/api/BSB/3JN/1.json` }, attribution: { text: "Local credit · Source: Free Use Bible API" } },
    });
  }
  expect((await ao.getPassage("BSB", "3JN.1.2")).html).toContain("Local words.");
  await expect(collection.getPassage({ versionId: "eng_nc", passageId: "3JN.1.2" })).rejects.toMatchObject({ code: "unavailable" });
  expect(await collection.getPassage({ passageId: "3JN.1.2" })).toMatchObject({
    text: "Selected words.", source: { url: `${origin}/fb/bibles/eng_bsb/txt/3jn.json` },
    display: { nativeHtml: { stylesheets: [{ kind: "bible", href: stylesheetUrl }] } },
    attribution: { text: "[Public domain - Required owner credit] · Source: fetch.bible" },
  });
  const display = await fb.getPassage("eng_bsb", "3JN.1.2");
  expect(display.html).toContain("Selected");
  expect(display.stylesheets).toEqual([{ kind: "bible", href: stylesheetUrl }]);
  display.stylesheets![0].href = "https://example.org/override.css";
  expect((await fb.getPassage("eng_bsb", "3JN.1.1")).stylesheets).toEqual([{ kind: "bible", href: stylesheetUrl }]);
  expect(new Set(requests)).toEqual(new Set(Object.keys(files).map(path => origin + path)));

  requests.length = 0;
  delete files["/ao/api/d/verse-of-the-day/verses.json"];
  await expect(local.getVerseOfTheDay({ calendarSource: "ao-lab" })).rejects.toMatchObject({ code: "unavailable" });
  await expect(local.getPassage({ passageId: "JHN.3.16" })).rejects.toMatchObject({ code: "unavailable" });
  await expect(collection.getPassage({ passageId: "PSA.1" })).rejects.toMatchObject({ code: "unavailable" });
  expect(requests).toEqual([`${origin}/ao/api/d/verse-of-the-day/verses.json`, `${origin}/ao/api/BSB/JHN/3.json`, `${origin}/fb/bibles/eng_bsb/txt/psa.json`]);
});

it("rejects fetch.bible book introductions without requesting files", async () => {
  const { counts } = fetchResources();
  const provider = createFetchBibleProvider({ usage: { commercial: true } });
  await expect(createAsyncClient({ provider }).getPassage({ passageId: "GEN.INTRO" })).rejects.toMatchObject({ code: "unsupported" });
  await expect(provider.getPassage("eng_bsb", "GEN.INTRO")).rejects.toMatchObject({ code: "unsupported" });
  expect(counts.size).toBe(0);
});

it("rejects invalid stylesheet URLs before requesting data", () => {
  for (const stylesheetUrl of ["", "/client.css", "javascript:alert(1)", "https://user@example.org/client.css"]) {
    expect(() => createFetchBibleProvider({ stylesheetUrl, usage: { commercial: false } })).toThrow(TypeError);
  }
});

it("rejects invalid collection roots before requesting data", () => {
  for (const baseUrl of ["", "/relative", "file:///data", "https://user@example.org", "https://example.org/?token=x", "https://example.org/#part"]) {
    expect(() => createAOLabProvider({ baseUrl })).toThrow(TypeError);
    expect(() => createFetchBibleProvider({ baseUrl, usage: { commercial: false } })).toThrow(TypeError);
  }
});

it.effect("discovers fetch.bible versions/books/chapters and returns source-scoped text, licenses, and display requirements", () => Effect.gen(function*() {
  fetchResources();
  const client = createScriptureClient({ provider: createFetchBibleProvider({ usage: { commercial: true } }) });
  expect((yield* client.listVersions()).map((version) => version.id)).toEqual(["eng_bsb"]);
  expect((yield* client.getPassage({ passageId: "3JN.1.2" })).reference).toBe("Third John 1:2");
  expect(yield* client.listBooks()).toEqual([{ id: "PSA", title: "Psalms" }, { id: "3JN", title: "Third John" }]);
  expect(yield* client.listChapters({ bookId: "3JN" })).toEqual([{ number: 1, passageId: "3JN.1" }]);
  const passage = yield* client.getPassage({ passageId: "3JN.1.2-3" });
  expect(passage.text).toBe("Selected words.");
  expect(passage).toMatchObject({ provider: "fetch-bible", numbering: "kjv", reference: "Third John 1:2-3", source: { url: "https://v1.fetch.bible/bibles/eng_bsb/txt/3jn.json", versionId: "eng_bsb" } });
  expect(passage.attribution.text).toBe("[Public domain - Required owner credit] · Source: fetch.bible");
  expect(passage.licenses).toEqual([expect.objectContaining({ name: "Public domain", url: "https://example.com/public", restrictions: expect.objectContaining({ forbid_commercial: false }) })]);
  expect(passage.display.direction).toBe("rtl");
  expect(passage.display.nativeHtml?.containerAttributes.class).toContain("fetch-bible");
  expect(passage.display.nativeHtml?.stylesheets[0].href).toContain("@gracious.tech/fetch-client@2.6.0");
  expect(passage.instructions).toContainEqual(expect.objectContaining({ code: "fetch-bible-native-html", level: "required", appliesTo: "html" }));
  expect((yield* client.getPassage({ passageId: "3JN.1" })).text).toBe("Before. Selected words.\n\nAfter.");
  expect((yield* client.getPassage({ passageId: "PSA.1" })).text).toBe("A Psalm of David & Asaph.\n\nFirst verse. Second verse.");
  expect((yield* client.getPassage({ passageId: "PSA.1.1" })).text).toBe("A Psalm of David & Asaph.\n\nFirst verse.");
  expect((yield* client.getPassage({ passageId: "PSA.1.2" })).text).toBe("Second verse.");
}));

it("offers async discovery, passages, cache clearing, and original typed errors without running Effects", async () => {
  fetchResources();
  const client = createAsyncClient({ provider: createFetchBibleProvider({ usage: { commercial: true } }) });
  expect(client.provider).toBe("fetch-bible");
  expect((await client.listVersions()).map((version) => version.id)).toEqual(["eng_bsb"]);
  expect(await client.listBooks()).toEqual([{ id: "PSA", title: "Psalms" }, { id: "3JN", title: "Third John" }]);
  expect(await client.listChapters({ bookId: "3JN" })).toEqual([{ number: 1, passageId: "3JN.1" }]);
  const passage = await client.getPassage({ passageId: "3JN.1.2-3" });
  expect(passage.text).toBe("Selected words.");
  expect(passage.attribution.text).toBe("[Public domain - Required owner credit] · Source: fetch.bible");
  expect(passage.instructions).toContainEqual(expect.objectContaining({ code: "display-attribution", level: "required" }));
  const native = createScriptureClient({ provider: createFetchBibleProvider({ usage: { commercial: true } }) });
  expect(passage).toEqual(await Effect.runPromise(native.getPassage({ passageId: "3JN.1.2-3" })));
  await client.clearCache();
  expect((await client.getPassage({ passageId: "3JN.1.3" })).text).toBe("");
  await expect(client.getPassage({ passageId: "3JN.1.5" })).rejects.toBeInstanceOf(AsyncScriptureError);
  await expect(client.getPassage({ passageId: "3JN.1.5" })).rejects.toMatchObject({ code: "unavailable" });
  await expect(client.getPassage({ passageId: "3JN.1.3-2" })).rejects.toMatchObject({ code: "invalid_reference" });
});

it.effect("preserves a valid empty verse slot but rejects nonexistent chapters, books, versions, and endpoints", () => Effect.gen(function*() {
  fetchResources();
  const client = createScriptureClient({ provider: createFetchBibleProvider({ usage: { commercial: true } }) });
  expect((yield* client.getPassage({ passageId: "3JN.1.3" })).text).toBe("");
  for (const passageId of ["3JN.1.5", "3JN.1.2-5", "3JN.2", "JHN.1.1"]) {
    expect(yield* Effect.flip(client.getPassage({ passageId }))).toMatchObject({ code: "unavailable" });
  }
  expect(yield* Effect.flip(client.getPassage({ versionId: "missing", passageId: "3JN.1.2" }))).toMatchObject({ code: "unavailable" });
  expect(yield* Effect.flip(client.getPassage({ versionId: "__proto__", passageId: "3JN.1.2" }))).toMatchObject({ code: "unavailable" });
}));

it.effect("does not let direct IDs or mutated configuration bypass usage filtering", () => Effect.gen(function*() {
  fetchResources();
  const usage = { commercial: true };
  const client = createScriptureClient({ provider: createFetchBibleProvider({ usage }) });
  usage.commercial = false;
  expect(yield* Effect.flip(client.getPassage({ versionId: "eng_nc", passageId: "3JN.1.2" }))).toMatchObject({ code: "unavailable" });
  const noncommercial = createScriptureClient({ provider: createFetchBibleProvider({ usage: { commercial: false } }) });
  expect((yield* noncommercial.listVersions()).map((version) => version.id).sort()).toEqual(["eng_bsb", "eng_nc"]);
  expect((yield* noncommercial.getPassage({ versionId: "eng_nc", passageId: "3JN.1.2" })).licenses[0].name).toBe("Noncommercial");
}));

it("anchors fetch.bible notes in trimmed text without adding Markdown or fetching another book", async () => {
  const { txt, counts } = fetchResources();
  txt.contents[1][2] = ["  שָׁלוֹם🌍", { type: "note", contents: "1:2 First" }, { type: "note", contents: "Second" }, "!\n\n"];
  const client = createAsyncClient({ provider: createFetchBibleProvider({ usage: { commercial: false } }) });
  const passageId = "3JN.1.2-4";
  const plain = await client.getPassage({ passageId });
  expect(plain).not.toHaveProperty("notes");
  expect(plain.text).toBe("שָׁלוֹם🌍!\n\nAfter.");
  const noted = await client.getPassage({ passageId, includeNotes: true });
  expect(noted.text).toBe(plain.text);
  expect(noted.notes).toEqual(["First", "Second"].map((text) => ({ passageId: "3JN.1.2", offset: "שָׁלוֹם🌍".length, text })));
  expect(client.capabilities.notes).toBe(true);
  expect([...counts.values()]).toEqual([1, 1, 1]);
});

it("credits the fetch.bible edition without inventing an owner link when the notice is blank", async () => {
  const { manifest } = fetchResources();
  manifest.bibles.eng_bsb.copyright.attribution = "  ";
  manifest.bibles.eng_bsb.copyright.attribution_url = "";
  const display = await createFetchBibleProvider({ usage: { commercial: true } }).getPassage("eng_bsb", "3JN.1.2");
  expect(display.attribution).toBe("[Public domain - Test Bible] · Source: fetch.bible");
  expect(display.attributionHtml).toContain("Test Bible");
  expect(display.attributionHtml).not.toContain('href=""');
});

it("sanitizes native fetch.bible HTML, replaces notes and keeps attribution separate", async () => {
  fetchResources();
  const provider = createFetchBibleProvider({ usage: { commercial: true } });
  const display = await provider.getPassage("eng_bsb", "3JN.1.2");
  expect(display.html).toContain('<sup data-v="1:2">2</sup>');
  expect(display.html).toContain('class="fb-s1"');
  expect(display.html).not.toMatch(/onclick|javascript:|<script|fb-note|Required owner credit|Before|After/);
  expect(display.reference).toBe("Third John 1:2");
  expect(display.html).toContain('aria-label="Note for Third John 1:2"');
  expect(display.html).toContain('role="note">Footnote</span></span>words.');
  expect(display.attribution).toContain("Required owner credit");
  expect(display.attributionHtml).toContain('<a href="https://example.com/owner">Required owner credit</a>');
  expect(display.attributionHtml).toContain('<a href="https://example.com/public">Public domain</a>');
  expect(display.attributionHtml).not.toContain("https://example.com/nc");
  expect(display.containerAttributes?.class).toContain("fetch-bible");
  expect(display.stylesheets).toHaveLength(1);
});

it.live("deduplicates book downloads, retries failures, and clears caches", () => Effect.gen(function*() {
  const resources = fetchResources();
  resources.failNextBook();
  const client = createScriptureClient({ provider: createFetchBibleProvider({ usage: { commercial: true } }) });
  expect((yield* Effect.all([client.getPassage({ passageId: "3JN.1.2" }), client.getPassage({ passageId: "3JN.1.4" })], { concurrency: 2 })).map((result) => result.text)).toEqual(["Selected words.", "After."]);
  const url = "https://v1.fetch.bible/bibles/eng_bsb/txt/3jn.json";
  expect(resources.counts.get(url)).toBe(2); // One failed download, one shared success.
  yield* client.clearCache();
  expect((yield* client.getPassage({ passageId: "3JN.1.4" })).text).toBe("After.");
  expect(resources.counts.get(url)).toBe(3);
}));

it.live("requests fetch.bible files directly: simple GETs, aborts on interruption, and the CDN's HTML page means missing", () => Effect.gen(function*() {
  const resources = fetchResources();
  Object.assign(resources.manifest.bibles, { eng_broken: { name: 5 }, eng_html: resources.manifest.bibles.eng_bsb });
  const transport = vi.mocked(globalThis.fetch);
  const serve = transport.getMockImplementation()!;
  const client = createScriptureClient({ provider: createFetchBibleProvider({ usage: { commercial: true } }) });
  // One malformed manifest entry is dropped without hiding the rest.
  expect((yield* client.listVersions()).map((version) => version.id)).toEqual(["eng_bsb", "eng_html"]);
  expect((yield* client.getPassage({ passageId: "3JN.1.2" })).text).toBe("Selected words.");
  // Browsers preflight any custom header, such as traceparent, and fetch.bible rejects every preflight.
  for (const [, init] of transport.mock.calls) expect([...new Headers(init?.headers).keys()]).toEqual([]);

  transport.mockImplementation(async (input, init) => String(input).includes("/eng_html/")
    ? new Response("<!DOCTYPE html><title>fetch.bible</title>", { headers: { "content-type": "Text/HTML; charset=utf-8" } })
    : serve(input, init));
  const calls = transport.mock.calls.length;
  expect(yield* Effect.flip(client.getPassage({ versionId: "eng_html", passageId: "3JN.1.2" }))).toMatchObject({ code: "unavailable", retryable: false });
  expect(transport.mock.calls.length).toBe(calls + 1);

  let signal: AbortSignal | undefined;
  transport.mockImplementation((_input, init) => new Promise((_, reject) => {
    signal = init!.signal!;
    signal.addEventListener("abort", () => reject(signal!.reason));
  }));
  const fiber = yield* Effect.forkChild(client.getPassage({ passageId: "PSA.1.2" }));
  while (!signal) yield* Effect.sleep("1 millis");
  yield* Fiber.interrupt(fiber);
  expect(signal.aborted).toBe(true);
}));

it.effect("ports fetch.bible's license filter, manifest repair, book-name fallback, and attribution formats", () => Effect.gen(function*() {
  const resources = fetchResources();
  const base = resources.manifest.bibles.eng_bsb;
  Object.assign(resources.manifest.languages, { "1xx": resources.manifest.languages.eng });
  const restrictions = { forbid_limitless: false, forbid_commercial: true, forbid_derivatives: "same-license", forbid_attributionless: false, forbid_other: true };
  Object.assign(resources.manifest.bibles, {
    "1xx_bad": base,
    eng_custom: { ...base, books_nt: true, copyright: { attribution: "A&B", attribution_url: 'https://example.com/"owner', licenses: [{ license: restrictions, url: "https://example.com/custom" }] } },
    eng_partial: { ...base, books_ot: ["psa", "zzz"], books_nt: [], partial: ["psa"] },
    eng_nobooks: { ...base, books_ot: ["zzz"], books_nt: [] },
    "eng_\ud800": base,
    zzz_unknown: base,
  });
  const versions = (usage: Parameters<typeof createFetchBibleProvider>[0]["usage"]) => Effect.map(createScriptureClient({ provider: createFetchBibleProvider({ usage }) }).listVersions(), (list) => list.map((version) => version.id).sort());
  // Defaults: limitless true, derivatives false; forbid_other never filters; "same-license" allows only same-license licenses.
  expect(yield* versions({ commercial: false })).toEqual(["eng_bsb", "eng_custom", "eng_nc", "eng_partial"]);
  expect(yield* versions({ commercial: true })).toEqual(["eng_bsb", "eng_partial"]);
  expect(yield* versions({ commercial: false, derivatives: "same-license" })).toEqual(["eng_bsb", "eng_custom", "eng_nc", "eng_partial"]);
  expect(yield* versions({ commercial: false, derivatives: true })).toEqual(["eng_bsb", "eng_nc", "eng_partial"]);
  const provider = createFetchBibleProvider({ usage: { commercial: false } });
  const client = createScriptureClient({ provider });
  const catalog = yield* client.listVersions();
  expect(catalog.find(version => version.id === "eng_bsb")?.languageName).toBe("English");
  expect(catalog.find(version => version.id === "eng_partial")?.catalogBooks).toEqual({ listed: ["PSA"], partial: ["PSA"] });
  // Unknown book codes are dropped; partial books stay available.
  expect(yield* client.listBooks({ versionId: "eng_partial" })).toEqual([{ id: "PSA", title: "Psalms" }]);
  // A malformed local name falls back to the manifest name, then the book ID.
  vi.mocked(globalThis.fetch).mockImplementationOnce(async () => Response.json({ book_names: { "3jn": { normal: null }, mat: "bad" } }));
  const books = yield* client.listBooks({ versionId: "eng_custom" });
  expect(books).toHaveLength(28);
  expect(books.slice(0, 2)).toEqual([{ id: "PSA", title: "Psalms" }, { id: "MAT", title: "MAT" }]);
  expect(books.slice(-3)).toEqual([{ id: "3JN", title: "3 John" }, { id: "JUD", title: "JUD" }, { id: "REV", title: "REV" }]);
  const passage = yield* client.getPassage({ versionId: "eng_custom", passageId: "3JN.1.2" });
  expect(passage.attribution.text).toBe("[Custom license - A&B] · Source: fetch.bible");
  const display = yield* provider.effects.getPassageDisplay("eng_custom", "3JN.1.2");
  expect(display.html).toMatch(/^<div class="fb-chapter" data-c="1">/);
  expect(display.attributionHtml).toBe('<a href="https://example.com/&quot;owner">A&amp;B</a>\n                (<a href="https://example.com/custom">Custom license</a>) · Source: <a data-credit="provider" href="https://fetch.bible/">fetch.bible</a>');
}));

it.effect("rejects malformed, descending and unsafe references before requesting data", () => Effect.gen(function*() {
  const client = createScriptureClient();
  for (const passageId of ["JHN.3.0", "JHN.3.3-2", "JHN.3.2-2.4", "JHN.3.2-3.4", "JHN.3.2-4.0", "JHN.3.2-4.9007199254740992", "JHN.3.9007199254740992", "jhn.3.1", "../JHN.3.1"]) {
    expect(yield* Effect.flip(client.getPassage({ passageId }))).toMatchObject({ code: "invalid_reference" });
  }
}));

it("rejects cross-chapter IDs before calling a custom data provider without range support", async () => {
  const source = createAOLabProvider().effects;
  const getPassageData = vi.fn(source.getPassageData);
  const client = createAsyncClient({ provider: { ...source, id: "custom", crossChapter: undefined, getPassageData } });
  expect(client.capabilities.crossChapter).toBe(false);
  await expect(client.getPassage({ passageId: "ISA.52.13-53.12" })).rejects.toMatchObject({ code: "unsupported" });
  expect(getPassageData).not.toHaveBeenCalled();
});

it("keeps YouVersion requests bounded across 16 chapters with notes", async () => {
  let active = 0, peak = 0;
  const calls = stubYouVersion(async (path, url) => {
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, 1));
    active--;
    if (path.endsWith("/verses")) return Response.json({ data: [{ id: "1" }] });
    if (!path.includes("/passages/")) return Response.json(bsb);
    const id = path.split("/").at(-1)!;
    const content = url.searchParams.get("format") === "text" ? id : `<p><span class="yv-v" v="1"></span>${id}</p>`;
    return Response.json({ id, content, reference: `Psalms ${id.split(".")[1]}:1` });
  });
  const client = createScriptureClient({ provider: createYouVersionProvider({ yvpPublicAppKey: "test" }) });
  const data = await Effect.runPromise(client.getPassage({ passageId: "PSA.120.1-135.1", includeNotes: true }));
  expect(data.text.split("\n\n")).toEqual(Array.from({ length: 16 }, (_, i) => `PSA.${120 + i}.1`));
  expect(peak).toBeLessThanOrEqual(3);
  expect(calls).toHaveLength(49);
});

it("selects fetch.bible chapter slots, offsets notes and rejects incomplete native HTML", async () => {
  const { txt, html, counts, manifest } = fetchResources();
  manifest.bibles.eng_bsb.books_nt = ["jhn"];
  txt.book = html.book = "jhn";
  txt.contents.push([[], ["Last", { type: "note", contents: "2:1 Detail" }], ["Outside"]]);
  html.contents.push([["", "", ""], ["<p>", '<sup data-v="2:1">1</sup>Last<span class="fb-note">Detail</span>', "</p>"], ["", "Outside", ""]]);
  const provider = createFetchBibleProvider({ usage: { commercial: true } });
  const client = createAsyncClient({ provider });
  const passageId = "JHN.1.2-2.1";
  const data = await client.getPassage({ passageId, includeNotes: true });
  expect(data.text).toBe("Selected words.\n\nAfter.\n\nLast");
  expect(data.notes?.at(-1)).toEqual({ passageId: "JHN.2.1", offset: data.text.length, text: "Detail" });
  const display = await provider.getPassage("eng_bsb", passageId);
  expect(display.html.match(/class="fb-chapter"/g)).toHaveLength(2);
  expect(display.html).toContain("Note for JHN 2:1");
  expect(display.html).not.toMatch(/Before|Outside|bad\(/);
  expect([...counts.values()]).toEqual([1, 1, 1, 1]);
  await client.clearCache();
  html.contents.pop();
  await expect(provider.getPassage("eng_bsb", passageId)).rejects.toMatchObject({ code: "invalid_response" });
  await expect(client.getPassage({ passageId: "JHN.1.2-3.1" })).rejects.toMatchObject({ code: "unavailable" });
});

it("anchors a fetch.bible note to its verse slot even without a verse label", async () => {
  const { html, txt } = fetchResources();
  txt.contents[1][4].push({ type: "note", contents: "1:4 Detail" });
  html.contents[1][4][1] = '<p>After.<span class="fb-note">Detail</span></p>';
  const provider = createFetchBibleProvider({ usage: { commercial: true } });
  const display = await provider.getPassage("eng_bsb", "3JN.1.2-4");
  expect(display.html.match(/Note for [^"]+/g)).toEqual(["Note for Third John 1:2", "Note for Third John 1:4"]);
});

it.each(["fb-note", "fb-x", "fb-fr"])("ignores verse addresses inside %s when checking fetch.bible Scripture", async (label) => {
  const { html } = fetchResources();
  html.contents[1][2][1] += `<span class="${label}"><sup data-v="3:16">16</sup>Ref</span>`;
  const provider = createFetchBibleProvider({ usage: { commercial: true } });
  const display = await provider.getPassage("eng_bsb", "3JN.1.2");
  expect(display.html).toContain('<sup data-v="1:2">2</sup>');
  expect(display.html).not.toContain('data-v="3:16"');
});

it.each(["extra", "blank", "labels only", "missing middle slot", "shortened", "short TXT", "hidden by wrapper", "shifted", "reversed markers"])("rejects fetch.bible range mismatches: %s", async (failure) => {
  const { txt, html, manifest } = fetchResources();
  manifest.bibles.eng_bsb.books_nt = ["jhn"];
  txt.book = html.book = "jhn";
  txt.contents.push([[], ["Last"]]);
  html.contents.push([["", "", ""], ["", "Last", ""]]);
  if (failure === "extra") html.contents[1].push(["", "<p>Extra verse</p>", ""]);
  if (failure === "blank") html.contents[2][1][1] = "";
  if (failure === "labels only") html.contents[2][1][1] = '<h3>Chapter</h3><sup>1</sup><span class="fb-note">Note</span><script>bad()</script>';
  if (failure === "missing middle slot") html.contents[1][2][1] = "";
  if (failure === "shortened") html.contents[1][2][1] = "Selected";
  if (failure === "short TXT") txt.contents[2][1] = ["Las"];
  if (failure === "hidden by wrapper") html.contents[2][1] = ['<span class="fb-note">', "Last", "</span>"];
  if (failure === "reversed markers") {
    html.contents[1][2] = ["", '<p><sup data-v="1:4">4</sup>Selected words.</p>', ""];
    html.contents[1][4] = ["", '<p><sup data-v="1:2">2</sup>After.</p>', ""];
  }
  if (failure === "shifted") {
    txt.contents[1][2] = ["Alpha "];
    txt.contents[1][3] = ["Beta "];
    html.contents[1][2] = ["", '<p><sup data-v="1:2">2</sup>Alpha Beta</p>', ""];
    html.contents[1][3] = ["", '<p><sup data-v="1:3">3</sup></p>', ""];
  }
  const provider = createFetchBibleProvider({ usage: { commercial: true } });
  if (failure === "extra") await expect(provider.getPassage("eng_bsb", "JHN.1")).rejects.toMatchObject({ code: "invalid_response" });
  await expect(provider.getPassage("eng_bsb", "JHN.1.2-2.1")).rejects.toMatchObject({ code: "invalid_response" });
  await expect(createAsyncClient({ provider }).getPassage({ passageId: "JHN.1.2-2.1" })).rejects.toMatchObject({ code: "invalid_response" });
});

it.each(["José", "Jos&#233;", "Jos&eacute;", '<span class="va">(2)</span>José'])("accepts equivalent YouVersion Scripture: %s", async (body) => {
  stubYouVersion((path, url) => {
    if (path.endsWith("/verses")) return { data: [{ id: "1" }] };
    if (!path.includes("/passages/")) return bsb;
    const id = path.split("/").at(-1)!;
    const html = `<span class="yv-v" v="1"></span>${body}<span class="yv-n f">Jos&eacute;</span>`;
    return { id, reference: id, content: url.searchParams.get("format") === "html" ? html : "José" };
  });
  const client = createAsyncClient({ provider: createYouVersionProvider({ yvpPublicAppKey: "test" }) });
  for (const includeNotes of [false, true]) {
    const result = await client.getPassage({ passageId: "ISA.1.1-2.1", includeNotes });
    expect(result.text).toBe("José\n\nJosé");
    expect(result.notes?.map(n => [n.offset, n.text])).toEqual(includeNotes ? [[4, "José"], [10, "José"]] : undefined);
  }
});

it.each(["span", "a"])("excludes verse markers inside YouVersion %s notes from chapter coverage", async (tag) => {
  stubYouVersion((path) => {
    const start = path.includes("/52/") || path.includes("ISA.52.");
    if (path.endsWith("/verses")) return { data: (start ? [13, 15] : [1]).map(id => ({ id: String(id) })) };
    if (!path.includes("/passages/")) return bsb;
    const id = start ? "ISA.52.13-15" : "ISA.53.1";
    return { id, reference: id, content: start ? `<span class="yv-v" v="13"></span>A<${tag} class="yv-n f">Note<span class="yv-v" v="15"></span></${tag}>` : '<span class="yv-v" v="1"></span>B' };
  });
  const provider = createYouVersionProvider({ yvpPublicAppKey: "test" });
  await expect(provider.getPassage("3034", "ISA.52.13-53.1")).rejects.toMatchObject({ code: "unavailable" });
});

it.each([true, false])("checks YouVersion text against marked HTML even with includeNotes=%s", async (includeNotes) => {
  let failure = "text";
  stubYouVersion((path, url) => {
    const start = path.includes("/52/") || path.includes("ISA.52.");
    if (path.endsWith("/verses")) return { data: (start ? [13, 15] : [1]).map(id => ({ id: String(id) })) };
    if (!path.includes("/passages/")) return bsb;
    const id = start ? "ISA.52.13-15" : "ISA.53.1";
    const html = start && failure === "reversed" ? '<span class="yv-v" v="15"></span>A<span class="yv-v" v="13"></span>B'
      : start ? '<span class="yv-v" v="13"></span>A' + (failure === "marker" ? "" : '<span class="yv-v" v="15"></span>') + "B"
      : '<span class="yv-v" v="1"></span>';
    return { id, reference: id, content: url.searchParams.get("format") === "html" ? html : start ? failure === "text" ? "A" : "AB" : "" };
  });
  const provider = createYouVersionProvider({ yvpPublicAppKey: "test" });
  const client = createAsyncClient({ provider });
  const passageId = "ISA.52.13-53.1";
  await expect(client.getPassage({ passageId, includeNotes })).rejects.toMatchObject({ code: "invalid_response" });
  failure = "marker";
  await expect(client.getPassage({ passageId, includeNotes })).rejects.toMatchObject({ code: "invalid_response" });
  await expect(provider.getPassage("3034", passageId)).rejects.toMatchObject({ code: "unavailable" });
  failure = "reversed";
  await expect(client.getPassage({ passageId, includeNotes })).rejects.toMatchObject({ code: "invalid_response" });
  await expect(provider.getPassage("3034", passageId)).rejects.toMatchObject({ code: "unavailable" });
  failure = "";
  expect((await client.getPassage({ passageId, includeNotes })).text).toBe("AB\n\n");
  // The data agrees with the empty final marker, but a display would silently omit the last chapter.
  await expect(provider.getPassage("3034", passageId)).rejects.toMatchObject({ code: "invalid_response" });
});

it("uses YouVersion edition boundaries, keeps note offsets and rejects incomplete results", async () => {
  let failure = "";
  const calls = stubYouVersion((path, url) => {
    const start = path.includes("/52/") || path.includes("ISA.52.");
    if (path.endsWith("/verses")) return { data: (start ? [12, 13, 15] : failure === "missing" ? [] : [2, 3]).map(id => ({ id: String(id) })) };
    if (!path.includes("/passages/")) return bsb;
    const id = start ? "ISA.52.13-15" : "ISA.53.2";
    const html = start ? '<p><span class="yv-v" v="13"></span>A<span class="yv-v" v="15"></span>B</p>'
      : '<p><span class="yv-v" v="2"></span>C<span class="yv-n f"><span class="ft">Detail</span></span></p>';
    return { id: failure === "id" ? "ISA.52.13" : id, reference: start ? "Isaiah 52:13-15" : "Isaiah 53:2",
      content: url.searchParams.get("format") === "text" ? start ? "AB" : "C" : failure === "short" ? "<p>A</p>" : html };
  });
  const provider = createYouVersionProvider({ yvpPublicAppKey: "test" });
  const client = createAsyncClient({ provider });
  const passageId = "ISA.52.13-53.2";
  const data = await client.getPassage({ passageId, includeNotes: true });
  expect(data).toMatchObject({ passageId, reference: "Isaiah 52:13-53:2", text: "AB\n\nC", notes: [{ passageId: "ISA.53.2", offset: 5, text: "Detail" }] });
  const display = await provider.getPassage("3034", passageId);
  expect(display.html).toContain("Note for Isaiah 53:2");
  expect(display.reference).toBe(data.reference);
  expect(display.attribution).toBe(data.attribution.text);
  expect(calls.filter(({ url }) => url.pathname.endsWith("/3034"))).toHaveLength(2);
  expect(calls.every(({ headers }) => headers.has("X-YVP-Sdk"))).toBe(true);
  expect(calls.filter(({ url }) => url.searchParams.get("format") === "text").map(({ url }) => url.pathname.split("/").at(-1))).toEqual(["ISA.52.13-15", "ISA.53.2"]);
  failure = "short";
  await expect(provider.getPassage("3034", passageId)).rejects.toMatchObject({ code: "unavailable" });
  failure = "id";
  await expect(client.getPassage({ passageId })).rejects.toMatchObject({ code: "invalid_response" });
  failure = "missing";
  await expect(client.getPassage({ passageId })).rejects.toMatchObject({ code: "unavailable" });
});

it.effect("identifies documented trimming only for the selected edition and overlapping ranges", () => Effect.gen(function*() {
  const resources = fetchResources();
  const edition = { ...resources.manifest.bibles.eng_bsb, books_ot: ["jer"] };
  Object.assign(resources.manifest.bibles, { eng_bst: edition, eng_bstj: edition });
  const client = createScriptureClient({ provider: createFetchBibleProvider({ usage: { commercial: true } }) });
  for (const [passageId, applies] of [["JER.24.32-25.13", false], ["JER.24.32-25.14", true], ["JER.24.32-26.1", true]] as const) {
    expect((yield* client.getPassage({ versionId: "eng_bst", passageId })).sourceLimitations?.[0].appliesToRequest).toBe(applies);
  }
  for (const [passageId, overlaps] of [["JER.24.1", false], ["JER.25.13", false], ["JER.25.14", true], ["JER.25.13-14", true], ["JER.25", true], ["JER.26.1", true], ["JER.52.34", true]] as const) {
    expect((yield* client.getPassage({ versionId: "eng_bst", passageId })).sourceLimitations).toEqual([
      { kind: "source-trimming", startPassageId: "JER.25.14", endPassageId: "JER.52.34", appliesToRequest: overlaps },
    ]);
  }
  expect((yield* client.getPassage({ versionId: "eng_bstj", passageId: "JER.25.14" })).sourceLimitations?.map((limit) => limit.appliesToRequest)).toEqual([false, true]);
  expect((yield* client.getPassage({ passageId: "3JN.1.2" })).sourceLimitations).toEqual([]);
}));

it.effect("recovers from malformed fetch.bible payloads without manual cache clearing", () => Effect.gen(function*() {
  const resources = fetchResources();
  const valid = resources.txt.contents;
  resources.txt.contents = null as unknown as typeof valid;
  const client = createScriptureClient({ provider: createFetchBibleProvider({ usage: { commercial: true } }) });
  expect(yield* Effect.flip(client.getPassage({ passageId: "3JN.1.2" }))).toMatchObject({ code: "invalid_response" });
  resources.txt.contents = valid;
  expect((yield* client.getPassage({ passageId: "3JN.1.2" })).text).toBe("Selected words.");
  expect(resources.counts.get("https://v1.fetch.bible/bibles/eng_bsb/txt/3jn.json")).toBe(2);
}));

it.effect("evicts source payloads rather than retaining them in upstream transport caches", () => Effect.gen(function*() {
  const transport = vi.fn(async () => Response.json({ books: [{ id: "JHN", name: "John", firstChapterNumber: 1, lastChapterNumber: 21 }] }));
  vi.stubGlobal("fetch", transport);
  const helloao = createScriptureClient();
  for (let i = 0; i < 260; i++) yield* helloao.listBooks({ versionId: `version-${i}` });
  yield* helloao.listBooks({ versionId: "version-0" });
  expect(transport).toHaveBeenCalledTimes(261);
  const resources = fetchResources();
  Object.assign(resources.manifest.bibles, Object.fromEntries(Array.from({ length: 260 }, (_, i) => [`eng_test${i}`, resources.manifest.bibles.eng_bsb])));
  const client = createScriptureClient({ provider: createFetchBibleProvider({ usage: { commercial: true } }) });
  for (let i = 0; i < 260; i++) yield* client.getPassage({ versionId: `eng_test${i}`, passageId: "3JN.1.2" });
  yield* client.getPassage({ versionId: "eng_test0", passageId: "3JN.1.2" });
  expect(resources.counts.get("https://v1.fetch.bible/bibles/eng_test0/txt/3jn.json")).toBe(2);
}));

it.live("does not retry YouVersion attribution or schema failures in its display path", () => Effect.gen(function*() {
  let malformed = false;
  const requests = stubYouVersion((path) => path.includes("/passages/")
    ? malformed ? { content: 42 } : { id: "JHN.3.16", reference: "John 3:16", content: "<p>Words.</p>" }
    : { id: 3034, localized_title: "Test", localized_abbreviation: "T", language_tag: "en" });
  const provider = createYouVersionProvider({ yvpPublicAppKey: "test-public-key" });
  expect(yield* Effect.flip(provider.effects.getPassageDisplay("3034", "JHN.3.16"))).toMatchObject({ code: "unavailable", retryable: false });
  expect(requests).toHaveLength(2);
  malformed = true;
  expect(yield* Effect.flip(provider.effects.getPassageDisplay("3034", "JHN.3.16"))).toMatchObject({ code: "invalid_response", retryable: false });
  expect(requests).toHaveLength(4);
}));

it("checks single-chapter YouVersion IDs in text, notes and displays", async () => {
  const passageId = "JHN.3.16";
  let wrongFormat = "text";
  stubYouVersion((path, url) => {
    if (path.endsWith("/verses")) return { data: [{ id: "16" }] };
    if (!path.includes("/passages/")) return bsb;
    const id = url.searchParams.get("format") === wrongFormat ? "ROM.8.28" : passageId;
    return { id, reference: id, content: "Words" };
  });
  const provider = createYouVersionProvider({ yvpPublicAppKey: "test" });
  const client = createAsyncClient({ provider });
  await expect(client.getPassage({ passageId })).rejects.toMatchObject({ code: "invalid_response" });
  wrongFormat = "html";
  await expect(client.getPassage({ passageId, includeNotes: true })).rejects.toMatchObject({ code: "invalid_response" });
  await expect(provider.getPassage("3034", passageId)).rejects.toMatchObject({ code: "invalid_response" });
});

it.each(["display", "notes"])("checks explicit single-chapter YouVersion markers in %s even when the ID matches", async (surface) => {
  let html = "";
  const requests = stubYouVersion((path, url) => {
    if (path.endsWith("/verses")) return { data: [{ id: "15" }, { id: "16" }, { id: "17" }] };
    if (!path.includes("/passages/")) return bsb;
    const id = path.split("/").at(-1)!;
    const text = id === "JHN.3.15-17" ? "First Words" : "Words";
    return { id, reference: id.replace("JHN.3.", "John 3:"), content: url.searchParams.get("format") === "text" ? text : html };
  });
  const provider = createYouVersionProvider({ yvpPublicAppKey: "test" });
  const client = createAsyncClient({ provider });
  const read = (passageId: string) => surface === "display" ? provider.getPassage("3034", passageId) : client.getPassage({ passageId, includeNotes: true });
  const marker = (v: string) => `<span class="yv-v" v="${v}"></span>`;
  const note = `<span class="yv-n f">Detail${marker("28")}</span>`;
  html = `<p>${marker("17")}Words${note}</p>`;
  await expect(read("JHN.3.16")).rejects.toMatchObject({ code: "invalid_response" });
  for (const outside of [marker("15"), marker("18-19"), marker("17-16"), marker("0-16"), marker("16-9007199254740992"), '<span class="yv-v" v="18"/>']) {
    html = `<p>${marker("16")}Words${outside}${note}</p>`;
    await expect(read("JHN.3.16-17")).rejects.toMatchObject({ code: "invalid_response" });
  }
  html = `<p>${marker("17–16")}Words${note}</p>`;
  await expect(read("JHN.3")).rejects.toMatchObject({ code: "invalid_response" });
  for (const prefix of ["", marker("16"), marker("15-16")]) {
    requests.length = 0;
    html = `<p>${prefix}Words${note}</p>`;
    await expect(read("JHN.3.16-17")).resolves.toMatchObject(surface === "display" ? { html: expect.stringContaining("Detail") } : { text: "Words" });
    expect(requests).toHaveLength(surface === "display" ? 2 : 4);
  }
  for (const preceding of [false, true]) {
    html = `<p>${preceding ? marker("15") + "First " : ""}${marker("16-17")}Words${note}</p>`;
    const result = await read(preceding ? "JHN.3.15-17" : "JHN.3.16-17");
    if ("html" in result) {
      expect(result.html).toContain('class="yv-v" v="16-17">Words<span class="scripture-note"');
      expect(result.html).toContain('data-reference="John 3:16-17"');
      expect(result.html).toContain('role="note">Detail</span>');
    } else {
      expect.soft(result.notes).toEqual([{ passageId: "JHN.3.16-17", offset: preceding ? 11 : 5, text: "Detail" }]);
    }
  }
});

it("rejects malformed or mismatched YouVersion metadata before exposing it to displays", async () => {
  let version: unknown;
  const requests = stubYouVersion((path) => path.includes("/passages/")
    ? { id: "JHN.3.16", reference: "John 3:16", content: "<p>Words.</p>" } : version);
  const provider = createYouVersionProvider({ yvpPublicAppKey: "test" });
  for (const fields of [{ id: 3034.5 }, { id: 111 }, { books: 42 }, { books: ["J"] }, { title: {} }, { organization_id: {} }, { youversion_deep_link: "bad url" }]) {
    version = { ...bsb, ...fields };
    requests.length = 0;
    await expect(provider.getPassage("3034", "JHN.3.16")).rejects.toMatchObject({ code: "invalid_response" });
    expect(requests).toHaveLength(2);
  }
});

it("keeps verse checks inside the passage and distinguishes labels from publisher notes", async () => {
  const options = { passageId: "JHN.3.16", yvpPublicAppKey: "fixture" };
  const label = '<span class="yv-v" v="16"></span><span class="yv-vlbl">16</span>';
  let content = '<body class="yv-n"><span class="yv-v" v="17"></span>Wrong verse';
  let publisher_url = "https://example.com/owner";
  const requests = stubYouVersion((path, url) => {
    if (path.endsWith("/verses")) return { data: [{ id: "16" }] };
    if (!path.includes("/passages/")) return { ...bsb, publisher_url };
    return { id: options.passageId, reference: "John 3:16", content: url.searchParams.get("format") === "text" ? "Verified text" : content };
  });
  expect((await renderYouVersionPassage(options)).error).toBe("invalid_response");
  content = label + '<span class="yv-n f">Publisher note</span>';
  expect((await renderYouVersionPassage(options)).html).toContain("Publisher note");
  expect(requests.some(r => r.url.searchParams.get("format") === "text")).toBe(false);
  for (content of [label + '<script>bad()</script><!--comment-->', '<div class="s1">Title</div>', '<h2>Title</h2>']) {
    const { html } = await renderYouVersionPassage(options);
    expect(html).toContain("Verified text");
    expect(html).toContain('href="https://example.com/owner"');
  }
  publisher_url = "javascript:bad()";
  expect((await renderYouVersionPassage(options)).html).not.toContain("javascript:");
});

it("renders a complete YouVersion article with native notes, or a safe alternative without unverified text", async () => {
  const options = { passageId: "JHN.3.16", yvpPublicAppKey: "example&public" };
  let copyright = "Owner & <credit>";
  const requests = stubYouVersion(path => path.includes("/passages/")
    ? { id: options.passageId, reference: "John 3:16", content: '<p data-action="bad" onclick="bad()"><span class="yv-v" v="16"></span>Words.<span class="yv-n f">A &lt;detail&gt;</span><script>bad()</script></p>' }
    : { ...bsb, copyright, publisher_url: "https://example.com/owner?a=1&b=2" });
  const { html } = await renderYouVersionPassage(options);
  expect(html).toContain('href="https://example.com/owner?a=1&amp;b=2"');
  expect(requests).toHaveLength(2);
  expect(html).toContain('href="https://cdn.youversion.com/platform/1/bible.css"');
  expect(html).toContain('stylesheet?app_key=example%26public"');
  expect(html).toContain('data-yv-sdk="" data-slot="yv-bible-renderer"');
  expect(html).toContain('v="16">Words.');
  const target = html.match(/popovertarget="([^"]+)"/)?.[1];
  expect(html).toContain(`id="${target}" popover="" role="note"`);
  expect(html).toContain("A &lt;detail&gt;");
  expect(html).toContain("Owner &amp; &lt;credit&gt;");
  expect(html).toContain('<bible-sdk-share passage-id="JHN.3.16">');
  expect(html).not.toMatch(/script>|onclick|data-action/);
  copyright = "";
  const failed = await renderYouVersionPassage(options);
  expect(failed.error).toBe("unavailable");
  expect(failed.html).toContain('href="https://route.bible/jhn.3.16"');
  expect(failed.html).not.toMatch(/Words|Owner|app_key/);
  expect((await renderYouVersionPassage({ ...options, passageId: "<bad>" })).html).not.toMatch(/href|<bad>/);
});

it("renders YouVersion display without a DOM or shared server IDs", async () => {
  expect(globalThis.DOMParser).toBeUndefined();
  vi.stubGlobal("localStorage", { getItem: () => "process-wide" });
  const requests = stubYouVersion((path) => path.includes("/passages/")
    ? { id: "JHN.3.16", reference: "John 3:16", content: '<p><span class="yv-v" v="16"></span>Words.<script>x()</script></p>' }
    : bsb);
  const provider = createYouVersionProvider({ yvpPublicAppKey: "test" });
  const display = await Effect.runPromise(provider.effects.getPassageDisplay("3034", "JHN.3.16").pipe(
    Effect.provideService(RequestInit, { headers: { "x-YVP-installation-ID": "default", "x-other": "keep" } }),
  ));
  expect(requests).toHaveLength(2);
  expect(requests.every(({ headers }) => headers.get("x-other") === "keep")).toBe(true);
  expect(display.html).toBe('<p data-yv-transformed=""><span class="yv-v" v="16">Words.</span></p>');
  expect(requests.every(({ headers }) => !headers.has("x-yvp-installation-id") && headers.get("x-yvp-sdk")?.startsWith("BibleSDK="))).toBe(true);
});

it("reports unsupported data operations for display-only custom providers", async () => {
  const provider: BibleProvider = { id: "custom", defaultVersionId: "custom-version", async getPassage() { return { html: "Safe text", version: { id: "custom-version", title: "Custom", abbreviation: "C" }, attribution: "Owner" }; } };
  const client = createScriptureClient({ provider });
  expect(await Effect.runPromise(Effect.flip(client.listBooks()))).toMatchObject({ code: "unsupported" });
  expect(await Effect.runPromise(Effect.flip(client.getPassage({ passageId: "JHN.3.16" })))).toMatchObject({ code: "unsupported" });
});

it.effect("uses YouVersion's text API and fresh attribution, never HTML scraping or cached copyright", () => Effect.gen(function*() {
  const base = { id: 3034, localized_title: "Berean Standard Bible", localized_abbreviation: "BSB", language_tag: "en", copyright: "First copyright" };
  let version: Record<string, unknown> = base;
  stubYouVersion((path, url) => {
    if (path.endsWith("/verses")) return { data: [{ id: "16" }, { id: "17" }] };
    if (path.includes("/passages/")) {
      const plain = url.searchParams.get("format") === "text" && url.searchParams.get("include_headings") === "false" && url.searchParams.get("include_notes") === "false";
      const id = path.split("/").at(-1)!;
      return { id, reference: id, content: plain ? "Exact words.\nNext line." : "<h1>Editorial heading</h1><p>Wrong representation</p>" };
    }
    return version;
  });
  const client = createScriptureClient({ provider: createYouVersionProvider({ yvpPublicAppKey: "test-public-key", yvpApiHost: "api.example.test" }) });
  const first = yield* client.getPassage({ passageId: "JHN.3.16-17" });
  expect(first.text).toBe("Exact words.\nNext line.");
  expect(first.source.url).toBe("https://api.example.test/v1");
  expect(first.attribution).toEqual({ text: "First copyright", urls: [] });
  expect(first.display.nativeHtml?.stylesheets.map((sheet) => sheet.kind)).toEqual(["bible", "font"]);
  expect(first.instructions).toContainEqual(expect.objectContaining({ code: "youversion-commercial-use", level: "required" }));
  expect(first.instructions).toContainEqual(expect.objectContaining({ code: "youversion-ai-use", level: "required" }));
  version = { ...base, copyright: "Updated copyright" };
  expect((yield* client.getPassage({ passageId: "JHN.3.16-17" })).attribution.text).toContain("Updated copyright");
  for (const malformed of [{ copyright: 42 }, { copyright: "", promotional_content: 42 }, { publisher_url: 42 }]) {
    version = { ...base, ...malformed };
    expect(yield* Effect.flip(client.getPassage({ passageId: "JHN.3.16" }))).toMatchObject({ code: "invalid_response", retryable: false });
  }
  version = { ...base, copyright: null, promotional_content: "Fallback attribution" };
  expect((yield* client.getPassage({ passageId: "JHN.3.16" })).attribution.text).toContain("Fallback attribution");
  version = { ...base, copyright: "", promotional_content: null };
  expect(yield* Effect.flip(client.getPassage({ passageId: "JHN.3.16" }))).toMatchObject({ code: "unavailable" });
  expect(yield* Effect.flip(createScriptureClient({ provider: createYouVersionProvider({}) }).getPassage({ passageId: "JHN.3.16" }))).toMatchObject({ code: "authentication" });
}));

it.effect("injects a DOM-free source with a Layer and rejects invalid provider output through the typed channel", () => Effect.gen(function*() {
  const unsupported = () => Effect.fail(new ScriptureError({ code: "unsupported", message: "Not supplied by this fixture." }));
  const provider: BibleDataProvider = {
    id: "fixture", defaultVersionId: "fixture",
    listVersions: () => Effect.succeed([{ id: "fixture", title: "Fixture", abbreviation: "F" }]),
    listBooks: unsupported, listChapters: unsupported, clearCache: Effect.void,
    getVerseOfTheDay: () => Effect.succeed({ passageId: "JHN.3.16", sourceUrl: "https://example.org/calendar" }),
    // @ts-expect-error A JavaScript provider can return malformed passage data.
    getPassageData: () => Effect.succeed(null),
  };
  expect(yield* scripture.listVersions().pipe(Effect.provide(Layer.succeed(BibleSource, provider)))).toEqual([{ id: "fixture", title: "Fixture", abbreviation: "F" }]);
  let id = "";
  const client = createScriptureClient({ provider: { ...provider, listVersions: () => Effect.sync(() => [{ id, title: "Fixture", abbreviation: "F" }]) } });
  expect(yield* Effect.flip(client.getVerseOfTheDay())).toMatchObject({ code: "invalid_response" });
  expect(yield* Effect.flip(client.listVersions())).toMatchObject({ _tag: "ScriptureError", code: "invalid_response", retryable: false });
  id = "recovered";
  expect(yield* client.listVersions()).toEqual([{ id: "recovered", title: "Fixture", abbreviation: "F" }]);
  const error = yield* Schema.decodeUnknownEffect(ScriptureError)({ _tag: "ScriptureError", code: "network", message: "Example" });
  expect(error).toBeInstanceOf(ScriptureError);
  expect(error).toMatchObject({ code: "network", message: "Example", retryable: true });
}));

it.effect("reports malformed upstream structures as invalid responses rather than defects", () => Effect.gen(function*() {
  let payload: unknown = { books: null };
  const transport = vi.fn(async () => Response.json(payload));
  vi.stubGlobal("fetch", transport);
  const client = createScriptureClient();
  expect(yield* Effect.flip(client.listBooks())).toMatchObject({ code: "invalid_response" });
  payload = { books: [{ id: "JHN", name: "John" }] };
  expect(yield* Effect.flip(client.listChapters({ bookId: "JHN" }))).toMatchObject({ code: "invalid_response" });
  payload = { books: [{ id: "JHN", name: "John", firstChapterNumber: 1, lastChapterNumber: 2 ** 32 }] };
  expect(yield* Effect.flip(client.listChapters({ bookId: "JHN" }))).toMatchObject({ code: "invalid_response" });
  payload = { books: [{ id: "JHN", name: "John", firstChapterNumber: 2, lastChapterNumber: 3 }] };
  expect(yield* client.listChapters({ bookId: "JHN" })).toHaveLength(2);
  expect(transport).toHaveBeenCalledTimes(4);
  payload = { translations: null };
  expect(yield* Effect.flip(client.listVersions())).toMatchObject({ code: "invalid_response" });
  payload = { translations: [{ id: "bad", name: "Bad", language: "not_valid" }] };
  expect(yield* Effect.flip(client.listVersions())).toMatchObject({ code: "invalid_response" });
  payload = { translations: [{ id: "good", name: "Good", language: "spa" }] };
  expect(yield* client.listVersions()).toMatchObject([{ id: "good", language: "es" }]);
  stubYouVersion(() => ({ data: null }));
  const yv = createScriptureClient({ provider: createYouVersionProvider({ yvpPublicAppKey: "test" }) });
  expect(yield* Effect.flip(yv.listBooks())).toMatchObject({ code: "invalid_response" });
}));

it.effect("retries transient failures on the clock, never retries authentication, and evicts exhausted failures", () => Effect.gen(function*() {
  let status = 503;
  const books = stubAOLab(() => status ? new Response(null, { status }) : { books: [{ id: "JHN", name: "John", firstChapterNumber: 1, lastChapterNumber: 21 }] });
  const client = createScriptureClient();
  expect(books).toHaveLength(0);
  const fiber = yield* client.listBooks().pipe(Effect.flip, Effect.forkChild);
  yield* TestClock.adjust("99 millis");
  expect(books).toHaveLength(1);
  yield* TestClock.adjust("1 millis");
  expect(books).toHaveLength(2);
  yield* TestClock.adjust("200 millis");
  expect(yield* Fiber.join(fiber)).toMatchObject({ code: "network" });
  expect(books).toHaveLength(3);
  status = 401;
  expect(yield* Effect.flip(client.listBooks())).toMatchObject({ code: "authentication" });
  expect(books).toHaveLength(4);
  status = 0;
  expect(yield* client.listBooks()).toEqual([{ id: "JHN", title: "John" }]);
}));

it.effect("bounds the entire retry sequence and aborts supported transports when their consumer is interrupted", () => Effect.gen(function*() {
  const signals: AbortSignal[] = [];
  let calls = 0;
  stubAOLab((_path, signal) => {
    if (calls++ === 0) return new Response(null, { status: 503 });
    signals.push(signal!);
    return new Promise(() => {});
  });
  const client = createScriptureClient();
  const deadline = yield* client.listBooks().pipe(
    Effect.provideService(RequestPolicy, { timeout: "1 second", retries: 2 }), Effect.flip, Effect.forkChild,
  );
  yield* TestClock.adjust("1 second");
  expect(yield* Fiber.join(deadline)).toMatchObject({ code: "timeout" });
  expect(signals[0].aborted).toBe(true);
  const cancelled = yield* client.listBooks().pipe(Effect.forkChild);
  yield* Effect.yieldNow;
  yield* Fiber.interrupt(cancelled);
  expect(signals[1].aborted).toBe(true);
}));

it.effect("emits nested SDK, provider, and request spans to the application's tracer", () => Effect.gen(function*() {
  stubAOLab(() => ({ books: [{ id: "JHN", name: "John", firstChapterNumber: 1, lastChapterNumber: 21 }] }));
  const spans: Tracer.Span[] = [];
  const tracer = Tracer.make({ span(options) { const span = Tracer.nativeTracer.span(options); spans.push(span); return span; } });
  yield* createScriptureClient().listBooks().pipe(Effect.withSpan("application"), Effect.withTracer(tracer));
  const names = spans.map((span) => span.name);
  expect(names).toEqual(expect.arrayContaining(["application", "scripture.listBooks", "helloao.listBooks", "scripture.request"]));
  const requestSpan = spans.find((span) => span.name === "scripture.request")!;
  expect(requestSpan.attributes.get("operation")).toBe("helloao.books");
  expect(requestSpan.parent).toMatchObject({ _tag: "Some", value: { name: "helloao.listBooks" } });
  expect(spans.every((span) => span.status._tag === "Ended")).toBe(true);
}));

it.effect("keeps a shared discovery result available when one waiting consumer is interrupted", () => Effect.gen(function*() {
  let finish!: (value: unknown) => void;
  const requests = stubAOLab(() => new Promise((resolve) => { finish = resolve; }));
  const client = createScriptureClient();
  const first = yield* client.listBooks().pipe(Effect.forkChild);
  yield* Effect.yieldNow;
  const second = yield* client.listBooks().pipe(Effect.forkChild);
  yield* Effect.yieldNow;
  yield* Fiber.interrupt(first);
  finish({ books: [{ id: "JHN", name: "John", firstChapterNumber: 1, lastChapterNumber: 21 }] });
  expect(yield* Fiber.join(second)).toEqual([{ id: "JHN", title: "John" }]);
  expect(requests).toHaveLength(1);
}));
