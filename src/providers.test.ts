// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { Effect } from "effect";
import { RequestInit } from "effect/http/FetchHttpClient";
import { helloaoProvider, createHelloAOProvider, createYouVersionProvider, fetchDisplay, listBibleVersions, resolveProvider, type BibleProvider } from "./providers";
import { aoLabProvider, createAOLabProvider } from "./providers/ao-lab";
import { createScriptureClient } from "./data";
import { stubAOLab } from "./test/ao-lab-fetch";
import { stubYouVersion } from "./test/youversion-fetch";

afterEach(async () => { vi.restoreAllMocks(); localStorage.clear(); await Effect.runPromise(helloaoProvider.effects.clearCache); });

// Small chapter with distinct boundary verses and formatting, not a second renderer.
function chapter() {
  stubAOLab(() => ({
    translation: { id: "test", name: "Test Bible", shortName: "TB", language: "heb", textDirection: "rtl", licenseNotice: "Required copyright notice", licenseUrl: "https://example.com/license", website: "https://example.com/owner" },
    book: { name: "John" },
    numberOfVerses: 4,
    chapter: { number: 3, content: [
      { type: "heading", content: ["First section"] },
      { type: "hebrew_subtitle", content: ["A psalm"] },
      { type: "verse", number: 1, content: ["Outside before"] },
      { type: "heading", content: ["Selected section"] },
      { type: "verse", number: 2, content: ["One and only", { noteId: 1 }, "Son", { text: "<script>alert(1)</script>", wordsOfJesus: true }] },
      { type: "line_break" },
      { type: "verse", number: 3, content: [{ text: "A poem", poem: 2 }, { noteId: 2 }, { text: "continues", poem: 2 }, { lineBreak: true }, "Last selected"] },
      { type: "heading", content: ["Outside heading"] },
      { type: "verse", number: 4, content: ["Outside after"] },
    ], footnotes: [{ noteId: 1, text: "<b>Or</b> unique" }] },
  }));
}

it("renders only the inclusive range, escaping text and preserving formatting, spacing, and attribution", async () => {
  chapter();
  expect(createHelloAOProvider).toBe(createAOLabProvider);
  expect(helloaoProvider).toBe(aoLabProvider);
  expect(resolveProvider({ provider: "helloao" })).toBe(aoLabProvider);
  const provider = resolveProvider({ provider: "ao-lab" });
  expect(provider.id).toBe("helloao");
  const display = await provider.getPassage("test", "JHN.3.2-3");
  const section = document.createElement("section");
  section.innerHTML = display.html;
  // The note button and its text are separate from Scripture, and the note text is escaped.
  const note = section.querySelector(".scripture-note")!;
  expect(note.previousSibling?.textContent?.trim()).toBe("One and only");
  expect(note.querySelector("button")?.getAttribute("aria-label")).toBe("Note for John 3:2");
  expect(note.querySelector("button")?.getAttribute("aria-expanded")).toBe("false");
  expect(note.querySelector(".scripture-note-text")?.textContent).toBe("<b>Or</b> unique");
  expect(note.querySelector("b")).toBeNull();
  note.remove();
  expect(section.textContent).toContain("One and only Son <script>alert(1)</script>");
  expect(section.querySelector("script")).toBeNull();
  expect([...section.querySelectorAll("sup")].map((n) => n.textContent)).toEqual(["2", "3"]);
  expect(section.querySelector("h3")?.textContent).toBe("Selected section");
  expect(section.textContent).not.toMatch(/Outside|A psalm/);
  expect(section.querySelector(".scripture-jesus")?.textContent).toBe("<script>alert(1)</script>");
  // A footnote does not split a poetry line, and prose after poetry starts its own line.
  expect(section.querySelector(".scripture-poetry")?.textContent).toBe("3 A poem continues");
  expect(section.querySelector(".scripture-poetry")?.nextSibling?.textContent).toBe("Last selected");
  expect(section.querySelectorAll(".scripture-break")).toHaveLength(1);
  expect(display.attribution).toBe("Required copyright notice · Translation website · Source: AO Lab Free Use Bible API");
  const attribution = document.createElement("p");
  attribution.innerHTML = display.attributionHtml!;
  expect(attribution.textContent).toBe(display.attribution);
  expect([...attribution.querySelectorAll("a")].map((a) => [a.textContent, a.href])).toEqual([
    ["Required copyright notice", "https://example.com/license"],
    ["Translation website", "https://example.com/owner"],
    ["AO Lab Free Use Bible API", "https://bible.helloao.org/docs/"],
  ]);
  expect(display.direction).toBe("rtl");
  expect(display.version).toEqual({ id: "test", abbreviation: "TB", title: "Test Bible" });
});

