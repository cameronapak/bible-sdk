import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createScriptureClient } from "./data";
import { createScriptureClient as createEffectClient, scripture } from "./data-effect";
import { createAOLabProvider, createYouVersionProvider } from "./providers";
import { createBibleApiProvider } from "./providers/bible-api";
import { stubAOLab } from "./test/ao-lab-fetch";
import { stubYouVersion } from "./test/youversion-fetch";

afterEach(() => vi.restoreAllMocks());

const ref = { passageId: "JHN.3.16" };
const selection = { ...ref, recordingId: "reader" };
const url = "https://example.org/audio.mp3";
const provider = createYouVersionProvider({ yvpPublicAppKey: "test" });
const item = { id: "temporary", stable_id: "reader", title: "Reading", bible_ids: [3034], has_timings: true, copyright: "Credit" };
const cue = { passage_id: ref.passageId, start_ms: 130, end_ms: 500 };
const chapter = { passage_id: "JHN.3", duration_ms: 1500, playback_sources: [{ format: "mp3", url }], timings: [cue] };

it("rechecks the YouVersion stable ID and uses the latest route ID with reporting headers", async () => {
  let id = "first";
  const requests = stubYouVersion((path, request) => {
    if (path !== "/audio-bibles") return chapter;
    return request.searchParams.has("page_token") ? { data: [{ ...item, id }] }
      : { data: [{ ...item, stable_id: "other" }], next_page_token: "next" };
  });
  const native = createEffectClient({ provider });
  const effect = scripture.listRecordings(ref).pipe(Effect.provide(native.layer));
  expect(requests).toHaveLength(0);
  const list = await Effect.runPromise(effect);
  expect(list.map(r => r.recordingId)).toEqual(["other", "reader"]);
  expect(list[1]).toEqual({ provider: provider.id, versionId: "3034", recordingId: "reader", title: "Reading", copyright: "Credit", hasTimings: true });
  expect(requests[1].url.searchParams.get("bible_id")).toBe("3034");
  expect(requests[1].url.searchParams.get("page_token")).toBe("next");
  id = "second";
  const audio = await createScriptureClient({ provider }).getAudio(selection);
  expect(audio).toMatchObject({ copyright: "Credit", scope: { kind: "clip", startMs: 130, endMs: 500 }, delivery: { kind: "stream", sources: chapter.playback_sources } });
  expect(requests.at(-1)?.url.pathname).toBe("/v1/audio-bibles/second/books/JHN/chapters/3");
  const before = requests.length;
  await Effect.runPromise(native.getAudio({ ...ref, recordingId: "other" }));
  expect(requests.length - before).toBe(2); // No second catalog page for a first-page recording.
  expect(requests.every(r => r.headers.has("X-YVP-Sdk") && r.headers.get("X-YVP-App-Key") === "test")).toBe(true);
});

it("rechecks the app’s current catalog before authorizing playback", async () => {
  let accessible = true;
  stubYouVersion(path => path === "/audio-bibles" ? { data: accessible ? [item] : [] } : chapter);
  const use = { ...selection, use: "stream" } as const;
  const automatic = createScriptureClient({ provider });
  expect(await automatic.checkUsage(use)).toMatchObject({ canPlay: true, basis: "provider" });
  accessible = false;
  await expect(automatic.checkUsage(use)).rejects.toMatchObject({ code: "unavailable" });
});

it("requires an app-specific playable chapter on the official API, even without a notice", async () => {
  let playable = false;
  const requests = stubYouVersion(path => path === "/audio-bibles" ? { data: [{ ...item, copyright: null }] }
    : playable ? chapter : { ...chapter, playback_sources: [] });
  const use = { ...selection, use: "stream" } as const;
  const client = createEffectClient({ provider });
  await expect(Effect.runPromise(client.checkUsage(use))).rejects.toMatchObject({ code: "unavailable" });
  playable = true;
  expect(await Effect.runPromise(client.checkUsage(use))).toMatchObject({ basis: "provider", canPlay: true });
  expect(requests).toHaveLength(4);
  const mirror = createYouVersionProvider({ yvpPublicAppKey: "test", yvpApiHost: "api.example.test" });
  expect(await createScriptureClient({ provider: mirror }).checkUsage(use)).toMatchObject({ canPlay: false, basis: "unverified" });
});

