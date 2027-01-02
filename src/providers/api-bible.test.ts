import { afterEach, expect, vi } from "vitest";
import { it } from "@effect/vitest";
import { Effect, Fiber, Redacted, Tracer } from "effect";
import { HttpClient } from "effect/http";
import { createBibleClient } from "@americanbible/api-bible-sdk";
import { stubAOLab } from "../test/ao-lab-fetch";
import { TestClock } from "effect/testing";
import { createScriptureClient } from "../data.js";
import { createScriptureClient as createEffectClient, RequestPolicy, usageDecisions } from "../data-effect.js";
import { createApiBibleProvider, type ApiBibleClient } from "./api-bible.js";
import { fetchDisplayEffect } from "../providers.js";
import { apiBibleUsage } from "../usage.js";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const bible = {
  id: "edition", name: "Test Bible", abbreviation: "TB", language: { id: "heb", name: "Hebrew", scriptDirection: "rtl" },
  copyright: "Test copyright", info: '<p>Publisher <a href="https://example.com">information</a></p>',
};
const text = (value: string, verseId?: string) => ({ type: "text", text: value, attrs: { verseId } });
const para = (style: string, ...items: unknown[]) => ({ type: "tag", name: "para", attrs: { style }, items });
const content = (id: string, nodes: unknown[], verseCount?: number) => ({
  data: { id, bibleId: "edition", reference: "Test reference", copyright: "Passage copyright", content: nodes, verseCount },
  meta: { fumsToken: "invented-reporting-token" },
});
function setup(options: { copyrightUrl?: string } = {}) {
  const client = {
    bibles: { list: vi.fn(async () => ({ data: [bible] })), get: vi.fn(async () => ({ data: bible })) },
    books: { list: vi.fn(async () => ({ data: [{ id: "PSA", name: "Psalms" }] })) },
    chapters: {
      list: vi.fn(async () => ({ data: [{ id: "PSA.intro", number: "intro" }, { id: "PSA.3", number: "3" }] })),
      get: vi.fn<ApiBibleClient["chapters"]["get"]>(async () => content("PSA.3", [
        para("s1", text("Editorial")), para("r", text("Cross reference")),
        para("sp", text("Speaker label")), para("qa", text("Acrostic label", "PSA.3.1")),
        para("d", text("Scriptural superscription.")),
        para("q1", text("First ", "PSA.3.1"), { type: "tag", name: "char", attrs: { style: "it" }, items: [text("line.", "PSA.3.1")] }),
        para("q2", text("Second line.", "PSA.3.2")),
        para("p", text("Cl", "PSA.3.3"), { type: "tag", name: "note", items: [text("Footnote")] }, text("osed.", "PSA.3.3")),
      ])),
    },
    passages: { get: vi.fn<ApiBibleClient["passages"]["get"]>(async () => content("JHN.3.16-JHN.3.18", [para("p", text("Selected. ", "JHN.3.16"), text("Last.", "JHN.3.18"))])) },
  } satisfies ApiBibleClient;
  const provider = createApiBibleProvider({ client, defaultVersionId: "edition", ...options });
  return { upstream: client, provider, client: createScriptureClient({ provider }), native: createEffectClient({ provider }) };
}

it("keeps one native response and its FUMS token per cross-chapter data or display request", async () => {
  const { upstream, client, provider } = setup({ copyrightUrl: "/copyright" });
  const passageId = "ISA.52.13-53.12";
  const id = "ISA.52.13-ISA.53.12";
  const response = content(id, [para("q1", text("Start", "ISA.52.13-ISA.52.15")), para("q2", text("End", "ISA.53.1-ISA.53.12"))], 15);
  upstream.passages.get.mockResolvedValueOnce(response).mockResolvedValueOnce({
    data: { ...response.data, content: '<p class="q1"><span data-verse-id="ISA.52.13-ISA.52.15">Start</span></p><p class="q2"><span data-verse-id="ISA.53.1-ISA.53.12">End</span></p>' },
    meta: { fumsToken: "display-token" },
  });
  expect(await client.getPassage({ passageId })).toMatchObject({ passageId, text: "Start\nEnd", reporting: { token: "invented-reporting-token" } });
  expect(await Effect.runPromise(provider.getPassageDisplay("edition", passageId))).toMatchObject({ html: expect.stringContaining('class="q2"'), reporting: { token: "display-token" } });
  expect(upstream.passages.get.mock.calls.map((args) => args[1])).toEqual([id, id]);
  expect(upstream.chapters.get).not.toHaveBeenCalled();
  upstream.passages.get.mockResolvedValueOnce(content(id, [para("p", text("Start", "ISA.52.13"), text("End", "ISA.53.12"))], 15));
  await expect(client.getPassage({ passageId })).rejects.toMatchObject({ code: "unavailable" });
  upstream.passages.get.mockResolvedValueOnce(content("ISA.52.13-ISA.54.1", [para("p", text("Start", "ISA.52.13"), text("End", "ISA.54.1"))]));
  await expect(client.getPassage({ passageId: "ISA.52.13-54.1" })).rejects.toMatchObject({ code: "unavailable" });
  upstream.passages.get.mockResolvedValueOnce(content(id, [para("p", text("Start", "ISA.52.13"), text("Short", "ISA.53.11"))]));
  await expect(client.getPassage({ passageId })).rejects.toMatchObject({ code: "unavailable" });
});

it.each(["json", "html"])("accepts adjacent fragments but rejects returning to a previous chapter in %s", async (format) => {
  const { upstream, provider, client } = setup({ copyrightUrl: "/copyright" });
  const passageId = "ISA.52.15-53.1";
  const load = (ids: string[]) => {
    const response = content("ISA.52.15-ISA.53.1", [para("p", ...ids.map(id => text("Part", id)))], 2);
    upstream.passages.get.mockResolvedValueOnce(format === "json" ? response : {
      ...response, data: { ...response.data, content: ids.map(id => `<span data-verse-id="${id}">Part</span>`).join("") },
    });
    return format === "json" ? client.getPassage({ passageId }) : Effect.runPromise(provider.getPassageDisplay("edition", passageId));
  };
  await expect(load(["ISA.52.15", "ISA.53.1", "ISA.52.15"])).rejects.toMatchObject({ code: "invalid_response" });
  await expect(load(["ISA.52.15", "ISA.52.15", "ISA.53.1"])).resolves.toBeDefined();
});

it("rejects conflicting nested Scripture spans but allows nested formatting for the same verse", async () => {
  const { upstream, provider } = setup({ copyrightUrl: "/copyright" });
  const load = (nested: string, end: string) => {
    const response = content("ISA.52.15-ISA.53.1", [], 2);
    const html = `<span data-verse-id="ISA.52.15">A<em><span data-verse-id="${nested}">B</span></em>C</span>${end}`;
    upstream.passages.get.mockResolvedValueOnce({ ...response, data: { ...response.data, content: html } });
    return Effect.runPromise(provider.getPassageDisplay("edition", "ISA.52.15-53.1"));
  };
  await expect(load("ISA.53.1", "")).rejects.toMatchObject({ code: "invalid_response" });
  await expect(load("ISA.52.15", '<span data-verse-id="ISA.53.1">D</span>')).resolves.toBeDefined();
});

it.each(["json", "html"])("rejects endpoint-only cross-chapter %s without a verse count", async (format) => {
  const { upstream, provider, client } = setup({ copyrightUrl: "/copyright" });
  const passageId = "ISA.52.13-53.12";
  const response = content("ISA.52.13-ISA.53.12", [para("p", text("Start", "ISA.52.13"), text("End", "ISA.53.12"))]);
  upstream.passages.get.mockResolvedValueOnce(format === "json" ? response : {
    ...response, data: { ...response.data, content: '<p><span data-verse-id="ISA.52.13">Start</span><span data-verse-id="ISA.53.12">End</span></p>' },
  });
  const result = format === "json" ? client.getPassage({ passageId }) : Effect.runPromise(provider.getPassageDisplay("edition", passageId));
  await expect(result).rejects.toMatchObject({ code: "unavailable" });
});