it("supports single verses and whole chapters without including the next section", async () => {
  chapter();
  const single = await helloaoProvider.getPassage("test", "JHN.3.3");
  expect(single.html).toContain("Last selected");
  expect(single.html).not.toMatch(/Outside|Selected section|One and only/);
  const whole = await helloaoProvider.getPassage("test", "JHN.3");
  // Headings and Psalm titles keep their chapter order.
  expect(whole.html.indexOf("First section")).toBeLessThan(whole.html.indexOf("A psalm"));
  expect(whole.html).toContain("Outside before");
  expect(whole.html).toContain("Outside after");
});

it("includes final verses when chapter numbering has gaps", async () => {
  stubAOLab(() => ({
    translation: { id: "test", name: "Test Bible", language: "eng", licenseUrl: "https://example.com/license" },
    book: { name: "John" },
    numberOfVerses: 2,
    chapter: { number: 3, content: [
      { type: "verse", number: 1, content: ["First verse"] },
      { type: "verse", number: 3, content: ["Final verse after a gap"] },
    ] },
  }));
  const whole = await helloaoProvider.getPassage("test", "JHN.3");
  const section = document.createElement("section");
  section.innerHTML = whole.html;
  expect([...section.querySelectorAll("sup")].map((verse) => verse.textContent)).toEqual(["1", "3"]);
  const single = await helloaoProvider.getPassage("test", "JHN.3.3");
  expect(single.html).toContain("Final verse after a gap");
  expect(single.html).not.toContain("First verse");
  await expect(helloaoProvider.getPassage("test", "JHN.3.2")).rejects.toThrow("not available");
  await expect(helloaoProvider.getPassage("test", "JHN.3.4")).rejects.toThrow("not available");
});

it("rejects cross-chapter and unavailable ranges rather than silently truncating them", async () => {
  chapter();
  await expect(helloaoProvider.getPassage("test", "JHN.3.2-4.1")).rejects.toThrow("cross chapters");
  await expect(helloaoProvider.getPassage("test", "JHN.3.3-6")).rejects.toThrow("not available");
});

it("requires a public app key and a numeric version only for YouVersion", async () => {
  await expect(createYouVersionProvider({}).getPassage("3034", "JHN.3.16")).rejects.toThrow("public app key");
  await expect(createYouVersionProvider({ yvpPublicAppKey: "test" }).getPassage("BSB", "JHN.3.16")).rejects.toThrow("positive YouVersion");
});

it("credits YouVersion without replacing the translation's copyright notice", async () => {
  stubYouVersion((path) => path.includes("/passages/")
    ? { id: "JHN.3.16", reference: "ヨハネによる福音書 3:16", content: "<p>Bible text</p>" }
    : { id: 3034, localized_abbreviation: "BSB", localized_title: "Berean Standard Bible", language_tag: "en", copyright: "Required translation copyright" });
  const display = await createYouVersionProvider({ yvpPublicAppKey: "test" }).getPassage("3034", "JHN.3.16");
  expect(display.reference).toBe("ヨハネによる福音書 3:16");
  expect(display.attribution).toBe("Required translation copyright · Source: YouVersion Platform");
  const attribution = document.createElement("p");
  attribution.innerHTML = display.attributionHtml!;
  expect(attribution.textContent).toBe(display.attribution);
  expect(attribution.querySelector("a")?.href).toBe("https://developers.youversion.com/");
});

it("reports Bible SDK as YouVersion's client and keeps the installation ID in this site's storage", async () => {
  const { version } = await import("../package.json");
  const requests = stubYouVersion(() => ({ data: [] }));
  const provider = createYouVersionProvider({ yvpPublicAppKey: "public key" });
  const client = createScriptureClient({ provider });
  await Promise.all([client.listBooks({ versionId: "3034" }), client.listBooks({ versionId: "111" })]);
  expect(requests).toHaveLength(2);
  const id = localStorage.getItem("x-yvp-installation-id");
  expect(id).toMatch(/\S{8,}/);
  for (const { headers } of requests) {
    expect(headers.get("x-yvp-app-key")).toBe("public key");
    expect(headers.get("x-yvp-sdk")).toBe(`BibleSDK=${version}`);
    expect(headers.get("x-yvp-installation-id")).toBe(id);
  }
  localStorage.clear();
  await client.listBooks({ versionId: "3034" });
  const next = localStorage.getItem("x-yvp-installation-id");
  expect(next).toBeTruthy();
  expect(next).not.toBe(id);
  expect(requests[2]!.headers.get("x-yvp-installation-id")).toBe(next);
});

