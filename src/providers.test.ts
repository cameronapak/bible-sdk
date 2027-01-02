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
function chapter(licenseNotice = "Required copyright notice") {
  stubAOLab(() => ({
    translation: { id: "test", name: "Test Bible", shortName: "TB", language: "heb", textDirection: "rtl", licenseNotice, licenseUrl: "https://example.com/license", website: "https://example.com/owner" },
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

it("keeps the AO Lab edition and license link when the notice contains only spaces", async () => {
  chapter("  ");
  const display = await aoLabProvider.getPassage("test", "JHN.3.2");
  expect(display.attribution).toContain("Test Bible. https://example.com/license");
  expect(display.credit?.editionHtml).toContain('href="https://example.com/license">Test Bible</a>');
});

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
  expect([...section.querySelectorAll("[data-scripture-passage-id]")].map((node) => [node.className, node.getAttribute("data-scripture-passage-id")]))
    .toEqual([["scripture-verse", "JHN.3.2"], ["scripture-verse", "JHN.3.3"]]);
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
  expect(display.attribution).toBe("Required copyright notice · Translation website · Source: Free Use Bible API");
  const attribution = document.createElement("p");
  attribution.innerHTML = display.attributionHtml!;
  expect(attribution.textContent).toBe(display.attribution);
  expect([...attribution.querySelectorAll("a")].map((a) => [a.textContent, a.href])).toEqual([
    ["Required copyright notice", "https://example.com/license"],
    ["Translation website", "https://example.com/owner"],
    ["Free Use Bible API", "https://bible.helloao.org/docs/"],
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
  expect(whole.html).toMatch(/First section[\s\S]*A psalm/);
  expect(whole.html).toContain("Outside before");
  expect(whole.html).toContain("Outside after");
});

// BSB's live shape: the superscription sits inside verse 1, marked descriptive and split by notes.
it("keeps a descriptive Psalm superscription once, apart from the heading and the verse text", async () => {
  stubAOLab(() => ({
    translation: { id: "BSB", name: "Berean Standard Bible", language: "eng", licenseUrl: "https://berean.bible/" },
    book: { name: "Psalms" },
    chapter: { number: 60, content: [
      { type: "heading", content: ["Victory with God"] },
      { type: "verse", number: 1, content: [
        { text: "For the choirmaster. A Miktam", descriptive: true }, { noteId: 1 }, { text: "of David.", descriptive: true },
        { lineBreak: true }, { text: "You have rejected us,", poem: 1 }, { text: "O God;", poem: 2 },
      ] },
      { type: "verse", number: 2, content: [{ text: "You have shaken the land", poem: 1 }, { text: "With stringed instruments.", descriptive: true }] },
    ], footnotes: [{ noteId: 1, text: "Perhaps a literary term" }] },
  }));
  const section = document.createElement("section");
  section.innerHTML = (await aoLabProvider.getPassage("BSB", "PSA.60.1-2")).html;
  const note = section.querySelector(".scripture-note");
  expect(note?.closest(".scripture-subtitle")).not.toBeNull();
  note!.remove();
  // One title per descriptive run, wherever it sits in the verse, and never a heading.
  expect([...section.querySelectorAll(".scripture-subtitle")].map((title) => [title.textContent, title.closest("[data-scripture-passage-id]")?.getAttribute("data-scripture-passage-id")]))
    .toEqual([["For the choirmaster. A Miktam of David.", "PSA.60.1"], ["With stringed instruments.", "PSA.60.2"]]);
  expect(section.querySelector(".scripture-heading")?.textContent).toBe("Victory with God");
  // The verse number starts the first Scripture line, after the title.
  expect([...section.querySelectorAll(".scripture-poetry")].map((line) => line.textContent))
    .toEqual(["1 You have rejected us,", "O God;", "2 You have shaken the land"]);
  expect((await aoLabProvider.getPassage("BSB", "PSA.60.2")).html).not.toContain("Miktam");
});

it("addresses repeated Scripture fragments but leaves empty and editorial slots unmarked", async () => {
  stubAOLab(() => ({
    translation: { id: "test", name: "Test Bible", language: "eng", licenseUrl: "https://example.com/license" },
    book: { name: "John" },
    chapter: { content: [
      { type: "verse", number: 0, content: ["Preface"] },
      { type: "verse", number: 1, content: ["First"] },
      { type: "verse", number: 1, content: [{ text: "continued", poem: 1 }] },
      { type: "verse", number: 2, content: [{ heading: "Editorial" }, { noteId: 1 }, " "] },
      { type: "verse", number: 3, content: [] },
    ] },
  }));
  const section = document.createElement("section");
  section.innerHTML = (await aoLabProvider.getPassage("test", "JHN.3")).html;
  expect([...section.querySelectorAll(".scripture-verse")].map((node) => node.getAttribute("data-scripture-passage-id")))
    .toEqual([null, "JHN.3.1", "JHN.3.1", null, null]);
  expect(section.textContent).toContain("Preface");
  expect(section.querySelector(".scripture-heading")?.textContent).toBe("Editorial");
});

it.each([52, 53])("rejects a truncated AO Lab chapter %i before caching it", async (truncated) => {
  let repaired = false;
  const paths = stubAOLab((path) => {
    const number = Number(path.split("/").at(-1)!.split(".")[0]);
    return {
      translation: { id: "BSB", name: "Test Bible", language: "eng", licenseUrl: "https://example.com/license" },
      book: { id: "ISA", name: "Isaiah" }, numberOfVerses: 15,
      chapter: { number, content: Array.from({ length: !repaired && number === truncated ? 13 : 15 }, (_, i) =>
        ({ type: "verse", number: i + 1, content: [`${number}:${i + 1}`] })) },
    };
  });
  const provider = createAOLabProvider();
  const client = createScriptureClient({ provider });
  const passageId = "ISA.52.13-54.1";
  await expect(client.getPassage({ passageId })).rejects.toMatchObject({ code: "invalid_response" });
  await expect(provider.getPassage("BSB", passageId)).rejects.toMatchObject({ code: "invalid_response" });
  repaired = true;
  expect((await client.getPassage({ passageId })).text).toContain(`${truncated}:15`);
  expect(paths.filter(path => path.endsWith(`/${truncated}.json`))).toHaveLength(3);
});

it("rejects an out-of-order AO Lab chapter even when the verse count matches", async () => {
  stubAOLab(() => ({
    translation: { id: "BSB", name: "Test Bible", language: "eng", licenseUrl: "https://example.com/license" }, book: { name: "Isaiah" },
    numberOfVerses: 3,
    chapter: { number: 52, content: [13, 15, 14].map(number => ({ type: "verse", number, content: [String(number)] })) },
  }));
  const provider = createAOLabProvider();
  await expect(provider.getPassage("BSB", "ISA.52")).rejects.toMatchObject({ code: "invalid_response" });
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

it("selects both Isaiah endpoints using edition numbering and keeps notes local to each chapter", async () => {
  const paths = stubAOLab((path) => {
    const number = path.endsWith("52.json") ? 52 : 53;
    return {
      translation: { id: "BSB", name: "Test Bible", language: "eng", licenseUrl: "https://example.com/license", licenseNotice: "Required" },
      book: { id: "ISA", name: "Isaiah" },
      chapter: { number, content: (number === 52 ? [12, 13, 15] : [2, 12, 13]).map((verse) => ({
        type: "verse", number: verse, content: [{ text: `${number}:${verse}`, poem: 1 }, { noteId: 1 }],
      })), footnotes: [{ noteId: 1, text: `Note ${number}` }] },
    };
  });
  const passageId = "ISA.52.13-53.12";
  const client = createScriptureClient({ provider: aoLabProvider });
  const data = await client.getPassage({ passageId, includeNotes: true });
  expect(data).toMatchObject({ passageId, requestedPassageId: passageId, reference: "Isaiah 52:13-53:12", text: "52:13\n52:15\n\n53:2\n53:12" });
  expect(data.notes?.[2]).toEqual({ passageId: "ISA.53.2", offset: 17, text: "Note 53" });
  expect(data.source.urls).toEqual(paths.map((path) => `https://bible.helloao.org/api${path}`));
  const display = await fetchDisplay(aoLabProvider, "BSB", passageId);
  expect(display.reference).toBe(data.reference);
  expect(display.attribution).toBe(data.attribution.text);
  expect(display.html.match(/scripture-poetry/g)).toHaveLength(4);
  expect(Array.from(display.html.matchAll(/data-scripture-passage-id="([^"]+)"/g), (match) => match[1]))
    .toEqual(["ISA.52.13", "ISA.52.15", "ISA.53.2", "ISA.53.12"]);
  expect(display.html).toContain("Note for Isaiah 53:2");
  expect(display.html).not.toMatch(/52:12|53:13|Required/);
  expect(paths).toEqual(["/BSB/ISA/52.json", "/BSB/ISA/53.json"]);
  await expect(client.getPassage({ passageId: "ISA.52.14-53.12" })).rejects.toMatchObject({ code: "unavailable" });
  await expect(client.getPassage({ passageId: "ISA.52.13-53.1" })).rejects.toMatchObject({ code: "unavailable" });
});

it("rejects mismatched chapters and unavailable ranges rather than silently truncating them", async () => {
  chapter();
  await expect(helloaoProvider.getPassage("test", "JHN.3.2-4.1")).rejects.toMatchObject({ code: "invalid_response" });
  await expect(helloaoProvider.getPassage("test", "JHN.3.3-6")).rejects.toThrow("not available");
});

it("requires a public app key and a numeric version only for YouVersion", async () => {
  await expect(createYouVersionProvider({}).getPassage("3034", "JHN.3.16")).rejects.toThrow("public app key");
  await expect(createYouVersionProvider({ yvpPublicAppKey: "test" }).getPassage("BSB", "JHN.3.16")).rejects.toThrow("positive YouVersion");
});

it("shows the publisher notice without adding a YouVersion brand link", async () => {
  stubYouVersion((path) => path.includes("/passages/")
    ? { id: "JHN.3.16", reference: "ヨハネによる福音書 3:16", content: "<p>Bible text</p>" }
    : { id: 3034, localized_abbreviation: "BSB", localized_title: "Berean Standard Bible", language_tag: "en", copyright: "Required translation copyright" });
  const display = await createYouVersionProvider({ yvpPublicAppKey: "test" }).getPassage("3034", "JHN.3.16");
  expect(display.reference).toBe("ヨハネによる福音書 3:16");
  expect(display.attribution).toBe("Required translation copyright");
  expect(display.credit).toBeUndefined();
  const attribution = document.createElement("p");
  attribution.innerHTML = display.attributionHtml!;
  expect(attribution.textContent).toBe(display.attribution);
  expect(attribution.querySelector("a")).toBeNull();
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

it.each(["empty", "missing", "404", "parser", "sanitized"])("verifies independent YouVersion text for %s HTML", async (failure) => {
  const text = "  First & <img src=x>\n\nSecond.";
  const requests = stubYouVersion((path, url) => {
    if (path.endsWith("/verses")) return { data: [{ id: "16" }] };
    if (!path.includes("/passages/")) return { id: 111, localized_title: "Test", localized_abbreviation: "T", language_tag: "en", copyright: "Notice" };
    const raw = { id: "JHN.3.16", reference: "John 3:16" };
    if (url.searchParams.get("format") === "text") return { ...raw, content: text };
    if (failure === "404") return new Response(null, { status: 404 });
    if (failure === "missing") return raw;
    return { ...raw, content: failure === "parser" ? '<p><span class="yv-v" v="16"></span>Words</p>' : failure === "sanitized" ? '<p><script>bad()</script></p>' : "  " };
  });
  if (failure === "parser") vi.spyOn(DOMParser.prototype, "parseFromString").mockImplementation(() => { throw new Error("Parse failed"); });
  const display = await createYouVersionProvider({ yvpPublicAppKey: "test" }).getPassage("111", "JHN.3.16");
  expect(display).toMatchObject({ plainTextFallback: true, attribution: "Notice", version: { id: "111" } });
  const root = document.createElement("section");
  root.innerHTML = display.html;
  expect(root.textContent).toBe(text);
  expect(root.querySelector("img")).toBeNull();
  expect(requests.every(({ url, headers }) => url.pathname.includes("/bibles/111") && headers.has("X-YVP-Sdk") && headers.get("X-YVP-App-Key") === "test")).toBe(true);
  expect(requests.filter(({ url }) => url.searchParams.get("format") === "text").map(({ url }) => url.pathname)).toEqual(["/v1/bibles/111/passages/JHN.3.16"]);
});

it("never recovers denied HTML or contradictory verse markers, even with a broken parser", async () => {
  let denied = true;
  const requests = stubYouVersion((path) => path.includes("/passages/")
    ? denied ? new Response(null, { status: 403 }) : { id: "JHN.3.16", reference: "John 3:16", content: '<body class="yv-n"><span class="yv-v" v="17"></span>Wrong verse' }
    : { id: 3034, localized_title: "Test", localized_abbreviation: "T", language_tag: "en", copyright: "Notice" });
  const provider = createYouVersionProvider({ yvpPublicAppKey: "test" });
  await expect(provider.getPassage("3034", "JHN.3.16")).rejects.toMatchObject({ code: "authentication" });
  denied = false;
  await expect(provider.getPassage("3034", "JHN.3.16")).rejects.toMatchObject({ code: "invalid_response" });
  vi.spyOn(DOMParser.prototype, "parseFromString").mockImplementation(() => { throw new Error("Parse failed"); });
  await expect(provider.getPassage("3034", "JHN.3.16")).rejects.toMatchObject({ code: "invalid_response" });
  expect(requests.some(({ url }) => url.searchParams.get("format") === "text")).toBe(false);
});

it("reads and displays a YouVersion book introduction with notes and endnotes", async () => {
  const requests = stubYouVersion((path, url) => {
    if (path === "/bibles/111/passages/GEN.INTRO") {
      if (url.searchParams.get("format") === "text") return { id: "GEN.INTRO1", reference: "Introduction to Genesis", content: "Intro body." };
      const heading = url.searchParams.get("include_headings") === "true" ? '<h1 class="yv-h">Welcome</h1>' : "";
      return { id: "GEN.INTRO1", reference: "Introduction to Genesis",
        content: `${heading}<p>Intro body.<span class="yv-n fe"><span class="fr">1 </span><span class="ft">Intro endnote</span></span></p>` };
    }
    return { id: 111, localized_title: "Test", localized_abbreviation: "T", language_tag: "en", copyright: "Notice" };
  });
  const provider = createYouVersionProvider({ yvpPublicAppKey: "test" });
  const client = createScriptureClient({ provider });
  expect(client.capabilities.introductions).toBe(true);
  const data = await client.getPassage({ versionId: "111", passageId: "GEN.INTRO", includeNotes: true });
  expect(data).toMatchObject({
    provider: "youversion", requestedPassageId: "GEN.INTRO", passageId: "GEN.INTRO",
    reference: "Introduction to Genesis", text: "Intro body.",
    notes: [{ passageId: "GEN.INTRO", offset: "Intro body.".length, text: "Intro endnote" }],
  });
  expect(data.notes?.[0]).toEqual({ passageId: "GEN.INTRO", offset: 11, text: "Intro endnote" });
  const display = await provider.getPassage("111", "GEN.INTRO");
  expect(display.reference).toBe("Introduction to Genesis");
  const root = document.createElement("section");
  root.innerHTML = display.html;
  expect(root.textContent).toContain("Welcome");
  expect(root.textContent).toContain("Intro body.");
  expect(root.querySelector(".scripture-note-text")?.textContent).toBe("Intro endnote");
  expect(requests.some(({ url }) => url.pathname.endsWith("/verses"))).toBe(false);
});

it("rejects a YouVersion introduction response from another book", async () => {
  stubYouVersion((path) => path === "/bibles/111/passages/GEN.INTRO"
    ? { id: "PSA.INTRO1", reference: "Introduction to Genesis", content: "Intro body." }
    : { id: 111, localized_title: "Test", localized_abbreviation: "T", language_tag: "en", copyright: "Notice" });
  const client = createScriptureClient({ provider: createYouVersionProvider({ yvpPublicAppKey: "test" }) });
  await expect(client.getPassage({ versionId: "111", passageId: "GEN.INTRO" })).rejects.toMatchObject({ code: "invalid_response" });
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
  expect(display.attribution).toBe("Promotional notice");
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
  const start = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(start);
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
  clock.mockReturnValue(start + 39);
  expect((await second.listVersions())[0].title).toBe("First");
  expect((await fetchDisplay(provider, "edition", "JHN.3.16")).html).toBe("First");
  clock.mockReturnValue(start + 40);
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
  const clock = vi.spyOn(Date, "now").mockReturnValue(expiresAt - 40);
  const provider: BibleProvider = {
    id: "deadline", defaultVersionId: "edition", cacheTimeToLive: "1 hour",
    async getPassage() { return { html: text, version: { id: "edition", title: "Test", abbreviation: "T" }, attribution: "Owner", cache: { expiresAt } }; },
  };
  expect((await fetchDisplay(provider, "edition", "JHN.3.16")).cache?.expiresAt).toBe(expiresAt);
  text = "Updated";
  clock.mockReturnValue(expiresAt - 1);
  expect((await fetchDisplay(provider, "edition", "JHN.3.16")).html).toBe("Original");
  clock.mockReturnValue(expiresAt);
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