it("uses AO Lab’s hosted BSB mapping across chapters without extending it to other recordings", async () => {
  stubAOLab(path => {
    const number = path.endsWith("/9.json") ? 9 : 8;
    return {
      translation: { id: path.split("/")[1], name: "Edition", language: "eng", licenseUrl: "https://berean.bible/" },
      book: { name: "Romans" }, chapter: { number, content: [{ type: "verse", number: 1, content: ["Text"] }] },
      thisChapterAudioLinks: {
        souer: `https://audio.bible.helloao.org/api/BSB/ROM/${number}/audio/souer.mp3`,
        david: "https://audio.bible.helloao.org/api/BSB/ROM/9/audio/david.mp3",
      },
    };
  });
  const use = { passageId: "ROM.8", recordingId: "souer", use: "stream" } as const;
  const client = createScriptureClient();
  for (const versionId of ["BSB", "AAB"]) {
    expect(await client.checkUsage({ ...use, versionId })).toMatchObject({ canPlay: true, basis: "provider", recordingTitle: "Berean Standard Bible" });
    expect(await client.getAudio({ versionId, passageId: "ROM.9", recordingId: "souer" })).toMatchObject({
      usage: { canPlay: true, basis: "provider" },
      delivery: { kind: "stream", sources: [{ url: "https://audio.bible.helloao.org/api/BSB/ROM/9/audio/souer.mp3" }] },
    });
  }
  expect((await client.checkUsage({ ...use, versionId: "OTHER" })).canPlay).toBe(false);
  expect((await client.checkUsage({ ...use, recordingId: "david" })).canPlay).toBe(false);
});

it("requires reporting and full credits for native API.Bible streams too", async () => {
  const resource = {
    recordingId: "reader", title: "Reading", copyright: "Studio", timings: [],
    reporting: { kind: "api-bible-fums", token: "report" },
    delivery: { kind: "stream", sources: [{ format: "mp3", url }] },
    playback: { status: "allowed", copyrightUrl: "https://example.org/rights", reportingHandled: true },
  } as const;
  for (const change of [{}, { reporting: undefined }, { reporting: { ...resource.reporting, token: " " } },
    { copyright: " " }, { playback: { ...resource.playback, reportingHandled: false } }]) {
    const client = createEffectClient({ provider: { ...provider.effects, id: "api-bible", audio: {
      listRecordings: () => Effect.succeed([]), getAudio: () => Effect.succeed({ ...resource, ...change }),
    } } });
    const usage = await Effect.runPromise(client.checkUsage({ ...selection, use: "stream" }));
    expect(usage.canPlay).toBe(Object.keys(change).length === 0);
  }
});

it("distinguishes unsupported, empty, stale, and mismatched catalogs", async () => {
  const unsupported = createScriptureClient({ provider: createBibleApiProvider() });
  expect(unsupported.capabilities.audio).toBe(false);
  await expect(unsupported.listRecordings(ref)).rejects.toMatchObject({ code: "unsupported" });
  const client = createScriptureClient({ provider });
  let catalog: unknown;
  const requests = stubYouVersion(() => catalog);
  await expect(client.getAudio({ ...selection, passageId: "JHN.3.16-4.2" })).rejects.toMatchObject({ code: "unsupported" });
  await expect(client.getAudio({ ...ref, recordingId: "" })).rejects.toMatchObject({ code: "unavailable" });
  expect(requests).toHaveLength(0);
  expect(await client.listRecordings(ref)).toEqual([]);
  catalog = { data: [item] };
  await expect(client.getAudio({ ...ref, recordingId: item.id })).rejects.toMatchObject({ code: "unavailable" });
  catalog = { data: [{ ...item, bible_ids: [111] }] };
  await expect(client.listRecordings(ref)).rejects.toMatchObject({ code: "invalid_response" });
  expect(requests.every(r => r.url.pathname === "/v1/audio-bibles")).toBe(true);
});

it("rejects non-chapter IDs before native audio operations contact a provider", async () => {
  const paths = stubAOLab(() => ({}));
  const audio = createAOLabProvider().effects.audio!;
  for (const [id, code] of [["GEN.INTRO", "unsupported"], ["JHN.3.16-4.2", "unsupported"], ["JHN.3.16", "invalid_reference"], ["JHN.3.16-17", "invalid_reference"]]) {
    await expect(Effect.runPromise(audio.listRecordings("BSB", id))).rejects.toMatchObject({ code });
    await expect(Effect.runPromise(audio.getAudio("BSB", id, "reader"))).rejects.toMatchObject({ code });
  }
  expect(paths).toEqual([]);
});

it("never splits joined verses or invents missing timings", async () => {
  const joined = { ...cue, passage_id: "JHN.3.16+JHN.3.17" };
  const timings = [joined, { passage_id: "JHN.3.19", start_ms: 600, end_ms: 900 }];
  stubYouVersion(path => path === "/audio-bibles" ? { data: [item] } : { ...chapter, timings });
  const client = createScriptureClient({ provider });
  expect((await client.getAudio(selection)).scope.kind).toBe("chapter");
  expect((await client.getAudio({ ...selection, passageId: "JHN.3.16-17" })).scope).toMatchObject({ kind: "clip", endMs: 500 });
  expect((await client.getAudio({ ...selection, passageId: "JHN.3.16-19" })).scope.kind).toBe("chapter");
});

it("keeps the original selection while loading, ignores unknown formats and bounds the final cue", async () => {
  const options = { ...selection };
  stubYouVersion(path => {
    if (path === "/audio-bibles") {
      options.recordingId = "other";
      options.passageId = "ROM.8.1";
      return { data: [item] };
    }
    return { ...chapter, playback_sources: [{ format: "future", url }, ...chapter.playback_sources], timings: [{ ...cue, end_ms: 1502 }] };
  });
  expect(await createScriptureClient({ provider }).getAudio(options)).toMatchObject({
    requestedPassageId: ref.passageId, delivery: { sources: chapter.playback_sources }, hasTimings: true,
    scope: { kind: "clip", passageId: ref.passageId, endMs: 1500 }, timings: [{ endMs: 1500 }],
  });
});

