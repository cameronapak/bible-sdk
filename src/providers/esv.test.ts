import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Effect } from "effect";
import { createScriptureClient } from "../data.js";
import { createScriptureClient as createEffectClient } from "../data-effect.js";
import { createEsvProvider } from "./esv.js";

// Invented data only. Never record Crossway responses or read credentials from the environment.
const fetchStub = vi.fn<typeof fetch>();
beforeEach(() => { vi.stubGlobal("fetch", fetchStub.mockReset()); });
afterEach(() => { vi.unstubAllGlobals(); });
const provider = () => createEsvProvider({ apiKey: "synthetic-token" });
const sample = "Paper <kite> & string.\n  Blue balloon.";
const reply = (start: number, end: number) => Response.json({ parsed: [[start, end]], passages: [`${sample} (ESV)\n`] });

it("keeps keys server-side and resolves discovery and permissions without fetching text", async () => {
  expect(() => createEsvProvider({ apiKey: " " })).toThrow(/private/);
  const client = createScriptureClient({ provider: provider() });
  expect(await client.listVersions()).toMatchObject([{ id: "ESV" }]);
  expect(await client.listBooks()).toHaveLength(66);
  expect((await client.listChapters({ bookId: "JHN" })).at(-1)?.passageId).toBe("JHN.21");
  expect(await client.getUsage()).toMatchObject({ commercial: { status: "prohibited" }, cache: { status: "conditional" },
    ai: { training: { status: "prohibited" }, prompt: { status: "prohibited", reason: expect.stringContaining("TTS") } } });
  await expect(client.getPassage({ versionId: "BSB", passageId: "JHN.3" })).rejects.toMatchObject({ code: "unavailable" });
  vi.stubGlobal("window", {});
  expect(provider).toThrow(/server/);
  expect(fetchStub).not.toHaveBeenCalled();
});

it("requests text for data and sanitizes native HTML without losing formatting or linked credit", async () => {
  const html = `<h3>Paper</h3><p onclick="bad()"><b class="verse-num" id="bad">36</b> <em>Blue</em><br>
    <a href="javascript:bad()">kite</a><img src="bad"><script>bad()</script><span style="display:none">string</span>
    (<a href="https://www.esv.org/">ESV</a>)</p>`;
  fetchStub.mockResolvedValueOnce(reply(43003036, 43004002)).mockResolvedValueOnce(Response.json({ parsed: [[43003036, 43004002]], passages: [html] }));
  const source = provider();
  const passageId = "JHN.3.36-4.2";
  const data = await createScriptureClient({ provider: source }).getPassage({ passageId });
  expect(data.text).toBe(sample);
  expect(data.attribution.text).toContain("(ESV)");
  expect(data.instructions).toContainEqual(expect.objectContaining({ code: "esv-no-ai", level: "required" }));
  const display = await source.getPassage("ESV", passageId);
  expect(display.html).toContain('<h3 class="scripture-heading">Paper</h3><p><b class="scripture-verse-number">36</b> <em>Blue</em><br');
  expect(display.html).toContain('(<a href="https://www.esv.org/">ESV</a>)');
  expect(display.html).not.toMatch(/bad|onclick|style=|script>|javascript:|<img/);
  expect(display.instructions).not.toContainEqual(expect.objectContaining({ code: "plain-text-limits" }));
  expect(display.attributionHtml).toContain('href="https://www.esv.org/">English Standard Version (ESV)</a>');
  expect(fetchStub).toHaveBeenCalledTimes(2);
  const [url, init] = fetchStub.mock.calls[0];
  expect(new URL(String(url)).pathname).toBe("/v3/passage/text/");
  const displayUrl = new URL(String(fetchStub.mock.calls[1][0]));
  expect(displayUrl.pathname).toBe("/v3/passage/html/");
  expect(Object.fromEntries(displayUrl.searchParams)).toMatchObject({ "include-verse-numbers": "true", "include-headings": "true", "include-audio-link": "false" });
  expect(new URL(String(url)).searchParams.get("q")).toBe("John 3:36-4:2");
  expect(init).toMatchObject({ redirect: "error", cache: "no-store" });
  expect(new Headers(init?.headers).get("authorization")).toBe("Token synthetic-token");
  expect(JSON.stringify([data, display, url, source])).not.toContain("synthetic-token");
});

it("rejects missing, hidden and empty HTML credit without falling back to text", async () => {
  const source = provider();
  for (const html of ["<p>Balloon</p>", "<p>Balloon<script>(ESV)</script></p>", "<h3>Title</h3><p><b>1</b> (ESV)</p>", "Balloon (ESV)"]) {
    fetchStub.mockResolvedValueOnce(Response.json({ parsed: [[43003016, 43003016]], passages: [html] }));
    await expect(source.getPassage("ESV", "JHN.3.16")).rejects.toMatchObject({ code: "invalid_response" });
  }
  expect(fetchStub).toHaveBeenCalledTimes(4);
});

it("checks 500 verses and half a book before sending a single native request", async () => {
  const client = createEffectClient({ provider: provider() });
  const read = (passageId: string) => Effect.runPromise(client.getPassage({ passageId }));
  for (const id of ["GEN.1.1-20.5", "JUD.1.1-13", "JUD.1", "JHN.3.37", "JHN.22"]) await expect(read(id)).rejects.toThrow();
  expect(fetchStub).not.toHaveBeenCalled();
  fetchStub.mockResolvedValueOnce(reply(1001001, 1020004)).mockResolvedValueOnce(reply(65001001, 65001012)).mockResolvedValueOnce(reply(43003001, 43003036));
  for (const id of ["GEN.1.1-20.4", "JUD.1.1-12", "JHN.3"]) expect((await read(id)).passageId).toBe(id);
});