it("keeps API.Bible publisher restrictions and safe links from both metadata fields", async () => {
  const { upstream, client, native } = setup();
  upstream.bibles.get.mockResolvedValueOnce({ data: { ...bible,
    copyright: '<a href="https://example.org/license">Publisher</a>',
    info: 'No commercial use. <a href="https://example.org/info">Details</a><script>bad()</script><a href="https://owner@other.example">test</a>',
  } });
  const usage = await client.getUsage();
  expect(usage.commercial.status).toBe("unknown");
  expect(usage.commercial.reason).toContain("Publisher No commercial use. Details");
  expect(usage.commercial.reason).not.toMatch(/bad\(\)|<a|other.example/);
  expect(usage.attribution).toContain("Publisher No commercial use. Details");
  expect(usage.attribution).not.toMatch(/bad\(\)|<a/);
  expect(usage.sources.map(s => s.url).filter(url => url.includes("example"))).toEqual(["https://example.org/license", "https://example.org/info"]);
  expect(usage.offline.reason).toMatch(/immediately.*permanently delete/);
  expect(await Effect.runPromise(native.getUsage())).toEqual(usage);
  expect(upstream.bibles.get).toHaveBeenCalledOnce();
  expect(upstream.chapters.get).not.toHaveBeenCalled();
  expect(upstream.passages.get).not.toHaveBeenCalled();
});

it.each([
  ["Publisher", "No commercial use.", "Publisher No commercial use."],
  ["No commercial use.", "", "No commercial use."],
  ["Publisher", "Commercial use allowed with written approval.", "Publisher Commercial use allowed with written approval."],
  ["<script>bad()</script>", "", "No readable notice available."],
])("requires review of unverified edition terms: %s %s", async (copyright, info, evidence) => {
  const { upstream, client, native } = setup();
  upstream.bibles.get.mockResolvedValueOnce({ data: { ...bible, copyright, info } });
  const usage = await Effect.runPromise(native.getUsage());
  expect(usage.commercial.status).toBe("unknown");
  expect(usage.commercial.reason).toContain("Starter is noncommercial");
  expect(usage.commercial.reason).toContain("Pro Commercial");
  expect(usage.sources.some(({ url }) => url.endsWith("/384-understanding-commercial-use"))).toBe(true);
  expect(usage.commercial.reason).toContain(`Edition notice: ${evidence}`);
  expect(await client.getUsage()).toEqual(usage);
  expect(upstream.bibles.get).toHaveBeenCalledOnce();
  expect(upstream.chapters.get).not.toHaveBeenCalled();
  expect(upstream.passages.get).not.toHaveBeenCalled();
});

it("keeps the credential-free API.Bible preview scoped to plan conditions", () => {
  expect(apiBibleUsage().commercial).toMatchObject({ status: "conditional", reason: expect.stringContaining("Starter is noncommercial") });
});

it("separates contractual refresh and reporting from display deadlines without fetching text", async () => {
  const { client, native, upstream } = setup();
  const usage = await client.getUsage();
  expect(usage).toMatchObject({ cache: { refreshWithinDays: 30 }, reporting: { kind: "api-bible-fums" },
    ai: { training: { status: "conflicting" } }, attribution: expect.stringContaining("Test copyright") });
  expect(usage.cache).not.toHaveProperty("expiresAt");
  const checks = usageDecisions(usage);
  expect(checks["ai.training"].sources.map(s => s.label)).toEqual(["Terms", "AI FAQ", "Publisher"]);
  expect(checks.cache.refreshWithinDays).toBe(30);
  expect(checks.cache.sources.map(s => s.label)).toEqual(["Terms", "Caching", "SDK cache guidance", "Publisher"]);
  expect(usage.redistribution).toMatchObject({ status: "conditional", reason: expect.stringContaining("written approval") });
  expect(usage.cache.reason).toMatch(/Terms require [^.]*within 30 days/);
  expect(usage.cache.reason).toContain("recommends 14 days or less");
  expect(usage.cache.reason).toMatch(/SDK advises [^.]*fewer than 500 consecutive verses per translation/);
  expect(usage.cache.reason).toContain("passage response is capped at 200 verses");
  expect(usage.sources.some(({ url }) => url.endsWith("/skills/api-bible/references/errors-and-quotas.md#caching"))).toBe(true);
  expect(await Effect.runPromise(native.getUsage())).toEqual(usage);
  expect(upstream.bibles.get).toHaveBeenCalledOnce();
  expect(upstream.chapters.get).not.toHaveBeenCalled();
  expect(upstream.passages.get).not.toHaveBeenCalled();
});

it("discovers provider-specific editions and numbered chapters through both data clients", async () => {
  const { client, native } = setup();
  expect(await client.listVersions()).toEqual([{ id: "edition", title: "Test Bible", abbreviation: "TB", language: "he", languageName: "Hebrew" }]);
  expect(await client.listBooks()).toEqual([{ id: "PSA", title: "Psalms" }]);
  expect(await Effect.runPromise(native.listChapters({ bookId: "PSA" }))).toEqual([
    { passageId: "PSA.INTRO", kind: "intro" }, { passageId: "PSA.3", number: 3 },
  ]);
});

it("lists and reads book introductions with notes and reporting", async () => {
  const { upstream, client, native, provider } = setup({ copyrightUrl: "/copyright" });
  expect(client.capabilities.introductions).toBe(true);
  expect(await Effect.runPromise(native.listChapters({ bookId: "PSA" }))).toEqual([
    { passageId: "PSA.INTRO", kind: "intro" }, { passageId: "PSA.3", number: 3 },
  ]);
  expect(upstream.chapters.list).toHaveBeenCalledOnce();
  const intro = content("PSA.intro", [
    para("ip", text("Intro body.")),
    { type: "tag", name: "para", attrs: { style: "p" }, items: [
      text("More intro."), { type: "tag", name: "note", attrs: { style: "f" }, items: [text("Intro note")] },
    ] },
  ]);
  intro.data.reference = "Introduction to Psalms";
  upstream.chapters.get.mockResolvedValueOnce(intro);
  const data = await client.getPassage({ passageId: "PSA.INTRO", includeNotes: true });
  expect(data).toMatchObject({
    provider: "api-bible", requestedPassageId: "PSA.INTRO", passageId: "PSA.INTRO",
    reference: "Introduction to Psalms", text: "Intro body.\n\nMore intro.",
    notes: [{ passageId: "PSA.INTRO", offset: 24, text: "Intro note" }],
    reporting: { token: "invented-reporting-token" },
  });
  expect(upstream.chapters.get).toHaveBeenLastCalledWith("edition", "PSA.intro", expect.objectContaining({ contentType: "json" }), expect.any(AbortSignal));
  const html = '<div class="ip">Intro body.<span class="f">Intro note</span></div>';
  upstream.chapters.get.mockResolvedValueOnce({ data: { ...intro.data, content: html }, meta: { fumsToken: "display-token" } });
  const display = await Effect.runPromise(provider.getPassageDisplay("edition", "PSA.INTRO"));
  expect(display).toMatchObject({ reference: "Introduction to Psalms", reporting: { token: "display-token" } });
  expect(display.html).toContain("Intro body.");
  expect(display.html).toContain('class="scripture-note-text"');
  expect(display.html).toContain(">Intro note<");
  expect(upstream.passages.get).not.toHaveBeenCalled();
});

it("preserves superscriptions, poetry, publisher notices and FUMS through the shared passage schema", async () => {
  const { client, native } = setup();
  const passage = await client.getPassage({ passageId: "PSA.3" });
  expect(passage.text).toBe("Scriptural superscription.\n\nFirst line.\nSecond line.\nClosed.");
  expect(passage).toMatchObject({
    numbering: "unknown", publisher: { copyrightHtml: "Test copyright", infoHtml: bible.info },
    reporting: { kind: "api-bible-fums", token: "invented-reporting-token" },
    attribution: { text: "Passage copyright · TB · Source: API.Bible", urls: expect.arrayContaining(["https://api.bible/"]) },
    display: { direction: "rtl", language: "he" }, cache: { expiresAt: expect.any(Number) },
  });
  expect(passage.instructions).toEqual(expect.arrayContaining([
    expect.objectContaining({ code: "api-bible-fums", level: "required" }),
    expect.objectContaining({ code: "api-bible-usage", level: "required", text: expect.stringContaining("Pro Commercial") }),
  ]));
  expect(await Effect.runPromise(native.getPassage({ passageId: "PSA.3" }))).toEqual(passage);
});

