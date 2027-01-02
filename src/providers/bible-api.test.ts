import { afterEach, expect, vi } from "vitest";
import { it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { RequestInit as FetchInit } from "effect/http/FetchHttpClient";
import { TestClock } from "effect/testing";
import { stubAOLab } from "../test/ao-lab-fetch";
import { createScriptureClient } from "../data.js";
import { createScriptureClient as createEffectClient, RequestPolicy } from "../data-effect.js";
import { createBibleApiProvider } from "./bible-api.js";
import spec from "../../openapi/bible-api/openapi.json";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const web = { identifier: "web", name: "World English Bible", language: "English", language_code: "eng", license: "Public Domain" };
const hebrew = { identifier: "leningrad", name: "Hebrew Leningrad Codex", language: "Hebrew", language_code: "heb", license: "See https://github.com/seven1m/open-bibles#hebrew-leningrad-codex" };
const spanish = { identifier: "pddpt", name: "Palabra de Dios para ti", language: "Spanish", language_code: "spa", license: "CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/); © 2017–2022 Asociacion Biblica Latinoamericana" };
const books = [{ id: "JHN", name: "John" }, { id: "JUD", name: "Jude" }];
const chapter = (item = web, book = "JHN", number = 3) => ({
  translation: item,
  verses: [1, 2, 4].map((verse) => ({ book_id: book, book: item.identifier === "pddpt" ? "Juan" : book === "JUD" ? "Jude" : "John", chapter: number, verse, text: ({ 1: "First.\nSecond line.", 2: "<script>literal</script> & words.", 4: "Last." })[verse] })),
});
function setup() {
  const transport = vi.fn(async (input: string | URL | Request, _init?: RequestInit) => {
    const path = new URL(String(input)).pathname.replace(/^\/mount/, "");
    const [, , id, book, number] = path.split("/");
    if (!id) return Response.json({ translations: [web, spanish, hebrew] });
    const item = [web, spanish, hebrew].find((item) => item.identifier === id) ?? web;
    if (!book) return Response.json({ translation: item, books });
    if (!number) return Response.json({ translation: item, chapters: [1, 3].map((chapter) => ({ book_id: book, chapter })) });
    return Response.json(chapter(item, book, Number(number)));
  });
  vi.stubGlobal("fetch", transport);
  const provider = createBibleApiProvider();
  return { transport, provider, client: createScriptureClient({ provider }), native: createEffectClient({ provider }) };
}

it("withholds WEB guidance when the catalog identifies a different language", async () => {
  const { transport, client } = setup();
  transport.mockResolvedValueOnce(Response.json({ translations: [{ ...web, language_code: "spa", language: "Spanish" }] }));
  expect(await client.getUsage()).toMatchObject({ commercial: { status: "unknown" }, reporting: { kind: "unknown" } });
});

it("rejects ambiguous WEB rights and keeps mirror links without hosted warnings", async () => {
  const { transport, client, native } = setup();
  transport.mockResolvedValueOnce(Response.json({ translations: [web, { ...web, license: "Restricted" }] }));
  await expect(client.getUsage()).rejects.toMatchObject({ code: "invalid_response" });
  await expect(Effect.runPromise(native.getUsage())).rejects.toMatchObject({ code: "invalid_response" });
  const mirror = createScriptureClient({ provider: createBibleApiProvider({ baseUrl: "https://mirror.example" }) });
  const usage = await mirror.getUsage({ versionId: "leningrad" });
  expect(usage.attribution).not.toContain("joined words");
  expect(usage.sources[0].url).toBe(hebrew.license.slice(4));
});

it("checks only catalog metadata and does not turn the 24-hour cache into permission", async () => {
  const { transport, client, native } = setup();
  const usage = await client.getUsage();
  expect(usage.cache.status).toBe("unknown");
  expect(usage.privacy).toContain("30 days");
  expect(usage.offline.reason).toContain("Never download a whole Bible");
  expect((await client.getUsage({ versionId: "pddpt" })).reporting.kind).toBe("unknown");
  expect((await Effect.runPromise(native.getUsage({ versionId: "leningrad" }))).attribution).toContain("joined words");
  expect(transport.mock.calls.map(([url]) => String(url))).toEqual(["https://bible-api.com/data"]);
});

it("requests only the routes in openapi/bible-api and decodes their documented examples", async () => {
  const { transport, client } = setup();
  const routes = Object.entries(spec.paths).map(([path, { get }]) => ({
    pattern: new RegExp(`^${path.replace(/\{[^}]+\}/g, "[^/]+")}$`), body: get.responses["200"].content["application/json"].example,
  }));
  transport.mockImplementation(async (input) => {
    const route = routes.find(({ pattern }) => pattern.test(new URL(String(input)).pathname));
    return route ? Response.json(route.body) : new Response("Undocumented route", { status: 418 });
  });
  expect((await client.listVersions()).map(({ id }) => id)).toEqual(["web"]);
  expect(await client.listBooks()).toEqual([{ id: "JHN", title: "John" }]);
  expect(await client.listChapters({ bookId: "JHN" })).toEqual([{ number: 3, passageId: "JHN.3" }]);
  expect((await client.getPassage({ passageId: "JHN.3.16" })).text).toMatch(/^For God so loved the world/);
  expect(transport).toHaveBeenCalledTimes(4);
});

it("rejects book introductions before requesting a chapter", async () => {
  const { transport, client, provider } = setup();
  await expect(client.getPassage({ passageId: "GEN.INTRO" })).rejects.toMatchObject({ code: "unsupported" });
  await expect(provider.getPassage("web", "GEN.INTRO")).rejects.toMatchObject({ code: "unsupported" });
  expect(transport).not.toHaveBeenCalled();
});

it("discovers actual versions, localized books and chapters through both data surfaces", async () => {
  const { client, native } = setup();
  expect(typeof document).toBe("undefined");
  expect(await client.listVersions()).toEqual([
    { id: "web", title: "World English Bible", abbreviation: "web", language: "en", languageName: "English" },
    { id: "pddpt", title: "Palabra de Dios para ti", abbreviation: "pddpt", language: "es", languageName: "Spanish" },
    { id: "leningrad", title: "Hebrew Leningrad Codex", abbreviation: "leningrad", language: "he", languageName: "Hebrew" },
  ]);
  expect(await Effect.runPromise(native.listBooks())).toEqual(books.map(({ id, name }) => ({ id, title: name })));
  expect(await client.listChapters({ bookId: "JHN" })).toEqual([{ number: 1, passageId: "JHN.1" }, { number: 3, passageId: "JHN.3" }]);
});

it("preserves asymmetric range text, internal breaks, source numbering gaps and full single-chapter books", async () => {
  const { client, native, provider } = setup();
  const data = await client.getPassage({ passageId: "JHN.3.2-4", versionId: "pddpt" });
  expect(data).toMatchObject({ provider: "bible-api", reference: "Juan 3:2-4", text: "<script>literal</script> & words.\nLast.", numbering: "unknown", version: { id: "pddpt", sourceLanguage: "spa" } });
  expect(await Effect.runPromise(native.getPassage({ passageId: "JHN.3.2-4", versionId: "pddpt" }))).toEqual(data);
  expect((await client.getPassage({ passageId: "JUD.1" })).text).toBe("First.\nSecond line.\n<script>literal</script> & words.\nLast.");
  expect((await client.getPassage({ passageId: "JUD.1.1" })).text).toBe("First.\nSecond line.");
  await expect(client.getPassage({ passageId: "JHN.3.1-5" })).rejects.toMatchObject({ code: "unavailable" });
  await expect(client.getPassage({ passageId: "JHN.3.4-2" })).rejects.toMatchObject({ code: "invalid_reference" });
  const display = await provider.getPassage("pddpt", "JHN.3.2-4");
  expect(display.reference).toBe("Juan 3:2-4");
  expect(display.html).toContain("&lt;script&gt;literal&lt;/script&gt; &amp; words.");
  expect(display.html).not.toContain("<script>");
  expect(display.html).toContain('class="scripture-verse-number">4</sup>');
  expect(display.html.match(/data-scripture-passage-id="[^"]+"/g)).toEqual(['data-scripture-passage-id="JHN.3.4"']);
  expect(display.stylesheets).toBeUndefined();
  expect(display.attribution).toBe(data.attribution.text);
  expect(display.attributionHtml).toContain('href="https://creativecommons.org/licenses/by-sa/4.0/"');
  expect(display.attributionHtml).toContain('href="https://github.com/seven1m/open-bibles#translation-details"');
  expect(data.instructions).toContainEqual(expect.objectContaining({ code: "bible-api-source", text: expect.stringContaining("Psalm superscriptions") }));
  expect(data.display.nativeHtml).toBeUndefined();
});

it("bounds range expansion before transport and permits a 150-chapter book on a private host", async () => {
  const { transport } = setup();
  const provider = createBibleApiProvider({ baseUrl: "https://example.com/mount/" });
  const client = createScriptureClient({ provider });
  expect(client.capabilities.crossChapter).toBe(true);
  for (const passageId of ["PSA.1.1-151.1", "PSA.1.1-9007199254740991.1"]) {
    await expect(client.getPassage({ passageId })).rejects.toMatchObject({ code: "unsupported" });
    await expect(provider.getPassage("web", passageId)).rejects.toMatchObject({ code: "unsupported" });
  }
  expect(transport).not.toHaveBeenCalled();
  const data = await client.getPassage({ passageId: "PSA.1.4-150.1" });
  expect(data.source.urls).toHaveLength(150);
  expect(data.source.urls?.at(-1)).toBe("https://example.com/mount/data/web/PSA/150");
  expect(transport).toHaveBeenCalledTimes(150);
});

it("shares the hosted limit across discovery and ordinary single-chapter calls", async () => {
  const { client, provider, transport } = setup();
  await client.listVersions();
  for (let chapter = 1; chapter <= 14; chapter++) await client.getPassage({ passageId: `JHN.${chapter}` });
  await expect(provider.getPassage("web", "JHN.15")).rejects.toMatchObject({ code: "rate_limit" });
  expect((await provider.getPassage("web", "JHN.14.4")).html).toContain("Last.");
  expect(transport).toHaveBeenCalledTimes(15);
});

it.effect("counts hosted requests, not chapters, in a rolling 30-second window", () => Effect.gen(function*() {
  const { native, transport, provider } = setup();
  const first = yield* native.getPassage({ passageId: "JHN.2.4" });
  yield* TestClock.adjust("1 second");
  const shorter = yield* native.getPassage({ passageId: "JHN.2.4-16.1" });
  expect(shorter.source.urls).toHaveLength(15);
  const passageId = "JHN.2.4-17.1";
  yield* TestClock.adjust("28999 millis");
  expect(yield* Effect.flip(native.getPassage({ passageId }))).toMatchObject({ code: "rate_limit" });
  expect(transport).toHaveBeenCalledTimes(15);
  yield* TestClock.adjust("1 millis");
  const display = yield* provider.effects.getPassageDisplay("web", passageId);
  const data = yield* native.getPassage({ passageId });
  expect(data.source.urls).toHaveLength(16);
  expect(display.attribution).toBe(first.attribution.text);
  expect(display.cache).toEqual(first.cache);
  expect(data.cache).toEqual(first.cache);
  expect(transport).toHaveBeenCalledTimes(16);
  yield* native.clearCache();
  expect(yield* Effect.flip(native.getPassage({ passageId }))).toMatchObject({ code: "rate_limit" });
  expect(transport).toHaveBeenCalledTimes(16);
}));

it.effect("includes intermediate chapters and keeps the earliest original deadline", () => Effect.gen(function*() {
  const { native, provider, transport } = setup();
  const middle = yield* native.getPassage({ passageId: "JHN.3" });
  yield* TestClock.adjust("1 hour");
  const passageId = "JHN.2.4-4.1";
  const data = yield* native.getPassage({ passageId });
  expect(data.text).toBe(`Last.\n\n${middle.text}\n\nFirst.\nSecond line.`);
  expect(data.cache).toEqual(middle.cache);
  const display = yield* provider.effects.getPassageDisplay("web", passageId);
  expect(display.cache).toEqual(middle.cache);
  expect(display.attribution).toBe(data.attribution.text);
  expect(Array.from(display.html.matchAll(/data-scripture-passage-id="([^"]+)"/g), (match) => match[1]))
    .toEqual(["JHN.2.4", "JHN.3.1", "JHN.3.4", "JHN.4.1"]);
  expect(display.html.match(/<sup/g)).toHaveLength(5);
  expect(display.html).not.toContain("<script>");
  expect(transport).toHaveBeenCalledTimes(3);
}));

it("fails the whole passage on a missing middle chapter or conflicting rights", async () => {
  const { transport, client, provider } = setup();
  transport.mockResolvedValueOnce(Response.json(chapter(web, "JHN", 2))).mockResolvedValueOnce(new Response(null, { status: 404 }));
  await expect(client.getPassage({ passageId: "JHN.2.4-4.1" })).rejects.toMatchObject({ code: "unavailable" });
  expect(transport).toHaveBeenCalledTimes(2);
  transport.mockResolvedValueOnce(Response.json(chapter({ ...web, license: "Different rights" })));
  await expect(provider.getPassage("web", "JHN.2.4-4.1")).rejects.toMatchObject({ code: "invalid_response" });
});

it("keeps a blank verse label without offering a text target", async () => {
  const { transport, provider } = setup();
  const payload = chapter();
  payload.verses[0].text = " \n";
  transport.mockResolvedValueOnce(Response.json(payload));
  const display = await provider.getPassage("web", "JHN.3.1");
  expect(display.html).toContain('class="scripture-verse-number">1</sup>  \n');
  expect(display.html).not.toContain("data-scripture-passage-id");
});

// Synthetic shape of open-bibles' blt empty verse markers, which the importer stores as "".
it("adds no SDK line breaks around an empty source verse", async () => {
  const { transport, client } = setup();
  const blt = { identifier: "blt", name: "Synthetic NT", language: "Portuguese (Brazil)", language_code: "por", license: "CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)" };
  const verses = (number: number, texts: Record<number, string>) => ({ translation: blt, verses: Object.entries(texts).map(([verse, text]) =>
    ({ book_id: "MAT", book: "Mateus", chapter: number, verse: Number(verse), text })) });
  transport.mockImplementation(async (input) => Response.json(String(input).endsWith("/17")
    ? verses(17, { 20: "Twenty.", 21: "", 22: "Twenty-two.", 27: "" }) : verses(18, { 1: "One." })));
  expect((await client.getPassage({ versionId: "blt", passageId: "MAT.17.20-22" })).text).toBe("Twenty.\nTwenty-two.");
  expect((await client.getPassage({ versionId: "blt", passageId: "MAT.17.21-22" })).text).toBe("Twenty-two.");
  expect((await client.getPassage({ versionId: "blt", passageId: "MAT.17.22-18.1" })).text).toBe("Twenty-two.\n\nOne.");
  expect((await client.getPassage({ versionId: "blt", passageId: "MAT.17.21" })).text).toBe("");
});

it("uses explicit verse_end ranges and retains the tftp fallback table", async () => {
  const { transport, client, provider } = setup();
  const tftp = { ...spanish, identifier: "tftp", name: "Synthetic TfTP" };
  const verses = [
    { verse: 6, text: "Six to eight." }, { verse: 9, text: "Nine." },
    { verse: 10, text: "Ten to twelve.", verse_end: 12 }, { verse: 13, text: "Thirteen." },
  ].map((item) => ({ book_id: "JHN", book: "João", chapter: 4, ...item }));
  transport.mockResolvedValueOnce(Response.json({ translation: tftp, verses }));
  for (const requested of ["JHN.4.10", "JHN.4.11", "JHN.4.10-12"]) {
    const data = await client.getPassage({ versionId: "tftp", passageId: requested });
    expect(data).toMatchObject({ requestedPassageId: requested, passageId: "JHN.4.10-12", reference: "João 4:10-12", text: "Ten to twelve." });
    expect(data.instructions?.some(({ code }) => code === "bible-api-verse-gap")).toBe(false);
  }
  expect((await client.getPassage({ versionId: "tftp", passageId: "JHN.4.7" })).passageId).toBe("JHN.4.6-8");
  const display = await provider.getPassage("tftp", "JHN.4.10-13");
  expect(display.html).toContain('class="scripture-verse-number">10-12</sup>');
  expect(display.html).toContain('data-scripture-passage-id="JHN.4.10-12"');
  transport.mockResolvedValueOnce(Response.json({ translation: tftp, verses: [
    { book_id: "JHN", book: "João", chapter: 5, verse: 4, verse_end: 3, text: "Invalid." },
  ] }));
  await expect(client.getPassage({ versionId: "tftp", passageId: "JHN.5.4" })).rejects.toMatchObject({ code: "invalid_response" });
});

// Synthetic shape of open-bibles' tftp ranges: <v id="6-8"/> imports as verse 6, and 7-8 are absent.
it("labels pinned tftp combined verses as ranges and resolves requests inside them to the whole range", async () => {
  const { transport, client, provider } = setup();
  const tftp = { identifier: "tftp", name: "Synthetic NT", language: "Portuguese (Brazil)", language_code: "por", license: "CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)" };
  const verses = (number: number, items: [number, string][]) => ({ translation: tftp, verses: items.map(([verse, text]) => ({ book_id: "JHN", book: "João", chapter: number, verse, text })) });
  const chapters: Record<string, ReturnType<typeof verses>> = {
    4: verses(4, [[5, "Five."], [6, "Six to eight."], [9, "Nine."], [10, "Ten."], [11, "Eleven."], [13, "Thirteen."]]),
    5: verses(5, [[1, "One."], [3, "Three and four."], [5, "Five."]]),
  };
  transport.mockImplementation(async (input) => Response.json(chapters[String(input).split("/").pop()!]));
  const gap = (data: { instructions?: readonly { code: string; text: string }[] }) => data.instructions?.find(({ code }) => code === "bible-api-verse-gap")?.text;
  for (const requested of ["JHN.4.6", "JHN.4.7", "JHN.4.6-8"]) {
    const data = await client.getPassage({ versionId: "tftp", passageId: requested });
    expect(data).toMatchObject({ requestedPassageId: requested, passageId: "JHN.4.6-8", reference: "João 4:6-8", text: "Six to eight." });
    expect(gap(data)).toBeUndefined();
  }
  expect(await client.getPassage({ versionId: "tftp", passageId: "JHN.4.5-7" })).toMatchObject({ passageId: "JHN.4.5-8", text: "Five.\nSix to eight." });
  expect(await client.getPassage({ versionId: "tftp", passageId: "JHN.4.7-5.3" })).toMatchObject({ passageId: "JHN.4.6-5.4", reference: "João 4:6-5:4" });
  const display = await provider.getPassage("tftp", "JHN.4.5-13");
  expect(display.html).toContain('class="scripture-verse-number">6-8</sup>');
  // 12 is not a pinned range, so 11's extent stays unknown.
  expect(display.html.match(/data-scripture-passage-id="[^"]+"/g)).toEqual(['data-scripture-passage-id="JHN.4.5"', 'data-scripture-passage-id="JHN.4.6-8"', 'data-scripture-passage-id="JHN.4.9"', 'data-scripture-passage-id="JHN.4.10"', 'data-scripture-passage-id="JHN.4.13"']);
  expect(gap(display)).toMatch(/This source has no JHN\.4\.12\./);
  expect(gap(await client.getPassage({ versionId: "tftp", passageId: "JHN.4.13" }))).toBeUndefined();
  await expect(client.getPassage({ versionId: "tftp", passageId: "JHN.4.12" })).rejects.toMatchObject({ code: "unavailable" });

  // After a reimport that splits the range, or in another edition with the same gap, use the received numbers.
  chapters[4] = verses(4, [[6, "Six."], [7, "Seven."], [8, "Eight."]]);
  await client.clearCache();
  expect(await client.getPassage({ versionId: "tftp", passageId: "JHN.4.7" })).toMatchObject({ passageId: "JHN.4.7", text: "Seven." });
  transport.mockImplementation(async () => Response.json({ ...verses(4, [[6, "Six."], [9, "Nine."]]), translation: { ...tftp, identifier: "blt" } }));
  const other = await client.getPassage({ versionId: "blt", passageId: "JHN.4.6" });
  expect(other).toMatchObject({ passageId: "JHN.4.6", reference: "João 4:6" });
  expect(gap(other)).toContain("JHN.4.7-8");
  await expect(client.getPassage({ versionId: "blt", passageId: "JHN.4.7" })).rejects.toMatchObject({ code: "unavailable" });
});

it("keeps received Unicode, punctuation and whitespace verbatim within verse-per-line text", async () => {
  const { transport, client, provider } = setup();
  const first = "“LORD,”\r\n\u00a0e\u0301 / <literal> & words.\n";
  const second = " «Otra voz»; בְּ/רֵאשִׁ֖יתבָּרָ֣א ";
  transport.mockResolvedValue(Response.json({ translation: web, verses: [
    { book_id: "PSA", book: "Psalms", chapter: 23, verse: 1, text: first },
    { book_id: "PSA", book: "Psalms", chapter: 23, verse: 2, text: second },
  ] }));
  expect((await client.getPassage({ passageId: "PSA.23.1-2" })).text).toBe(first + "\n" + second);
  expect((await client.getPassage({ passageId: "PSA.23.1" })).text).toBe(first);
  const display = await provider.getPassage("web", "PSA.23.1-2");
  expect(display.html).toContain("“LORD,”\r\n\u00a0e\u0301 / &lt;literal&gt; &amp; words.\n");
  expect(display.html).toContain(second);
  expect(display.attribution).not.toContain("Plain-text extract:");
  expect(display.instructions).toContainEqual(expect.objectContaining({ code: "bible-api-source", text: expect.stringContaining("Plain-text extract:") }));
});

// Bounded live responses checked 2026-11-16. These editions have deliberately
// different internal whitespace and rights; do not infer or borrow missing titles.
it.each([
  { item: web, book: "Psalms", chapter: 23, texts: ["Yahweh is my shepherd:\nI shall lack nothing.", "He makes me lie down in green pastures.\nHe leads me beside still waters."] },
  { item: { identifier: "vbl", name: "Versión Biblia Libre / Spanish Free Bible Version", language: "Spanish", language_code: "spa", license: "CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/); © 2018–2020 Jonathan Gallagher y Shelly Barrios de Avila" }, book: "Salmos", chapter: 23, texts: ["El Señor es mi pastor, y por ello tengo todo lo que necesito.", "Me da descanso en verdes pastos. Me guía a corrientes tranquilas."] },
  { item: { ...web, identifier: "kjv", name: "King James Version" }, book: "Psalms", chapter: 3, texts: ["LORD, how are they increased that trouble me! many\nare they that rise up against me.", "Many\nthere be which say of my soul,\nThere is no help for him in God. Selah."] },
  { item: { identifier: "korean", name: "Korean Revised Version (1952/1961)", language: "Korean", language_code: "kor", license: "Public Domain" }, book: "요한 복음", chapter: 3, texts: ["바리새인 중에 니고데모라 하는 사람이 있으니 유대인의 관원이라", "그가 밤에 예수께 와서 가로되 랍비여 우리가 당신은 하나님께로서 오신 선생인 줄 아나이다 하나님이 함께 하시지 아니하시면 당신의 행하시는 이 표적을 아무라도 할 수 없음이니이다"] },
])("separates $item.identifier source credits from SDK guidance without changing Scripture", async ({ item, book, chapter, texts }) => {
  const { transport, client, native, provider } = setup();
  const bookId = item.identifier === "korean" ? "JHN" : "PSA";
  const passageId = `${bookId}.${chapter}.1-2`;
  transport.mockResolvedValue(Response.json({ translation: item, verses: texts.map((text, index) => ({ book_id: bookId, book, chapter, verse: index + 1, text })) }));
  const data = await client.getPassage({ versionId: item.identifier, passageId });
  expect(data.text).toBe(texts[0] + "\n" + texts[1]);
  expect(data.source.versionId).toBe(item.identifier);
  expect(data.version.title).toBe(item.name);
  expect(data.attribution.text).toBe(`${item.name}. ${item.license} · Source: Bible API`);
  expect(data.licenses[0].name).toBe(item.license);
  expect(data.instructions).toContainEqual(expect.objectContaining({ code: "bible-api-source", level: "notice", text: expect.stringContaining("Psalm superscriptions") }));
  expect(data.instructions.find(({ code }) => code === "bible-api-source")?.text).not.toContain("Preserve the visible source-format notice");
  expect(await Effect.runPromise(native.getPassage({ versionId: item.identifier, passageId }))).toEqual(data);
  const display = await provider.getPassage(item.identifier, passageId);
  expect(display.attribution).toBe(data.attribution.text);
  expect(display.attributionHtml).toContain(item.name);
  expect(display.attributionHtml).toContain(item.license);
  if (item.identifier === "web") {
    expect(display.credit).toEqual({
      inline: true,
      editionHtml: '<a data-credit="translation" href="https://github.com/seven1m/open-bibles#translation-details">World English Bible</a>',
      providerHtml: '<a data-credit="provider" href="https://bible-api.com">bible-api.com</a>',
    });
  } else expect(display.credit?.editionHtml).toContain(item.license);
  expect(display.attributionHtml).not.toContain("Plain-text extract:");
  expect(display.instructions).toEqual(data.instructions);
});

it("keeps edition-specific rights and Hebrew warnings outside unaltered Scripture", async () => {
  const { transport, provider, client } = setup();
  const text = "בְּ/רֵאשִׁ֖יתבָּרָ֣א";
  transport.mockResolvedValue(Response.json({ translation: hebrew, verses: [{ book_id: "GEN", book: "בראשית", chapter: 1, verse: 1, text }] }));
  const data = await client.getPassage({ versionId: "leningrad", passageId: "GEN.1.1" });
  expect(data.text).toBe(text);
  expect(data.display).toMatchObject({ language: "he", direction: "rtl" });
  expect(data.instructions).toContainEqual(expect.objectContaining({ code: "bible-api-hebrew-source", text: expect.stringContaining("joined words and slash markers") }));
  expect(data.attribution.text).toContain("Source text warning:");
  const display = await provider.getPassage("leningrad", "GEN.1.1");
  expect(display.html).toContain(text);
  expect(display.html).not.toContain("Source text warning:");
  expect(display.attributionHtml).toContain("Source text warning:");
  expect(display.instructions).toEqual(data.instructions);
  expect(display.licenses).toEqual(data.licenses);
  expect(display.direction).toBe("rtl");
});

it("keeps the full notice when the hosted web ID has a different title", async () => {
  const { provider, transport } = setup();
  transport.mockResolvedValue(Response.json(chapter({ ...web, name: "Another edition" })));
  const display = await provider.getPassage("web", "JHN.3.1");
  expect(display.credit?.editionHtml).toContain("Public Domain");
  expect(display.instructions?.find(i => i.code === "bible-api-license")?.text).toContain("Preserve this edition's notice: Public Domain");
});

it.each([
  "Public Domain",
  "CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/); © 2018 AudioBiblia.org / Irma Flores",
  spanish.license,
  "Custom terms: permission must be obtained from the publisher",
])("preserves the full license notice without inventing permissions: %s", async (license) => {
  const { client, provider, transport } = setup();
  transport.mockResolvedValue(Response.json(chapter({ ...web, license })));
  const data = await client.getPassage({ passageId: "JHN.3.1" });
  expect(data.attribution.text).toContain(license);
  expect(data.licenses[0].name).toBe(license);
  expect(data.licenses[0].restrictions).toBeUndefined();
  const display = await provider.getPassage("web", "JHN.3.1");
  expect(display.attribution).toBe(data.attribution.text);
  if (license !== "Public Domain") expect(display.credit?.editionHtml).toContain(license);
  expect(display.attributionHtml).toContain('href="https://github.com/seven1m/open-bibles#translation-details"');
});

it.each([
  { ...chapter(), translation: spanish },
  { ...chapter(), verses: [{ ...chapter().verses[0], book_id: "ROM" }] },
  { ...chapter(), verses: [{ ...chapter().verses[0], chapter: 2 }] },
  { ...chapter(), verses: [chapter().verses[0], chapter().verses[0]] },
  { ...chapter(), verses: [...chapter().verses].reverse() },
  { ...chapter(), verses: [] },
])("rejects inconsistent successful chapter data without retaining it", async (payload) => {
  const { client, transport } = setup();
  transport.mockResolvedValueOnce(Response.json(payload));
  await expect(client.getPassage({ passageId: "JHN.3.1" })).rejects.toMatchObject({ code: "invalid_response" });
  expect((await client.getPassage({ passageId: "JHN.3.1" })).text).toBe("First.\nSecond line.");
});

it.each([[429, "rate_limit"], [404, "unavailable"], [401, "unavailable"], [403, "unavailable"], [500, "network"]] as const)("classifies HTTP %s before decoding HTML, without automatic retries", async (status, code) => {
  const { client, transport } = setup();
  transport.mockImplementation(async () => new Response("<h1>Upstream failure</h1>", { status }));
  await expect(client.getPassage({ passageId: "JHN.3.1" })).rejects.toMatchObject({ code });
  expect(transport).toHaveBeenCalledTimes(1);
});

it("does not retry opaque CORS errors or cache malformed JSON", async () => {
  const { client, transport } = setup();
  transport.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  await expect(client.getPassage({ passageId: "JHN.3.1" })).rejects.toMatchObject({ code: "network" });
  expect(transport).toHaveBeenCalledTimes(1);
  transport.mockResolvedValueOnce(new Response("not json"));
  await expect(client.getPassage({ passageId: "JHN.3.1" })).rejects.toMatchObject({ code: "invalid_response" });
  transport.mockResolvedValueOnce(new Response(""));
  await expect(client.getPassage({ passageId: "JHN.3.1" })).rejects.toMatchObject({ code: "invalid_response" });
  // A connection dropped mid-body is a network failure, not bad data.
  transport.mockResolvedValueOnce(new Response(new ReadableStream({ start(controller) {
    controller.enqueue(new TextEncoder().encode('{"translation"'));
    controller.error(new TypeError("terminated"));
  } })));
  await expect(client.getPassage({ passageId: "JHN.3.1" })).rejects.toMatchObject({ code: "network" });
  expect(transport).toHaveBeenCalledTimes(4);
  expect((await client.getPassage({ passageId: "JHN.3.1" })).text).toBe("First.\nSecond line.");
});

it.effect("coalesces data and display requests with an original deadline, then refreshes on TTL or purge", () => Effect.gen(function*() {
  const { provider, transport, native } = setup();
  const start = Date.parse("2026-11-14T12:00:00Z");
  yield* TestClock.setTime(start);
  const [first, display] = yield* Effect.all([
    native.getPassage({ passageId: "JHN.3.1" }), provider.effects.getPassageDisplay("web", "JHN.3.2-4"),
  ], { concurrency: "unbounded" });
  expect(transport).toHaveBeenCalledTimes(1);
  expect(first.cache?.expiresAt).toBe(start + 86_400_000);
  expect(display.cache).toEqual(first.cache);
  yield* TestClock.adjust("23 hours");
  expect((yield* provider.effects.getPassageDisplay("web", "JHN.3.4")).cache).toEqual(first.cache);
  yield* TestClock.adjust("2 hours");
  const after = yield* native.getPassage({ passageId: "JHN.3.1" });
  expect(after.cache?.expiresAt).toBe(start + 49 * 3_600_000);
  expect(transport).toHaveBeenCalledTimes(2);
  yield* native.clearCache();
  yield* native.getPassage({ passageId: "JHN.3.1" });
  expect(transport).toHaveBeenCalledTimes(3);
}));

it("aborts the upstream request when interrupted or past the request deadline, without caching either", async () => {
  const { client, native, transport } = setup();
  const signals: AbortSignal[] = [];
  transport.mockImplementation((_input, init) => new Promise<Response>((_resolve, reject) => {
    const signal = init!.signal!;
    signals.push(signal);
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  }));
  const fiber = Effect.runFork(native.getPassage({ passageId: "JHN.3.1" }));
  await vi.waitFor(() => expect(signals).toHaveLength(1));
  await Effect.runPromise(Fiber.interrupt(fiber));
  expect(signals[0].aborted).toBe(true);
  const timedOut = native.getPassage({ passageId: "JHN.3.1" }).pipe(Effect.provideService(RequestPolicy, { timeout: "20 millis", retries: 2 }));
  await expect(Effect.runPromise(Effect.flip(timedOut))).resolves.toMatchObject({ code: "timeout" });
  expect(signals[1].aborted).toBe(true);
  expect(transport).toHaveBeenCalledTimes(2);
  transport.mockImplementation(async () => Response.json(chapter()));
  expect((await client.getPassage({ passageId: "JHN.3.1" })).text).toBe("First.\nSecond line.");
});

it.effect("blocks mirror redirects even when the host follows them, without changing hosted requests", () => Effect.gen(function*() {
  const { transport, provider } = setup();
  const mirror = createBibleApiProvider({ baseUrl: "https://mirror.example" });
  transport.mockImplementationOnce(async (_, init) => {
    if (init?.redirect === "error") throw new TypeError("Redirect blocked");
    return Response.json(chapter());
  });
  const read = (source: typeof provider) => source.effects.getPassageDisplay("web", "JHN.3.1").pipe(Effect.provideService(FetchInit, { redirect: "follow" }));
  expect(yield* Effect.flip(read(mirror))).toMatchObject({ code: "network" });
  expect(transport).toHaveBeenCalledTimes(1);
  yield* read(provider);
  expect(transport.mock.lastCall![1]?.redirect).toBe("follow");
}));

it("preserves self-hosted base paths, tolerates catalogs without urls and isolates provider instances", async () => {
  const { transport, client } = setup();
  const provider = createBibleApiProvider({ baseUrl: "https://example.com/mount/" });
  const hosted = createScriptureClient({ provider });
  const first = await hosted.getPassage({ passageId: "JHN.3.1" });
  expect(first.source.url).toBe("https://example.com/mount/data/web/JHN/3");
  const { credit } = await provider.getPassage("web", "JHN.3.1");
  expect(credit?.editionHtml).toContain("Public Domain");
  expect(credit?.providerHtml).toBe('<a data-credit="provider" href="https://example.com/mount">Bible API</a>');
  const [input, init] = transport.mock.lastCall!;
  expect(String(input)).toBe("https://example.com/mount/data/web/JHN/3");
  // A plain GET without trace headers stays a CORS simple request.
  expect(init).toMatchObject({ method: "GET" });
  expect(Object.keys(init!.headers!)).toEqual([]);
  expect(await hosted.listVersions()).toHaveLength(3);
  expect(String(transport.mock.lastCall![0])).toBe("https://example.com/mount/data");
  expect(transport.mock.lastCall![1]?.redirect).toBe("error");
  transport.mockResolvedValue(Response.json({ ...chapter(), verses: [{ ...chapter().verses[0], text: "A separate source." }] }));
  expect((await client.getPassage({ passageId: "JHN.3.1" })).text).toBe("A separate source.");
  expect((await hosted.getPassage({ passageId: "JHN.3.1" })).text).toBe("First.\nSecond line.");
  await expect(hosted.getPassage({ passageId: "JHN.3.1", versionId: ".." })).rejects.toMatchObject({ code: "unavailable" });
  expect(() => createBibleApiProvider({ baseUrl: "https://user:password@example.com" })).toThrow(TypeError);
});

it("has no native daily calendar and only uses AO Lab's calendar when explicitly requested", async () => {
  const { client, transport } = setup();
  expect(client.capabilities.verseOfTheDay).toBe(false);
  await expect(client.getVerseOfTheDay()).rejects.toMatchObject({ code: "unsupported" });
  expect(transport).not.toHaveBeenCalled();
  stubAOLab(() => ({ verses: [{ book: "JHN", chapter: 3, verse: 2, endVerse: 4, categories: [] }] }));
  const daily = await client.getVerseOfTheDay({ calendarSource: "ao-lab", date: "2026-11-14" });
  expect(daily.calendarSource.provider).toBe("helloao");
  expect(daily.passage).toMatchObject({ provider: "bible-api", passageId: "JHN.3.2-4", text: "<script>literal</script> & words.\nLast." });
});