it("fails closed without exposing transport errors, malformed bodies, missing credit or substituted endpoints", async () => {
  const source = provider();
  fetchStub.mockRejectedValueOnce(new Error("synthetic-token")).mockResolvedValueOnce(new Response("private-body"))
    .mockResolvedValueOnce(Response.json({ parsed: [[43003016, 43003016]], passages: ["private-body"] }))
    .mockResolvedValueOnce(reply(43003016, 43003017)).mockResolvedValueOnce(new Response("private-body", { status: 429 }));
  for (const code of ["network", "invalid_response", "invalid_response", "invalid_response", "rate_limit"]) {
    const error = await Effect.runPromise(Effect.flip(source.effects.getPassageData("ESV", "JHN.3.16")));
    expect(error.code).toBe(code);
    expect(JSON.stringify(error)).not.toMatch(/synthetic-token|private-body/);
  }
  expect(fetchStub).toHaveBeenCalledTimes(5);
});

it("pages quoted searches across Promise and Effect clients without exposing excerpts", async () => {
  const source = provider();
  const client = createScriptureClient({ provider: source });
  expect(client.capabilities.search).toEqual({ passages: { scope: "version", maxPageSize: 100 } });
  const query = '"paper & string"';
  const hit = (reference: string) => ({ reference, content: "private-body", extra: "private-field" });
  fetchStub.mockResolvedValueOnce(Response.json({ page: 1, total_pages: 2, total_results: 3, results: [hit("1 John 4:8"), hit("Psalm 1:1")] }))
    .mockResolvedValueOnce(Response.json({ page: 2, total_pages: 2, total_results: 3, results: [hit("Jude 3")] }));
  const first = await client.search({ query, pageSize: 2 });
  expect(first).toMatchObject({ provider: "esv", versionId: "ESV", kind: "passages", total: 3, items: [{ passageId: "1JN.4.8" }, { passageId: "PSA.1.1" }] });
  const second = await Effect.runPromise(createEffectClient({ provider: source }).search({ cursor: first.nextCursor! }));
  expect(second.nextCursor).toBeNull();
  expect(second.items).toEqual([{ sourceId: "JUD.1.3", passageId: "JUD.1.3", reference: "Jude 1:3" }]);
  expect(JSON.stringify([first, second])).not.toMatch(/private-|synthetic-token/);
  expect(fetchStub).toHaveBeenCalledTimes(2);
  for (const [index, [url, init]] of fetchStub.mock.calls.entries()) {
    const request = new URL(String(url));
    expect(request.origin + request.pathname).toBe("https://api.esv.org/v3/passage/search/");
    expect(Object.fromEntries(request.searchParams)).toEqual({ q: query, page: String(index + 1), "page-size": "2" });
    expect(init).toMatchObject({ cache: "no-store", redirect: "error" });
    expect(new Headers(init?.headers).get("authorization")).toBe("Token synthetic-token");
  }
});

it("rejects invalid searches before fetching and redacts malformed results", async () => {
  const client = createScriptureClient({ provider: provider() });
  const query = "paper";
  await expect(client.search({ query, pageSize: 101 })).rejects.toMatchObject({ code: "invalid_reference" });
  await expect(client.search({ query, versionId: "BSB" })).rejects.toMatchObject({ code: "unavailable" });
  await expect(client.search({ cursor: JSON.stringify({ provider: "esv", options: { query }, token: "2&extra" }) })).rejects.toMatchObject({ code: "invalid_reference" });
  expect(fetchStub).not.toHaveBeenCalled();
  const page = { page: 1, total_pages: 1, total_results: 1, results: [{ reference: "John 3:16", content: "private-body" }] };
  for (const change of [{ page: 2 }, { total_pages: 3 }, { results: [{ reference: "private-body" }] }, { results: [{ content: "private-body" }] }]) {
    fetchStub.mockResolvedValueOnce(Response.json({ ...page, ...change }));
    const error = await client.search({ query }).catch(error => error);
    expect(error).toMatchObject({ code: "invalid_response" });
    expect(JSON.stringify(error)).not.toContain("private-body");
  }
  fetchStub.mockResolvedValueOnce(Response.json({ page: 1, total_pages: 0, total_results: 0, results: [] }));
  expect(await client.search({ query, pageSize: 100 })).toMatchObject({ items: [], total: 0, nextCursor: null });
});

it("counts failed requests across clients sharing a provider even after clearing the cache", async () => {
  const source = provider();
  fetchStub.mockImplementation(async () => new Response(null, { status: 401 }));
  for (let i = 0; i < 60; i++) await expect(source.getPassage("ESV", "JHN.3.16")).rejects.toMatchObject({ code: "authentication" });
  const client = createScriptureClient({ provider: source });
  await client.clearCache();
  await expect(client.search({ query: "paper" })).rejects.toMatchObject({ code: "rate_limit" });
  await expect(client.getPassage({ passageId: "JHN.3.16" })).rejects.toMatchObject({ code: "rate_limit" });
  expect(fetchStub).toHaveBeenCalledTimes(60);
});