it("opts into a reference calendar without losing daily passage reporting or publisher obligations", async () => {
  const { client } = setup();
  expect(client.capabilities.verseOfTheDay).toBe(false);
  await expect(client.getVerseOfTheDay({ date: "2026-12-25" })).rejects.toMatchObject({ code: "unsupported" });
  stubAOLab(() => ({ verses: [{ book: "JHN", chapter: 3, verse: 16, endVerse: 18, categories: [] }] }));
  const daily = await client.getVerseOfTheDay({ calendarSource: "ao-lab", date: "2026-12-25" });
  expect(daily.calendarSource.provider).toBe("helloao");
  expect(daily.passage).toMatchObject({
    provider: "api-bible", passageId: "JHN.3.16-18", text: "Selected. Last.",
    publisher: { copyrightHtml: "Test copyright", infoHtml: bible.info },
    reporting: { kind: "api-bible-fums", token: "invented-reporting-token" },
    cache: { expiresAt: expect.any(Number) },
  });
  const usage = await client.getUsage();
  expect(daily.passage.instructions).toEqual(expect.arrayContaining([
    expect.objectContaining({ code: "api-bible-fums", level: "required" }),
    expect.objectContaining({ code: "api-bible-cache", level: "required", text: expect.stringContaining(usage.cache.reason) }),
  ]));
});

it("expands compact ranges and rejects incomplete coverage even when the resolved ID claims success", async () => {
  const { client, upstream } = setup();
  // Make success depend on sending the actual API.Bible range and render flags.
  upstream.passages.get.mockImplementation(async (...args: unknown[]) => {
    const [, id, params] = args;
    if (id !== "JHN.3.16-JHN.3.18" || !(params as { includeTitles: boolean }).includeTitles) throw { statusCode: 400 };
    return content(String(id), [para("p", text("Selected. ", "JHN.3.16"), text("Last.", "JHN.3.18"))]);
  });
  expect((await client.getPassage({ passageId: "JHN.3.16-18" })).text).toBe("Selected. Last.");
  upstream.passages.get.mockResolvedValue(content("JHN.3.16-JHN.3.18", [para("p", text("Truncated.", "JHN.3.16"))]));
  await expect(client.getPassage({ passageId: "JHN.3.16-18" })).rejects.toMatchObject({ code: "unavailable" });
  upstream.passages.get.mockResolvedValue(content("JHN.3.16", [para("p", text("One verse.", "JHN.3.16"))]));
  expect((await client.getPassage({ passageId: "JHN.3.16" })).text).toBe("One verse.");
  expect((await client.getPassage({ passageId: "JHN.3.16-16" })).passageId).toBe("JHN.3.16");
  await expect(client.getPassage({ passageId: "JHN.3.18-16" })).rejects.toMatchObject({ code: "invalid_reference" });
});

it("accepts a resolved range only when the verse markers confirm the expansion", async () => {
  const { client, upstream, provider } = setup({ copyrightUrl: "/copyright" });
  const id = "JHN.4.6-JHN.4.8";
  const response = content(id, [para("p", text("Combined", id))], 1);
  upstream.passages.get.mockResolvedValueOnce(response).mockResolvedValueOnce({
    ...response, data: { ...response.data, content: `<span data-verse-id="${id}">Combined</span>` },
  });
  expect(await client.getPassage({ passageId: "JHN.4.7" })).toMatchObject({
    requestedPassageId: "JHN.4.7", passageId: "JHN.4.6-8", text: "Combined",
  });
  expect((await Effect.runPromise(provider.getPassageDisplay("edition", "JHN.4.7"))).html).toContain(id);
  upstream.passages.get.mockResolvedValueOnce(content(id, [para("p", text("Extra", "JHN.4.6"), text("Requested", "JHN.4.7"), text("Extra", "JHN.4.8"))], 3));
  await expect(client.getPassage({ passageId: "JHN.4.7" })).rejects.toMatchObject({ code: "invalid_response" });
  upstream.passages.get.mockResolvedValueOnce(response);
  await expect(client.getPassage({ passageId: "JHN.4.9" })).rejects.toMatchObject({ code: "invalid_response" });
});

it.each(["json", "html"])("checks supplied single-chapter %s counts without filling numbering gaps", async (format) => {
  const { client, upstream, provider } = setup({ copyrightUrl: "/copyright" });
  const ids = ["PSA.3.1-3", "PSA.3.1-3", "PSA.3.5"];
  for (const passageId of ["PSA.3", "PSA.3.1-5"]) {
    const endpoint = passageId === "PSA.3" ? upstream.chapters : upstream.passages;
    const load = (count?: number) => {
      const response = content(passageId, [para("p", ...ids.map(id => text("Part", id)))], count);
      endpoint.get.mockResolvedValueOnce(format === "json" ? response : {
        ...response, data: { ...response.data, content: ids.map(id => `<span data-verse-id="${id}">Part</span>`).join("") },
      });
      return format === "json" ? client.getPassage({ passageId }) : Effect.runPromise(provider.getPassageDisplay("edition", passageId));
    };
    await expect(load()).resolves.toBeDefined();
    await expect(load(2)).resolves.toBeDefined();
    await expect(load(4)).resolves.toBeDefined();
    await expect(load(3)).rejects.toMatchObject({ code: "unavailable" });
    await expect(load(5)).rejects.toMatchObject({ code: "unavailable" });
  }
});

it("checks cross-chapter counts against distinct records when the edition combines verses", async () => {
  const { client, upstream } = setup();
  const nodes = [para("p", text("A", "JHN.3.36")), para("p", text("B", "JHN.4.1-JHN.4.2"), text("C", "JHN.4.1-JHN.4.2"), text("D", "JHN.4.3"))];
  const passageId = "JHN.3.36-4.3";
  upstream.passages.get.mockResolvedValueOnce(content("JHN.3.36-JHN.4.3", nodes, 3))
    .mockResolvedValueOnce(content("JHN.3.36-JHN.4.3", nodes, 2));
  expect((await client.getPassage({ passageId })).text).toBe("A\n\nBCD");
  await expect(client.getPassage({ passageId })).rejects.toMatchObject({ code: "unavailable" });
});

it("keeps a note-only verse at its own marker without treating the note as Scripture", async () => {
  const { client, upstream } = setup();
  const passageId = "MAT.17.21";
  const marker = { type: "tag", name: "verse", attrs: { style: "v", sid: "MAT 17:21", number: "21" }, items: [text("21")] };
  const note = { type: "tag", name: "note", attrs: { style: "f", verseId: passageId }, items: [text("Publisher note")] };
  upstream.passages.get.mockImplementation(async (_, id, params) => content(id, [para("p",
    ...(params.includeVerseNumbers ? [marker] : []), ...(params.includeNotes ? [note] : []))], 1));
  expect((await client.getPassage({ passageId })).text).toBe("");
  expect(await client.getPassage({ passageId, includeNotes: true })).toMatchObject({
    text: "", notes: [{ passageId, offset: 0, text: "Publisher note" }],
  });
  upstream.passages.get.mockResolvedValueOnce(content(passageId, [para("p", note)], 1));
  await expect(client.getPassage({ passageId, includeNotes: true })).rejects.toMatchObject({ code: "unavailable" });
});

it("accepts grouped verse coverage and exactly 200 verses without assuming truncation", async () => {
  const { client, upstream } = setup();
  upstream.passages.get.mockResolvedValue(content("JHN.3.16-JHN.3.18", [para("p", text("Grouped verses.", "JHN.3.16-JHN.3.18"))]));
  expect((await client.getPassage({ passageId: "JHN.3.16-18" })).text).toBe("Grouped verses.");
  upstream.passages.get.mockResolvedValue(content("TST.1.1-TST.1.200", [
    para("p", ...Array.from({ length: 200 }, (_, n) => text(`Verse ${n + 1}. `, `TST.1.${n + 1}`))),
  ], 200));
  const passage = await client.getPassage({ passageId: "TST.1.1-200" });
  expect(passage.text).toBe(Array.from({ length: 200 }, (_, n) => `Verse ${n + 1}.`).join(" "));
});