it("reads the current installation ID and removes host defaults if storage fails", async () => {
  const requests = stubYouVersion(() => ({ data: [] }));
  const provider = createYouVersionProvider({ yvpPublicAppKey: "test" });
  const load = provider.effects.listBooks("3034").pipe(Effect.provideService(RequestInit, { headers: { "X-YVP-Installation-ID": "host" } }));
  localStorage.setItem("x-yvp-installation-id", "existing");
  await Effect.runPromise(load);
  localStorage.clear();
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Full"); });
  await Effect.runPromise(load);
  vi.spyOn(window, "localStorage", "get").mockImplementation(() => { throw new Error("Blocked"); });
  await Effect.runPromise(load);
  expect(requests.map(({ headers }) => headers.get("x-yvp-installation-id"))).toEqual(["existing", null, null]);
});

it("rechecks browser storage when retrying a YouVersion download", async () => {
  localStorage.setItem("x-yvp-installation-id", "initial");
  const requests = stubYouVersion(() => {
    if (requests.length > 1) return { data: [] };
    localStorage.setItem("x-yvp-installation-id", "replacement");
    return new Response(null, { status: 503 });
  });
  await createYouVersionProvider({ yvpPublicAppKey: "test" }).listVersions!();
  expect(requests.map(({ headers }) => headers.get("x-yvp-installation-id"))).toEqual(["initial", "replacement"]);
});

it("distinguishes a broken HTML response from missing DOM support", async () => {
  stubYouVersion((path) => path.includes("/passages/") ? { id: "JHN.3.16", reference: "John 3:16", content: "<p>Words</p>" }
    : { id: 3034, localized_title: "Test", localized_abbreviation: "T", language_tag: "en", copyright: "Notice" });
  vi.spyOn(DOMParser.prototype, "parseFromString").mockImplementation(() => { throw new Error("Parse failed"); });
  await expect(createYouVersionProvider({ yvpPublicAppKey: "test" }).getPassage("3034", "JHN.3.16")).rejects.toMatchObject({ code: "invalid_response" });
});

it("renders raw notes and existing anchors without joining words or exposing HTML", async () => {
  const content = '<p><span class="yv-v" v="16"></span>One<span class="yv-n f">A &amp; B</span>two<span class="yv-n f">C</span>,' +
    '<span data-verse-footnote-content="&lt;span class=fr&gt;3:17&lt;/span&gt;&lt;script&gt;bad&lt;/script&gt;D &amp;lt;tag&amp;gt;" data-verse-footnote="17"></span></p>';
  stubYouVersion((path) => path.includes("/passages/") ? { id: "JHN.3.16-17", reference: "John 3:16-17", content }
    : { id: 3034, localized_title: "Test", localized_abbreviation: "T", language_tag: "en", copyright: "Notice" });
  const root = document.createElement("div");
  root.innerHTML = (await createYouVersionProvider({ yvpPublicAppKey: "test" }).getPassage("3034", "JHN.3.16-17")).html;
  expect([...root.querySelectorAll(".scripture-note-text")].map(n => n.textContent)).toEqual(["A & B", "C", "D <tag>"]);
  expect(root.querySelector('[aria-label="Note for John 3:17"]')).not.toBeNull();
  expect(root.querySelector("[data-verse-footnote], script, tag")).toBeNull();
  root.querySelectorAll(".scripture-note").forEach(n => n.remove());
  expect(root.textContent).toBe("One two,");
});

it("sanitizes YouVersion HTML, marks its notes, and returns its scoped stylesheets", async () => {
  stubYouVersion((path) => path.includes("/passages/")
    ? { id: "JHN.3.16", reference: "John 3:16", content: '<div class="p"><span class="yv-v" v="16"></span><span class="yv-vlbl">16</span>For God<img src=x onerror="alert(1)"><script>alert(1)</script><span class="yv-n f"><span class="fr">3:16 </span><span class="ft">Or <i>unique</i></span></span> so loved.</div>' }
    : { id: 3034, localized_abbreviation: "BSB", localized_title: "Berean Standard Bible", language_tag: "en", copyright: "", promotional_content: "Promotional notice", books: ["JHN"], internal_only: "x" });
  const display = await createYouVersionProvider({ yvpPublicAppKey: "a&b", yvpApiHost: "api.example.test" }).getPassage("3034", "JHN.3.16");
  const root = document.createElement("div");
  root.innerHTML = display.html;
  expect(root.querySelector("script, img, [onerror]")).toBeNull();
  expect(root.querySelector('.yv-v[v="16"]')?.textContent).toContain("For God");
  expect(root.querySelector(".scripture-note-text")?.textContent).toBe("Or unique");
  expect(root.querySelector(".scripture-note-button")?.getAttribute("aria-label")).toBe("Note for John 3:16");
  expect(display.attribution).toBe("Promotional notice · Source: YouVersion Platform");
  expect(display.containerAttributes).toEqual({ "data-yv-sdk": "", "data-slot": "yv-bible-renderer" });
  expect(display.stylesheets?.map(({ href }) => href)).toEqual([
    "https://cdn.youversion.com/platform/1/bible.css",
    "https://api.example.test/v1/fonts/1/stylesheet?app_key=a%26b",
  ]);
  expect(display.yvpBibleVersion).toMatchObject({ books: ["JHN"] });
  expect(display.yvpBibleVersion).not.toHaveProperty("internal_only");
});