it.each([
  { timings: [{ ...cue, end_ms: 130 }] }, { timings: [{ ...cue, passage_id: "JHN.4.1" }] },
  { timings: [cue, { ...cue, passage_id: "JHN.3.17" }] }, { timings: [cue, {}] }, { timings: null },
  { timings: [cue, { passage_id: "JHN.3.17", start_ms: 1501, end_ms: 1502 }] },
])("keeps playable chapters without trusting bad timings %j", async changes => {
  stubYouVersion(path => path === "/audio-bibles" ? { data: [item] } : { ...chapter, ...changes });
  expect(await createScriptureClient({ provider }).getAudio(selection)).toMatchObject({
    scope: { kind: "chapter", passageId: "JHN.3" }, timings: [], hasTimings: false,
  });
});

it.each([
  { playback_sources: [{ format: "mp3", url: "https:example.org" }] },
  { passage_id: "JHN.4" }, { playback_sources: [{ format: "mp3", url: "javascript:bad" }] },
])("rejects inconsistent media %j", async changes => {
  stubYouVersion(path => path === "/audio-bibles" ? { data: [item] } : { ...chapter, ...changes });
  await expect(createScriptureClient({ provider }).getAudio(selection)).rejects.toMatchObject({ code: "invalid_response" });
});

it("uses chapter cues even when the catalog timing hint is malformed", async () => {
  stubYouVersion(path => path === "/audio-bibles" ? { data: [{ ...item, has_timings: "yes" }] } : chapter);
  const client = createScriptureClient({ provider });
  expect((await client.listRecordings(ref))[0].hasTimings).toBeUndefined();
  expect((await client.getAudio(selection)).hasTimings).toBe(true);
});

it("keeps AO Lab joined verses together when resolving a clip", async () => {
  const versionId = "por_tft";
  stubAOLab(path => path.endsWith("audioTimings.json") ? {
    translationId: versionId, bookId: "MAT", chapterNumber: 7, reader: "reader", audioLink: url, verses: [1, 5],
  } : {
    translation: { id: versionId, name: "Edition", language: "por", textDirection: "ltr", licenseUrl: "https://example.org/" },
    book: { name: "Mateus" }, chapter: { number: 7, content: [13, 15].map(number => ({ type: "verse", number, content: ["Text"] })) },
    thisChapterAudioLinks: { reader: url }, thisChapterAudioTimings: { reader: "timings" },
  });
  const client = createScriptureClient();
  const options = { versionId, recordingId: "reader", passageId: "MAT.7.13" };
  expect((await client.getAudio(options)).scope.kind).toBe("chapter");
  expect((await client.getAudio({ ...options, passageId: "MAT.7.13-14" })).scope).toMatchObject({ kind: "clip", startMs: 1000, endMs: 5000 });
});

it("uses only the selected AO Lab reader's starts and leaves the final end open", async () => {
  const data = { translationId: "BSB", bookId: "JHN", chapterNumber: 3, reader: "reader", audioLink: url, verses: [1.025, 4.5] };
  const paths = stubAOLab(path => path.endsWith("audioTimings.json") ? data : {
    translation: { id: "BSB", name: "Edition", language: "eng", textDirection: "ltr", licenseUrl: "https://example.org/" },
    book: { name: "John" }, chapter: { number: 3, content: [16, 17].map(number => ({ type: "verse", number, content: ["Text"] })) },
    thisChapterAudioLinks: { reader: url, other: "https://example.org/other.mp3", broken: "https://example.org/broken.mp3" },
    thisChapterAudioTimings: { reader: "/api/BSB/JHN/3.reader.audioTimings.json", broken: null },
  });
  const client = createScriptureClient();
  expect(await client.listRecordings(ref)).toMatchObject([{ hasTimings: true }, { hasTimings: false }, { hasTimings: undefined }]);
  expect((await client.getAudio({ ...ref, recordingId: "broken" })).scope.kind).toBe("chapter");
  expect((await client.getAudio({ ...ref, recordingId: "other" })).scope.kind).toBe("chapter");
  expect(paths).toEqual(["/BSB/JHN/3.json"]);
  expect((await client.getAudio(selection)).scope).toMatchObject({ kind: "clip", startMs: 1025, endMs: 4500 });
  expect(paths.at(-1)).toBe("/BSB/JHN/3.reader.audioTimings.json");
  expect((await client.getAudio({ ...selection, passageId: "JHN.3.17" })).scope).toMatchObject({ startMs: 4500, endMs: null });
  data.verses.pop();
  expect(await client.getAudio(selection)).toMatchObject({ scope: { kind: "chapter" }, timings: [], hasTimings: false });
  data.verses.push(4.5);
  data.reader = "other";
  expect((await client.getAudio(selection)).timings).toEqual([]);
});