it("accepts 16 chapters or exactly 200 verses but fails a shortened HTTP 200 without splitting FUMS", async () => {
  const { client, upstream } = setup();
  const range = (start: number, counts: number[]) => content(`PSA.${start}.1-PSA.${start + counts.length - 1}.${counts.at(-1)}`,
    counts.map((count, i) => para("q1", text(`Chapter ${start + i}`, `PSA.${start + i}.1-${count}`))), counts.reduce((sum, n) => sum + n, 0));
  const full = range(119, [176, 7, 8, 9]);
  upstream.passages.get.mockResolvedValueOnce(range(120, [7, 8, 9, 4, 8, 5, 6, 5, 6, 8, 8, 3, 18, 3, 3, 21])).mockResolvedValue(full);
  expect((await client.getPassage({ passageId: "PSA.120.1-135.21" })).text).toContain("Chapter 135");
  expect((await client.getPassage({ passageId: "PSA.119.1-122.9" })).reporting?.token).toBe("invented-reporting-token");
  await expect(client.getPassage({ passageId: "PSA.119.1-123.1" })).rejects.toMatchObject({ code: "invalid_response" });
  expect(upstream.passages.get).toHaveBeenCalledTimes(3);
  expect(upstream.chapters.get).not.toHaveBeenCalled();
});

it("rejects missing reporting data, string content and missing copyright instead of discarding obligations", async () => {
  const { client, upstream } = setup();
  const chapter = content("PSA.3", [para("p", text("First", "PSA.3.1"))]);
  for (const response of [
    { ...chapter, meta: {} },
    { ...chapter, data: { ...chapter.data, content: "Unexpected HTML" } },
  ]) {
    upstream.chapters.get.mockResolvedValueOnce(response);
    const error = await client.getPassage({ passageId: "PSA.3" }).catch((error) => error);
    expect(error).toMatchObject({ code: "invalid_response" });
    expect(error.cause).toBeUndefined();
  }
  await client.clearCache();
  upstream.bibles.get.mockResolvedValue({ data: { ...bible, copyright: "" } });
  await expect(client.getPassage({ passageId: "PSA.3" })).rejects.toMatchObject({ code: "invalid_response" });
  expect(upstream.chapters.get).toHaveBeenCalledTimes(2);
});

it.effect("expires outer discovery and publisher caches, and exposes the earliest refresh deadline", () => Effect.gen(function*() {
  const { native, upstream } = setup();
  const initial = yield* native.getPassage({ passageId: "PSA.3" });
  yield* native.listVersions();
  yield* native.listBooks();
  yield* native.listChapters({ bookId: "PSA" });
  upstream.bibles.list.mockResolvedValue({ data: [{ ...bible, name: "Updated edition" }] });
  upstream.bibles.get.mockResolvedValue({ data: { ...bible, copyright: "Updated copyright" } });
  upstream.books.list.mockResolvedValue({ data: [{ id: "JHN", name: "John" }] });
  upstream.chapters.list.mockResolvedValue({ data: [{ id: "PSA.4", number: "4" }] });
  yield* TestClock.adjust("13 days");
  expect((yield* native.listVersions())[0].title).toBe("Test Bible");
  expect((yield* native.getPassage({ passageId: "PSA.3" })).cache).toEqual(initial.cache);
  yield* TestClock.adjust("1 day");
  expect((yield* native.listVersions())[0].title).toBe("Updated edition");
  expect(yield* native.listBooks()).toEqual([{ id: "JHN", title: "John" }]);
  expect(yield* native.listChapters({ bookId: "PSA" })).toEqual([{ passageId: "PSA.4", number: 4 }]);
  const refreshed = yield* native.getPassage({ passageId: "PSA.3" });
  expect(refreshed.publisher?.copyrightHtml).toBe("Updated copyright");
  expect(refreshed.cache!.expiresAt - initial.cache!.expiresAt).toBe(14 * 24 * 60 * 60 * 1000);
}));

it.effect("classifies SDK statusCode failures without retaining private diagnostics", () => Effect.gen(function*() {
  const { native, upstream } = setup();
  for (const [statusCode, code] of [[401, "authentication"], [403, "authentication"], [404, "unavailable"], [429, "rate_limit"], [503, "network"]] as const) {
    upstream.books.list.mockRejectedValue({ statusCode, message: "secret-credential", body: "secret-credential", cause: new Error("secret-credential") });
    const error = yield* Effect.flip(native.listBooks().pipe(Effect.provideService(RequestPolicy, { timeout: "1 second", retries: 0 })));
    expect(error).toMatchObject({ code });
    expect(error.cause).toBeUndefined();
    expect(JSON.stringify(error)).not.toContain("secret-credential");
  }
}));

it("distinguishes documented 403 messages, keeps 429 retries and does not retry an exhausted quota", async () => {
  const { native, upstream } = setup();
  const policy = Effect.provideService(RequestPolicy, { timeout: "1 second", retries: 2 });
  const quota = "API.Bible quota exceeded. Requests fail until the quota resets or the plan changes.";
  for (const [statusCode, upstreamMessage, code, message, calls] of [
    [403, "You are not authorized to access that bible", "unavailable", "API.Bible refused this Bible: the ID is unknown or not licensed for this key.", 1],
    [403, "You are not authorized to access that bible (secret-diagnostic)", "unavailable", "API.Bible refused this Bible: the ID is unknown or not licensed for this key.", 1],
    [403, "Daily limit exceeded", "rate_limit", quota, 1],
    [403, "Monthly limit exceeded", "rate_limit", quota, 1],
    [403, "Monthly limit exceeded. secret-diagnostic", "rate_limit", quota, 1],
    [403, "Monthly overage limit exceeded for secret-diagnostic", "rate_limit", quota, 1],
    [403, "Invalid API key: secret-diagnostic", "authentication", "API.Bible rejected the API key.", 1],
    [403, "Application is suspended. secret-diagnostic", "authentication", "API.Bible application is not active.", 1],
    [403, "Forbidden: secret-diagnostic", "authentication", "API.Bible request failed (authentication).", 1],
    [401, "You are not authorized to access that bible", "authentication", "API.Bible request failed (authentication).", 1],
    [429, "Daily limit exceeded", "rate_limit", "API.Bible request failed (rate_limit).", 3],
  ] as const) {
    upstream.books.list.mockReset().mockRejectedValue({ name: "AuthError", statusCode, message: upstreamMessage, body: "secret-diagnostic", cause: new Error("secret-diagnostic") });
    const error = await Effect.runPromise(Effect.flip(native.listBooks().pipe(policy)));
    expect([upstreamMessage, error.code, error.message, error.cause]).toEqual([upstreamMessage, code, message, undefined]);
    expect([upstreamMessage, upstream.books.list.mock.calls.length]).toEqual([upstreamMessage, calls]);
    expect(JSON.stringify(error)).not.toContain("secret-diagnostic");
  }
});