it("escapes license labels and never creates executable license links", async () => {
  const response = {
    translation: { id: "test", name: '<img src=x onerror="alert(1)">', language: "eng", licenseUrl: "javascript:alert(1)" },
    book: { name: "John" },
    numberOfVerses: 1, chapter: { number: 1, content: [{ type: "verse", number: 1, content: ["Text"] }] },
  };
  stubAOLab(() => response);
  const display = await helloaoProvider.getPassage("test", "JHN.1.1");
  const attribution = document.createElement("p");
  attribution.innerHTML = display.attributionHtml!;
  expect(attribution.querySelector("img")).toBeNull();
  expect(attribution.textContent).toContain(response.translation.name);
  expect([...attribution.querySelectorAll("a")].map((a) => a.href)).toEqual(["https://bible.helloao.org/docs/"]);
});

it("lists AO Lab IDs unchanged and normalizes language tags for filtering", async () => {
  stubAOLab(() => ({ translations: [
    { id: "ENGWEBP", shortName: "WEB", name: "World English Bible", language: "eng", languageEnglishName: "English" },
    { id: "spa_rv", shortName: "RV", name: "Reina Valera", language: "spa", languageEnglishName: "Spanish" },
  ] }));
  expect(await listBibleVersions()).toEqual([
    { id: "ENGWEBP", abbreviation: "WEB", title: "World English Bible", language: "en", languageName: "English" },
    { id: "spa_rv", abbreviation: "RV", title: "Reina Valera", language: "es", languageName: "Spanish" },
  ]);
});

it("includes every YouVersion catalog page with string IDs and rejects pagination cycles", async () => {
  const page = (id: number, next: string | null) => ({
    data: [{ id, localized_abbreviation: `V${id}`, localized_title: `Version ${id}`, language_tag: "en" }], next_page_token: next,
  });
  let repeat = false;
  const requests = stubYouVersion((_path, url) => repeat ? page(3034, "repeated") : url.searchParams.get("page_token") ? page(111, null) : page(3034, "page-two"));
  expect((await listBibleVersions({ provider: createYouVersionProvider({ yvpPublicAppKey: "test" }) })).map((v) => v.id)).toEqual(["3034", "111"]);
  expect(requests.map(({ url }) => url.search)).toEqual([
    "?language_ranges%5B%5D=*&page_size=99&fields%5B%5D=id&fields%5B%5D=localized_abbreviation&fields%5B%5D=localized_title&fields%5B%5D=language_tag",
    "?language_ranges%5B%5D=*&page_size=99&fields%5B%5D=id&fields%5B%5D=localized_abbreviation&fields%5B%5D=localized_title&fields%5B%5D=language_tag&page_token=page-two",
  ]);
  repeat = true;
  await expect(listBibleVersions({ provider: createYouVersionProvider({ yvpPublicAppKey: "test" }) })).rejects.toMatchObject({ code: "invalid_response" });
});

it("keeps catalogs scoped to provider identity and lets failed loads retry", async () => {
  let attempts = 0;
  const first: BibleProvider = { id: "custom", defaultVersionId: "a", getPassage: async () => { throw new Error("Unused"); },
    async listVersions() { if (++attempts === 1) throw new Error("Offline"); return [{ id: "a", title: "First", abbreviation: "F" }]; },
  };
  const second: BibleProvider = { ...first, async listVersions() { return [{ id: "b", title: "Second", abbreviation: "S" }]; } };
  await expect(listBibleVersions({ provider: first })).rejects.toMatchObject({ code: "network", cause: new Error("Offline") });
  expect((await listBibleVersions({ provider: first }))[0].id).toBe("a");
  expect((await listBibleVersions({ provider: second }))[0].id).toBe("b");
});

