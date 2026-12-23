import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createScriptureClient } from "./data";
import { createScriptureClient as createEffectClient, scripture, type BibleDataProvider } from "./data-effect";
import { createAOLabProvider } from "./providers";
import { localSearch } from "./local-search";

const index = {
  format: 1, provider: "helloao", edition: "BSB", revision: "a".repeat(64), credit: "Berean Standard Bible",
  refs: ["LUK.19.41", "JHN.11.35", "JHN.11.36"], books: { LUK: "Luke", JHN: "John" }, lengths: [10, 2, 8],
  postings: { jesus: [0, 1], wept: [0, 1], went: [2], jerusalem: [0] },
};
const hit = { sourceId: "JHN.11.35", passageId: "JHN.11.35", reference: "John 11:35" };
afterEach(() => vi.unstubAllGlobals());

it("shares one lazy offline load between Promise, Effect and Layer, and clears it explicitly", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const loader = vi.fn(async () => ({ default: index }));
  const search = localSearch({ index: loader });
  const client = createScriptureClient({ search });
  const native = createEffectClient({ search });
  const program = scripture.search({ query: "wept JESYS" }).pipe(Effect.provide(native.layer));
  expect(loader).not.toHaveBeenCalled();
  expect(client.capabilities.search).toEqual({ passages: { scope: "version" } });
  const [first, second] = await Promise.all([client.search({ query: "jeuss wept" }), Effect.runPromise(program)]);
  expect(first).toMatchObject({ provider: "helloao", versionId: "BSB", kind: "passages", total: 2, nextCursor: null });
  expect(first.items).toEqual([hit, { sourceId: "LUK.19.41", passageId: "LUK.19.41", reference: "Luke 19:41" }]);
  expect(second.items).toEqual(first.items);
  for (const query of ["jsus wept", "jessus wept", "jesup WEPT", "john 11:35", "JHN.11.35"]) {
    expect((await client.search({ query })).items[0]).toEqual(hit);
  }
  for (const query of ["john 11:37", "jesus went", "js", "!!!"]) {
    expect((await client.search({ query })).items).toEqual([]);
  }
  expect(loader).toHaveBeenCalledTimes(1);
  await client.clearCache();
  await Effect.runPromise(native.search({ query: "jesus" }));
  expect(loader).toHaveBeenCalledTimes(2);
  expect(fetch).not.toHaveBeenCalled();
});

it("honors explicit local selection without falling back after failure", async () => {
  const run = vi.fn(() => Effect.succeed({ kind: "passages" as const, items: [] }));
  const provider: BibleDataProvider = { ...createAOLabProvider().effects, search: { capabilities: { passages: { scope: "version" } }, run } };
  const loader = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ ...index, format: 0 }).mockResolvedValue(index);
  const client = createScriptureClient({ provider, search: localSearch({ index: loader, fuzzy: false }) });
  await expect(client.search({ query: "jesus" })).rejects.toMatchObject({ code: "network" });
  await expect(client.search({ query: "jesus" })).rejects.toMatchObject({ code: "invalid_response" });
  expect((await client.search({ query: "jesys" })).items).toEqual([]);
  expect((await client.search({ query: "jesus" })).items).toHaveLength(2);
  expect(run).not.toHaveBeenCalled();
  await createScriptureClient({ provider }).search({ query: "jesus" });
  expect(run).toHaveBeenCalledOnce();
});

it("rejects unrelated searches before calling a loader", async () => {
  const loader = vi.fn(async () => index);
  const search = localSearch({ index: loader });
  const client = createEffectClient({ search });
  for (const input of [{ versionId: "ENGWEBP" }, { kind: "images" as const }, { apiBible: { range: "ROM" } }, { pageSize: 2 }]) {
    await expect(Effect.runPromise(scripture.search({ query: "joy", ...input }).pipe(Effect.provide(client.layer)))).rejects.toMatchObject({ code: "unsupported" });
  }
  const provider: BibleDataProvider = { ...createAOLabProvider().effects, id: "other" };
  const other = createScriptureClient({ provider, search });
  expect(other.capabilities.search).toBe(false);
  await expect(other.search({ query: "joy" })).rejects.toMatchObject({ code: "unsupported" });
  expect(loader).not.toHaveBeenCalled();
});

it("rejects broken indexes rather than returning misleading hits", async () => {
  for (const change of [{ edition: "WEB" }, { provider: "other" }, { revision: "b".repeat(64) }, { books: {} },
    { lengths: [1] }, { refs: ["A", "B", "C"] }, { postings: { jesus: [0, 0, 1, 1] } }, { postings: { jesus: [0, 1, 1, 1] } }]) {
    const client = createScriptureClient({ search: localSearch({ index: { ...index, ...change }, revision: index.revision }) });
    await expect(client.search({ query: "jesus" })).rejects.toMatchObject({ code: "invalid_response" });
  }
});