it("does not retry failures the official SDK treats as final, and still retries transient ones", async () => {
  const policy = Effect.provideService(RequestPolicy, { timeout: "2 seconds", retries: 2 });
  const json = { "content-type": "application/json" };
  for (const [label, respond, code, calls] of [
    ["redirect", () => new Response(null, { status: 302, headers: { location: "https://elsewhere.example/" } }), "invalid_response", 1],
    ["HTML 200", () => new Response("<html></html>", { headers: { "content-type": "text/html" } }), "invalid_response", 1],
    ["empty 200", () => new Response("", { headers: json }), "invalid_response", 1],
    ["oversized 200", () => new Response("{}", { headers: { ...json, "content-length": String(11 * 1024 * 1024) } }), "invalid_response", 1],
    ["oversized 500", () => new Response("{}", { status: 500, headers: { ...json, "content-length": String(11 * 1024 * 1024) } }), "invalid_response", 1],
    ["oversized 429", () => new Response("{}", { status: 429, headers: { ...json, "content-length": String(11 * 1024 * 1024) } }), "invalid_response", 1],
    ["405", () => new Response("{}", { status: 405, headers: json }), "unavailable", 1],
    ["500", () => new Response("{}", { status: 500, headers: json }), "network", 3],
    ["429", () => new Response("{}", { status: 429, headers: json }), "rate_limit", 3],
    ["transport", () => Promise.reject(new TypeError("fetch failed")), "network", 3],
  ] as const) {
    const fetch = vi.fn(async () => respond());
    const client = createBibleClient({ apiKey: "invented-key", retry: { maxAttempts: 1 }, fetch });
    const error = await Effect.runPromise(Effect.flip(createEffectClient({ provider: createApiBibleProvider({ client, defaultVersionId: "edition" }) }).listBooks().pipe(policy)));
    expect([label, error.code, error.retryable, fetch.mock.calls.length]).toEqual([label, code, calls > 1, calls]);
  }
});

it("reads API.Bible's uppercase script direction in passage data and displays, keeping lowercase support", async () => {
  for (const [scriptDirection, expected] of [["RTL", "rtl"], ["LTR", "ltr"], ["rtl", "rtl"], ["ltr", "ltr"], [null, undefined]] as const) {
    const { client, provider, upstream } = setup({ copyrightUrl: "/copyright" });
    upstream.bibles.get.mockResolvedValue({ data: { ...bible, language: { ...bible.language, scriptDirection: scriptDirection as string } } });
    upstream.passages.get.mockResolvedValueOnce(content("JHN.3.16-JHN.3.18", [para("p", text("Selected. ", "JHN.3.16"), text("Last.", "JHN.3.18"))]));
    expect((await client.getPassage({ passageId: "JHN.3.16-18" })).display.direction).toBe(expected);
    upstream.passages.get.mockResolvedValueOnce(displayContent());
    expect((await Effect.runPromise(provider.getPassageDisplay("edition", "PSA.3.1-2"))).direction).toBe(expected);
  }
});

it.effect("propagates interruption to the upstream AbortSignal", () => Effect.gen(function*() {
  const { native, upstream } = setup();
  let aborted = false;
  upstream.books.list.mockImplementation((...args: unknown[]) => new Promise((_, reject) => {
    const signal = args[2] as AbortSignal;
    signal.addEventListener("abort", () => { aborted = true; reject(signal.reason); }, { once: true });
  }));
  const fiber = yield* native.listBooks().pipe(Effect.forkChild);
  yield* Effect.yieldNow;
  yield* Fiber.interrupt(fiber);
  expect(aborted).toBe(true);
}));

const displayContent = (html = '<p class="s1">Editorial</p><p class="d">Scriptural title</p><p class="q1"><span class="verse-span" data-verse-id="PSA.3.1"><span class="v">1</span>First <span class="nd">Lord</span>.</span></p><p class="q2"><span data-verse-id="PSA.3.2"><span class="v">2</span>Second <span class="add">line</span>.</span></p><table><tbody><tr><td class="tc1">Cell A</td><td class="tc2">Cell B</td></tr></tbody></table>') => ({
  ...content("PSA.3.1-PSA.3.2", []),
  data: { ...content("PSA.3.1-PSA.3.2", []).data, copyright: '<p>Publisher &amp; partners <a href="https://example.com">notice</a></p>', content: html },
});

it("anchors only identified publisher footnotes after poetry and whitespace normalization", async () => {
  const { client, native, upstream } = setup();
  const note = (style: string, verseId?: string) => ({ type: "tag", name: "note", attrs: { style, verseId }, items: [
    { type: "tag", name: "char", attrs: { style: "fr" }, items: [text("3:2 ")] },
    { type: "tag", name: "char", attrs: { style: "xt" }, items: [text("See Psalm 91")] },
  ] });
  upstream.chapters.get.mockImplementation(async (_, id, params) => content(id, [
    para("s1", text("Editorial")), para("q1", text("  First.  ", "PSA.3.1"), ...(params.includeNotes ? [note("f", "PSA.3.1")] : [])),
    para("q2", text("שלום🌍", "PSA.3.2"), ...(params.includeNotes ? [note("f", "PSA.3.2"), note("x", "PSA.3.2"), note("f"), note("f", "PSA.3.1")] : []), text("!", "PSA.3.2")),
  ]));
  const plain = await client.getPassage({ passageId: "PSA.3" });
  expect(plain).not.toHaveProperty("notes");
  const noted = await Effect.runPromise(native.getPassage({ passageId: "PSA.3", includeNotes: true }));
  expect(noted.text).toBe("First.\nשלום🌍!");
  expect(noted.text).toBe(plain.text);
  expect(noted.notes).toEqual([
    { passageId: "PSA.3.1", offset: "First.".length, text: "See Psalm 91" },
    { passageId: "PSA.3.2", offset: "First.\nשלום🌍".length, text: "See Psalm 91" },
  ]);
  expect(client.capabilities.notes).toBe(true);
  expect(upstream.chapters.get.mock.calls.map((call) => call[2].includeNotes)).toEqual([false, true]);
  expect(noted.reporting).toEqual(plain.reporting);
  expect(noted.cache).toEqual(plain.cache);
});

it("replaces API.Bible footnotes with escaped buttons, excluding reference labels and cross references", async () => {
  const { provider, upstream } = setup({ copyrightUrl: "/copyright" });
  upstream.passages.get.mockResolvedValue(displayContent(displayContent().data.content +
    '<span class="f" data-verse-id="PSA.3.2"><span class="fr">3:2 </span><span class="ft">Or &lt;img onerror=bad&gt; &amp; </span><em>more</em></span>' +
    '<span class="x" data-verse-id="PSA.3.2">Cross reference</span><span class="f">Ambiguous</span>'));
  const display = await Effect.runPromise(provider.getPassageDisplay("edition", "PSA.3.1-2"));
  expect(display.reference).toBe("Test reference");
  expect(upstream.passages.get.mock.calls.map((call) => call[2].includeNotes)).toEqual([true]);
  expect(display.html).toContain('role="note">Or &lt;img onerror=bad&gt; &amp; more</span>');
  expect(display.html).not.toMatch(/<img|Cross reference|Ambiguous|class="fr"/);
  expect(display.reporting?.token).toBe("invented-reporting-token");
  upstream.passages.get.mockResolvedValue(displayContent('<span data-verse-id="PSA.3.1">First</span><span class="f" data-verse-id="PSA.3.2">Note only</span>'));
  await expect(Effect.runPromise(provider.getPassageDisplay("edition", "PSA.3.1-2"))).rejects.toMatchObject({ code: "unavailable" });
});

it("returns safe native Scripture HTML, official styles, copyright links and reporting from one display request", async () => {
  const { provider, upstream } = setup({ copyrightUrl: "/copyright/bible" });
  upstream.passages.get.mockImplementation(async (_id, passageId, params) => {
    if (passageId !== "PSA.3.1-PSA.3.2" || params.contentType !== "html" || !params.includeVerseSpans || !params.includeVerseNumbers) throw { statusCode: 400 };
    return displayContent(displayContent().data.content + '<script>alert(1)</script><img src="tracking" onerror="alert(1)"><p style="display:none" onclick="alert(1)">Safe ending</p>');
  });
  const display = await Effect.runPromise(provider.getPassageDisplay("edition", "PSA.3.1-2"));
  expect(display.html).toContain('<p class="q2"><span data-verse-id="PSA.3.2">');
  expect(display.html).toContain('<span class="nd">Lord</span>');
  expect(display.html).toContain('<span class="add">line</span>');
  expect(display.html).toContain('<p class="d">Scriptural title</p>');
  expect(display.html).toContain('<td class="tc1">Cell A</td><td class="tc2">Cell B</td>');
  expect(display.html).not.toMatch(/script|img|tracking|onclick|onerror|style=/);
  expect(display.attribution).toBe("Publisher & partners notice · TB · Copyright information · Source: API.Bible");
  expect(display.attributionHtml).toContain('Publisher &amp; partners notice');
  expect(display.attributionHtml).toContain('href="/copyright/bible"');
  expect(display).toMatchObject({ direction: "rtl", containerAttributes: { class: "scripture-bible api-bible scripture-styles", lang: "he" }, reporting: { kind: "api-bible-fums", token: "invented-reporting-token" }, cache: { expiresAt: expect.any(Number) } });
  expect(display.stylesheets?.[0]).toMatchObject({ kind: "bible", href: expect.stringContaining("americanbible/scripture-styles@") });
});