it("expires browser catalogs/displays and clears shared client discovery and displays by provider identity", async () => {
  let title = "First";
  const provider: BibleProvider = {
    id: "custom", defaultVersionId: "edition", cacheTimeToLive: "40 millis",
    async listVersions() { return [{ id: "edition", title, abbreviation: "TB" }]; },
    async getPassage() { return { html: title, version: { id: "edition", title, abbreviation: "TB" }, attribution: title }; },
  };
  const other = { ...provider, cacheTimeToLive: undefined };
  const first = createScriptureClient({ provider });
  const second = createScriptureClient({ provider });
  expect((await first.listVersions())[0].title).toBe("First");
  expect((await listBibleVersions({ provider }))[0].title).toBe("First");
  expect((await fetchDisplay(provider, "edition", "JHN.3.16")).html).toBe("First");
  await fetchDisplay(other, "edition", "JHN.3.16");
  title = "Updated";
  expect((await second.listVersions())[0].title).toBe("First");
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect((await listBibleVersions({ provider }))[0].title).toBe("Updated");
  expect((await fetchDisplay(provider, "edition", "JHN.3.16")).html).toBe("Updated");
  title = "After purge";
  await first.clearCache();
  expect((await second.listVersions())[0].title).toBe("After purge");
  expect((await fetchDisplay(provider, "edition", "JHN.3.16")).html).toBe("After purge");
  // Same provider ID does not make a different object part of this purge.
  expect((await fetchDisplay(other, "edition", "JHN.3.16")).html).toBe("First");
});

it("does not renew source expiry on hits, rejects stale replacements, and bypasses zero-TTL displays", async () => {
  let text = "Original";
  const expiresAt = Date.now() + 40;
  const provider: BibleProvider = {
    id: "deadline", defaultVersionId: "edition", cacheTimeToLive: "1 hour",
    async getPassage() { return { html: text, version: { id: "edition", title: "Test", abbreviation: "T" }, attribution: "Owner", cache: { expiresAt } }; },
  };
  expect((await fetchDisplay(provider, "edition", "JHN.3.16")).cache?.expiresAt).toBe(expiresAt);
  text = "Updated";
  expect((await fetchDisplay(provider, "edition", "JHN.3.16")).html).toBe("Original");
  await new Promise((resolve) => setTimeout(resolve, 50));
  await expect(fetchDisplay(provider, "edition", "JHN.3.16")).rejects.toMatchObject({ code: "invalid_response" });
  const uncached: BibleProvider = { ...provider, cacheTimeToLive: 0, async getPassage() {
    return { html: text, version: { id: "edition", title: "Test", abbreviation: "T" }, attribution: "Owner" };
  } };
  expect((await fetchDisplay(uncached, "edition", "JHN.3.16")).html).toBe("Updated");
  text = "Fresh again";
  expect((await fetchDisplay(uncached, "edition", "JHN.3.16")).html).toBe("Fresh again");
});

it.each([
  { ttl: undefined, native: false }, { ttl: 0, native: false },
  { ttl: undefined, native: true }, { ttl: 0, native: true },
])("does not return an in-flight display after a public purge (TTL $ttl, native $native)", async ({ ttl, native }) => {
  let finish!: (value: Awaited<ReturnType<BibleProvider["getPassage"]>>) => void;
  const getPassage = () => new Promise<Awaited<ReturnType<BibleProvider["getPassage"]>>>((resolve) => { finish = resolve; });
  const effects = { ...createAOLabProvider().effects, cacheTimeToLive: ttl, getPassageDisplay: () => Effect.promise(getPassage) };
  const provider: BibleProvider = { id: "pending", defaultVersionId: "edition", cacheTimeToLive: ttl, getPassage, ...(native ? { effects } : {}) };
  const pending = fetchDisplay(provider, "edition", "JHN.3.16");
  await vi.waitFor(() => expect(finish).toBeDefined());
  await createScriptureClient({ provider: native ? effects : provider }).clearCache();
  finish({ html: "Withdrawn", version: { id: "edition", title: "Test", abbreviation: "T" }, attribution: "Owner" });
  await expect(pending).rejects.toMatchObject({ code: "unavailable" });
});

it("rejects malformed browser catalogs without poisoning shared data discovery", async () => {
  let id = "";
  const provider: BibleProvider = {
    id: "catalog", defaultVersionId: "edition",
    async listVersions() { return [{ id, title: "Test", abbreviation: "T" }]; },
    async getPassage() { throw new Error("Unused"); },
  };
  await expect(listBibleVersions({ provider })).rejects.toMatchObject({ code: "invalid_response" });
  id = "corrected";
  expect((await createScriptureClient({ provider }).listVersions())[0].id).toBe("corrected");
});