it("rejects JSON nodes on the HTML path without exposing decoder diagnostics", async () => {
  const { provider, upstream } = setup({ copyrightUrl: "/copyright" });
  upstream.passages.get.mockResolvedValue(content("PSA.3.1-PSA.3.2", [para("p", text("First", "PSA.3.1"), text("Second", "PSA.3.2"))]));
  const error = await Effect.runPromise(Effect.flip(provider.getPassageDisplay("edition", "PSA.3.1-2")));
  expect(error.code).toBe("invalid_response");
  expect(error.cause).toBeUndefined();
});

it("requires an app copyright page and rejects truncated native HTML or missing FUMS", async () => {
  const withoutPage = setup();
  await expect(Effect.runPromise(withoutPage.provider.getPassageDisplay("edition", "PSA.3.1-2"))).rejects.toMatchObject({ code: "unsupported" });
  expect(() => createApiBibleProvider({ client: withoutPage.upstream, defaultVersionId: "edition", copyrightUrl: "javascript:alert(1)" })).toThrow();
  const { provider, upstream } = setup({ copyrightUrl: "/copyright/bible" });
  upstream.passages.get.mockResolvedValue(displayContent('<span data-verse-id="PSA.3.1">Truncated</span>'));
  await expect(Effect.runPromise(provider.getPassageDisplay("edition", "PSA.3.1-2"))).rejects.toMatchObject({ code: "unavailable" });
  upstream.passages.get.mockResolvedValue({ ...displayContent(), meta: {} });
  await expect(Effect.runPromise(provider.getPassageDisplay("edition", "PSA.3.1-2"))).rejects.toMatchObject({ code: "invalid_response" });
  upstream.passages.get.mockResolvedValue(displayContent('<script data-verse-id="PSA.3.1">Unsafe</script><span data-verse-id="PSA.3.2">Last only</span>'));
  await expect(Effect.runPromise(provider.getPassageDisplay("edition", "PSA.3.1-2"))).rejects.toMatchObject({ code: "unavailable" });
});

it.effect("refreshes component displays at the earliest publisher deadline, not 14 days after the display fetch", () => Effect.gen(function*() {
  const { provider, upstream, native } = setup({ copyrightUrl: "/copyright/bible" });
  yield* native.getPassage({ passageId: "PSA.3" });
  upstream.passages.get.mockResolvedValue(displayContent());
  const browserProvider = { id: "api-bible", defaultVersionId: "edition", effects: provider, getPassage: () => Effect.runPromise(provider.getPassageDisplay("edition", "PSA.3.1-2")) };
  yield* TestClock.adjust("13 days");
  const first = yield* fetchDisplayEffect(browserProvider, "edition", "PSA.3.1-2");
  upstream.passages.get.mockResolvedValue({ ...displayContent(), meta: { fumsToken: "refreshed-token" } });
  expect((yield* fetchDisplayEffect(browserProvider, "edition", "PSA.3.1-2")).reporting).toEqual(first.reporting);
  yield* TestClock.adjust("1 day");
  const refreshed = yield* fetchDisplayEffect(browserProvider, "edition", "PSA.3.1-2");
  expect(refreshed.reporting?.token).toBe("refreshed-token");
  expect(refreshed.cache!.expiresAt - first.cache!.expiresAt).toBe(14 * 24 * 60 * 60 * 1000);
  const stale = { ...browserProvider, effects: undefined, getPassage: async () => ({ ...first, cache: { expiresAt: 0 } }) };
  expect(yield* Effect.flip(fetchDisplayEffect(stale, "edition", "PSA.3.1-2"))).toMatchObject({ code: "invalid_response" });
}));

// Both transports run against the same mocked fetch, so any difference in requests or results is the transport's.
const key = "invented-private-key-7f3a";
type Seen = { url: URL; headers: Headers; redirect?: RequestRedirect; signal?: AbortSignal | null };
function upstreamFetch(respond?: (url: URL) => Response | Promise<Response> | undefined) {
  const seen: Seen[] = [];
  const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json; charset=utf-8" } });
  // Fields the official client's schemas require but the adapter does not read.
  const full = { ...bible, type: "text", updatedAt: "2026-01-01T00:00:00.000Z", countries: [], audioBibles: [] };
  const passage = <T extends { data: object }>(body: T) => ({ ...body, data: { ...body.data, bookId: "PSA", number: "3", bookIds: ["PSA"], chapterIds: ["PSA.3"] } });
  const fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    seen.push({ url, headers: new Headers(init?.headers), redirect: init?.redirect, signal: init?.signal });
    const custom = await respond?.(url);
    if (custom) return custom;
    const path = url.pathname.replace(/^\/v1/, "");
    if (path === "/bibles") return json({ data: [full] });
    if (path === "/bibles/edition") return json({ data: full });
    if (path === "/bibles/edition/books") return json({ data: [{ id: "PSA", bibleId: "edition", abbreviation: "Ps", name: "Psalms", nameLong: "The Psalms" }] });
    if (path === "/bibles/edition/books/PSA/chapters") return json({ data: [{ id: "PSA.intro", bibleId: "edition", bookId: "PSA", number: "intro" }, { id: "PSA.3", bibleId: "edition", bookId: "PSA", number: "3" }] });
    if (path === "/bibles/edition/chapters/PSA.3") return json(passage(content("PSA.3", [para("q1", text("First line.", "PSA.3.1")), para("q2", text("Second.", "PSA.3.2"))])));
    if (path === "/bibles/edition/passages/PSA.3.1-PSA.3.2") return json(passage(url.searchParams.get("content-type") === "html" ? displayContent() : content("PSA.3.1-PSA.3.2", [para("p", text("One. ", "PSA.3.1"), text("Two.", "PSA.3.2"))])));
    return new Response(JSON.stringify({ statusCode: 404, error: "Not Found", message: "Not found" }), { status: 404, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetch);
  return { fetch, seen };
}
const both = (fetch: typeof globalThis.fetch, options: { copyrightUrl?: string } = {}) => ({
  official: createApiBibleProvider({ client: createBibleClient({ apiKey: key, retry: { maxAttempts: 1 }, fetch }), defaultVersionId: "edition", ...options }),
  direct: createApiBibleProvider({ apiKey: key, defaultVersionId: "edition", ...options }),
});
it("restricts API.Bible audio to linked and licensed recordings and keeps acquisition server-side", async () => {
  const recording = { ...bible, id: "reader", type: "audio", updatedAt: "2026-01-01", countries: [], features: { timecodes: true } };
  const ref = { passageId: "PSA.3.1", recordingId: "reader" };
  const section = { id: "song", firstVerseId: "PSA.2.1", lastVerseId: "PSA.3.2" };
  let licensed = true;
  let token = "report";
  let nullTimecodes = false;
  const data = {
    id: "PSA.3", bookId: "PSA", bibleId: "reader", number: "3", reference: "Psalm 3", copyright: "Recording credit",
    resourceUrl: "https://example.org/private", expiresAt: "4102444800", section,
  };
  const { fetch, seen } = upstreamFetch(url => {
    if (url.pathname === "/v1/bibles/edition") return Response.json({ data: {
      ...recording, id: "edition", type: "text", audioBibles: [recording, { ...recording, id: "unlicensed" }],
    } });
    if (url.pathname === "/v1/audio-bibles") return Response.json({ data: licensed ? [recording, { ...recording, id: "unrelated" }] : [] });
    const timecodes = url.searchParams.get("include-timecodes") === "true" ? [{ verseId: ref.passageId, start: "5.360", end: "23.560" }] : undefined;
    return Response.json({ data: { ...data, timecodes: nullTimecodes ? null : timecodes }, meta: { fumsToken: token } });
  });
  const providers = both(fetch);
  for (const provider of Object.values(providers)) {
    const client = createScriptureClient({ provider });
    expect(await client.listRecordings(ref)).toMatchObject([{ recordingId: "reader", hasTimings: provider === providers.direct ? true : undefined }]);
    const audio = await client.getAudio(ref);
    expect(seen.at(-1)?.url.pathname).toBe("/v1/audio-bibles/reader/chapters/PSA.3");
    expect(audio.scope).toEqual(provider === providers.direct ? { kind: "clip", passageId: ref.passageId, startMs: 5360, endMs: 23560 } : { kind: "section", ...section });
    expect(audio.hasTimings).toBe(provider === providers.direct);
    expect(audio.reporting).toEqual({ kind: "api-bible-fums", token: "report" });
    expect(audio.delivery).toMatchObject({ kind: "server", expiresAt: 4102444800000 });
    expect(audio.delivery.kind === "server" && audio.delivery.resourceUrl()).toBe(data.resourceUrl);
    expect(JSON.stringify(audio)).not.toContain("private");
    token = "fresh";
    expect((await client.getAudio(ref)).reporting?.token).toBe("fresh");
    token = "report";
    licensed = false;
    await expect(client.getAudio(ref)).rejects.toMatchObject({ code: "unavailable" });
    expect(seen.at(-1)?.url.pathname).toBe("/v1/audio-bibles");
    licensed = true;
  }
  const client = createScriptureClient({ provider: providers.direct });
  nullTimecodes = true;
  expect(await client.getAudio(ref)).toMatchObject({ scope: { kind: "section" }, timings: [] });
  await expect(createScriptureClient({ provider: providers.official }).getAudio(ref)).rejects.toMatchObject({ code: "invalid_response" });
  nullTimecodes = false;
  section.firstVerseId = "PSA.3.1";
  await expect(client.getAudio({ ...ref, passageId: "PSA.3.3" })).rejects.toMatchObject({ code: "unavailable" });
  section.firstVerseId = "PSA.4.1";
  await expect(client.getAudio(ref)).rejects.toMatchObject({ code: "invalid_response" });
  section.firstVerseId = "PSA.3.1";
  data.expiresAt = "1";
  await expect(client.getAudio(ref)).rejects.toMatchObject({ code: "unavailable" });
  expect(seen.every(r => r.url.hostname === "rest.api.bible")).toBe(true);
  expect(setup().client.capabilities.audio).toBe(false);
});

it("pages API.Bible keywords and preserves unpaged reference IDs through both transports without exposing content", async () => {
  const { fetch, seen } = upstreamFetch(url => {
    const offset = Number(url.searchParams.get("offset"));
    const data = url.searchParams.get("query") === "hope" ? {
      limit: 1, offset, total: 2,
      verses: [{ id: `PSA.3.${offset + 1}`, orgId: "1", bibleId: "edition", bookId: "PSA", chapterId: "PSA.3", reference: "Psalm", text: "private" }],
    } : { passages: ["PSA.3.1-PSA.3.2", "PSA.3.1-PSA.4.2"].map(id => ({ id, bibleId: "edition", content: "private" })) };
    return Response.json({ data, meta: { fumsToken: "private" } });
  });
  for (const provider of Object.values(both(fetch))) {
    const client = createScriptureClient({ provider });
    expect(client.capabilities.search).toEqual({ passages: { scope: "version", maxPageSize: 200 } });
    const first = await client.search({ query: "hope", pageSize: 1, apiBible: { sort: "canonical", range: "PSA", fuzziness: "0" } });
    expect(first.kind).toBe("passages");
    expect(first.total).toBe(2);
    expect(JSON.stringify(first)).not.toContain("private");
    const last = await Effect.runPromise(createEffectClient({ provider }).search({ cursor: first.nextCursor! }));
    expect(last.nextCursor).toBeNull();
    expect(last.items[0].passageId).toBe("PSA.3.2");
    expect(seen.at(-1)!.url.pathname).toBe("/v1/bibles/edition/search");
    expect(Object.fromEntries(seen.at(-1)!.url.searchParams)).toEqual({ query: "hope", limit: "1", offset: "1", sort: "canonical", range: "PSA", fuzziness: "0" });
    const refs = await client.search({ query: "Psalm 3" });
    expect(refs.nextCursor).toBeNull();
    expect(refs.items).toEqual([{ sourceId: "PSA.3.1-PSA.3.2", passageId: "PSA.3.1-2" }, { sourceId: "PSA.3.1-PSA.4.2" }]);
  }
  expect(seen).toHaveLength(6);
});

it("rejects incompatible searches before transport and fails closed on another Bible's results", async () => {
  expect(setup().client.capabilities.search).toBe(false);
  const { fetch, seen } = upstreamFetch(() => Response.json({ data: { passages: [{ id: "PSA.3", bibleId: "wrong" }] } }));
  const client = createScriptureClient<string>({ provider: both(fetch).direct });
  await expect(client.search({ query: "hope", kind: "images" })).rejects.toMatchObject({ code: "unsupported" });
  await expect(client.search({ query: "hope", youversion: { intent: "text" } })).rejects.toMatchObject({ code: "unsupported" });
  await expect(client.search({ query: "hope", pageSize: 201 })).rejects.toMatchObject({ code: "invalid_reference" });
  await expect(client.search({ cursor: JSON.stringify({ provider: "youversion", options: { query: "hope" }, token: "1" }) })).rejects.toMatchObject({ code: "invalid_reference" });
  expect(seen).toHaveLength(0);
  await expect(client.search({ query: "Psalm 3" })).rejects.toMatchObject({ code: "invalid_response" });
});

const scenario = async (provider: ReturnType<typeof createApiBibleProvider>) => {
  const promises = createScriptureClient({ provider });
  const native = createEffectClient({ provider });
  return {
    versions: await promises.listVersions(), books: await promises.listBooks(),
    chapters: await Effect.runPromise(native.listChapters({ bookId: "PSA" })),
    chapter: await promises.getPassage({ passageId: "PSA.3", includeNotes: true }),
    range: await Effect.runPromise(native.getPassage({ passageId: "PSA.3.1-2" })),
    display: await Effect.runPromise(provider.getPassageDisplay("edition", "PSA.3.1-2")),
  };
};
const request = ({ url, headers }: Seen) => ({
  origin: url.origin, path: url.pathname, query: [...url.searchParams].sort(([a], [b]) => a.localeCompare(b)),
  key: headers.get("api-key"), accept: headers.get("accept"), trace: [headers.get("traceparent"), headers.get("b3")],
});

it("sends the official client's requests and returns identical Promise, Effect and display results from an apiKey", async () => {
  const { fetch, seen } = upstreamFetch();
  const { official, direct } = both(fetch, { copyrightUrl: "/copyright" });
  const expected = await scenario(official);
  const officialRequests = seen.splice(0).map(request);
  const actual = await scenario(direct);
  expect(seen.map(request)).toEqual(officialRequests);
  expect(officialRequests).toHaveLength(7);
  expect(officialRequests.every((r) => r.origin === "https://rest.api.bible" && r.key === key && r.accept === "application/json" && !r.trace[0] && !r.trace[1])).toBe(true);
  expect(seen.every((r) => r.redirect === "manual")).toBe(true);
  // Only the 14-day refresh deadline differs, because each provider fetched at its own clock time.
  const withoutDeadlines = (result: typeof actual) => JSON.parse(JSON.stringify(result, (name, value) => name === "expiresAt" ? 0 : value));
  expect(withoutDeadlines(actual)).toEqual(withoutDeadlines(expected));
  expect(actual.display.reporting).toEqual({ kind: "api-bible-fums", token: "invented-reporting-token" });
  expect(actual.chapter.publisher).toEqual({ copyrightHtml: "Test copyright", infoHtml: bible.info });
});

it("classifies every failure like the official client, with the same retries and no private diagnostics", async () => {
  const policy = Effect.provideService(RequestPolicy, { timeout: "2 seconds", retries: 2 });
  const json = { "content-type": "application/json" };
  const body = (status: number, message: string) => new Response(JSON.stringify({ statusCode: status, error: "x", message: `${message} ${key}` }), { status, headers: json });
  const big = String(11 * 1024 * 1024);
  const cases: [string, () => Response | Promise<Response>][] = [
    ["401", () => body(401, "Unauthorized")],
    ["403 key", () => body(403, "Invalid API key")],
    ["403 bible", () => body(403, "You are not authorized to access that bible")],
    ["403 daily", () => body(403, "Daily limit exceeded")],
    ["403 monthly overage", () => body(403, "Monthly overage limit exceeded")],
    ["403 nested", () => new Response(JSON.stringify({ error: { message: "Daily limit exceeded" } }), { status: 403, headers: json })],
    ["403 inactive", () => body(403, "Application is suspended")],
    ["403 other", () => body(403, "Forbidden")],
    ["404", () => body(404, "Not found")], ["400", () => body(400, "Bad")], ["405", () => body(405, "Method")],
    ["429", () => body(429, "Slow down")], ["500", () => body(500, "Oops")], ["HTML 503", () => new Response("<html>", { status: 503, headers: { "content-type": "text/html" } })],
    ["302", () => new Response(null, { status: 302, headers: { location: "https://elsewhere.example/" } })],
    ["HTML 200", () => new Response("<html></html>", { headers: { "content-type": "text/html" } })],
    ["empty 200", () => new Response("", { headers: json })],
    ["bad JSON", () => new Response("{", { headers: json })],
    ["declared oversize", () => new Response("{}", { headers: { ...json, "content-length": big } })],
    ["streamed oversize", () => new Response(new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(4 * 1024 * 1024)); } }), { headers: json })],
    ["oversized 429", () => new Response("{}", { status: 429, headers: { ...json, "content-length": big } })],
    ["bodiless 204", () => new Response(null, { status: 204 })],
    ["bodiless 401", () => new Response(null, { status: 401 })],
    ["bodiless 404", () => new Response(null, { status: 404 })],
    ["transport", () => Promise.reject(new TypeError(`fetch failed ${key}`))],
  ];
  for (const [label, respond] of cases) {
    const results = [];
    for (const kind of ["official", "direct"] as const) {
      const { fetch } = upstreamFetch(respond);
      const provider = both(fetch)[kind];
      const error = await Effect.runPromise(Effect.flip(createEffectClient({ provider }).listBooks().pipe(policy)));
      expect(JSON.stringify(error) + String(error) + error.stack, `${label} ${kind}`).not.toContain(key);
      expect(error.cause).toBeUndefined();
      results.push([error.code, error.message, fetch.mock.calls.length]);
    }
    expect([label, results[1]]).toEqual([label, results[0]]);
  }
});

it("redacts the key from logged requests, spans and the provider, and sends no trace headers", async () => {
  const { seen } = upstreamFetch();
  const spans: Tracer.Span[] = [];
  const tracer = Tracer.make({ span(options) { const span = Tracer.nativeTracer.span(options); spans.push(span); return span; } });
  const provider = createApiBibleProvider({ apiKey: Redacted.make(key), defaultVersionId: "edition" });
  await Effect.runPromise(provider.listBooks("edition").pipe(
    Effect.withSpan("application"), Effect.withTracer(tracer),
    Effect.provideService(HttpClient.TracerHeaderFilter, () => true),
  ));
  expect(seen[0].headers.get("api-key")).toBe(key);
  expect(seen[0].headers.get("traceparent")).toBeNull();
  const client = spans.find((span) => span.attributes.has("http.request.header.api-key"));
  expect(client?.attributes.get("http.request.header.api-key")).toBe("<redacted>");
  const rendered = spans.map((span) => JSON.stringify([...span.attributes])).join() + JSON.stringify(provider) + String(Object.values(provider));
  expect(rendered).not.toContain(key);
});

it("sends reader search terms to API.Bible but redacts both HTTP span URL attributes", async () => {
  const { seen } = upstreamFetch(() => Response.json({ data: { passages: [] } }));
  const spans: Tracer.Span[] = [];
  const tracer = Tracer.make({ span(options) { const span = Tracer.nativeTracer.span(options); spans.push(span); return span; } });
  const provider = createApiBibleProvider({ apiKey: key, defaultVersionId: "edition" });
  const query = "sentinel-search & hope";
  await Effect.runPromise(createEffectClient({ provider }).search({ query }).pipe(
    Effect.withTracer(tracer), Effect.provideService(HttpClient.TracerHeaderFilter, () => true),
  ));
  expect(seen[0].url.searchParams.get("query")).toBe(query);
  expect(seen[0].headers.get("api-key")).toBe(key);
  expect(seen[0].headers.has("traceparent")).toBe(false);
  expect(seen[0].headers.has("b3")).toBe(false);
  const attributes = spans.find(span => span.attributes.has("url.full"))?.attributes;
  expect(attributes?.get("url.path")).toBe("/v1/bibles/edition/search");
  expect(attributes?.get("http.response.status_code")).toBe(200);
  expect(attributes?.get("http.request.header.api-key")).toBe("<redacted>");
  expect(JSON.stringify(spans.map(span => [...span.attributes]))).not.toContain("sentinel-search");
  expect(attributes?.get("url.full")).toContain("query=REDACTED");
  expect(attributes?.get("url.query")).toContain("query=REDACTED");
});

it("decodes multibyte text split across body chunks", async () => {
  const body = new TextEncoder().encode(JSON.stringify({ data: [{ id: "PSA", name: "Ψαλμοί" }] }));
  const split = body.indexOf(0xce) + 1;
  upstreamFetch(() => new Response(new ReadableStream({ start(c) { c.enqueue(body.slice(0, split)); c.enqueue(body.slice(split)); c.close(); } }), { headers: { "content-type": "application/json" } }));
  expect(await Effect.runPromise(createApiBibleProvider({ apiKey: key, defaultVersionId: "edition" }).listBooks("edition"))).toEqual([{ id: "PSA", title: "Ψαλμοί" }]);
});

it.effect("aborts the in-flight apiKey request on interruption", () => Effect.gen(function*() {
  let signal: AbortSignal | undefined;
  const fetch = vi.fn((_: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => {
    signal = init!.signal!;
    signal.addEventListener("abort", () => reject(signal!.reason), { once: true });
  }));
  vi.stubGlobal("fetch", fetch);
  const fiber = yield* createApiBibleProvider({ apiKey: key, defaultVersionId: "edition" }).listBooks("edition").pipe(Effect.forkChild);
  yield* Effect.yieldNow;
  yield* Effect.promise(() => Promise.resolve());
  yield* Fiber.interrupt(fiber);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(signal?.aborted).toBe(true);
}));

it("refuses browsers and web workers for both options before any request, and rejects unusable keys", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const client = createBibleClient({ apiKey: key, fetch });
  for (const browserGlobal of ["window", "importScripts"]) {
    vi.stubGlobal(browserGlobal, browserGlobal === "window" ? {} : () => {});
    for (const options of [{ apiKey: key }, { client }]) {
      const error = (() => { try { createApiBibleProvider({ ...options, defaultVersionId: "edition" } as Parameters<typeof createApiBibleProvider>[0]); } catch (e) { return e; } })();
      expect(error).toMatchObject({ code: "unsupported", message: expect.stringContaining("API.Bible requires a server-side client. Never expose its private key in a browser") });
      expect(String(error)).not.toContain(key);
    }
    vi.unstubAllGlobals();
    vi.stubGlobal("fetch", fetch);
  }
  expect(fetch).not.toHaveBeenCalled();
  expect(() => createApiBibleProvider({ apiKey: "  ", defaultVersionId: "edition" })).toThrow(expect.objectContaining({ code: "authentication" }));
  expect(() => createApiBibleProvider({ apiKey: key, client, defaultVersionId: "edition" } as never)).toThrow("not both");
});
