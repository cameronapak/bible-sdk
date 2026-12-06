import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createBibleClient } from "@americanbible/api-bible-sdk";
import { createAOLabProvider } from "./ao-lab.js";
import { createApiBibleProvider } from "./api-bible.js";
import { createYouVersionProvider } from "./youversion.js";

afterEach(() => { vi.unstubAllGlobals(); });

const image = {
  id: "art/42", image_url: "https://cdn.example/art.jpg", passage_id: "JHN.3.16",
  attribution: "© YouVersion", language_tag: "en", width: 1080, height: 1920, aspect_ratio: 0.562,
};
const video = {
  id: "video/42", title: "John 3", language_tag: "en", passage_ids: ["JHN.3"],
  playback_sources: [{ url: "https://cdn.example/video.m3u8", format: "hls" }],
  playback_preview_sources: [], thumbnail: null,
};

it("uses YouVersion media collection and detail routes, preserving pagination and playback metadata", async () => {
  const fetch = vi.fn(async (url: string, _init?: RequestInit) => {
    switch (new URL(url).pathname) {
      case "/v1/images": return Response.json({ data: [image], next_page_token: "next+/=", total_size: 1 });
      case "/v1/images/art%2F42": return Response.json(image);
      case "/v1/videos": return new URL(url).searchParams.has("page_token")
        ? new Response(null, { status: 204 }) : Response.json({ data: [video], total_size: 1, next_page_token: "next+/=" });
      case "/v1/videos/video%2F42": return Response.json(video);
      default: throw new Error("Unexpected route");
    }
  });
  vi.stubGlobal("fetch", fetch);
  const provider = createYouVersionProvider({ yvpPublicAppKey: "test-key", yvpApiHost: "example.test" });
  const images = await provider.media.listImages({ passageId: "JHN.3.16", languageRanges: ["en", "es"], pageSize: 5 });
  expect(images).toEqual({ data: [image], next_page_token: "next+/=", total_size: 1 });
  const params = new URL(fetch.mock.calls[0][0]).searchParams;
  expect(params.getAll("language_ranges[]")).toEqual(["en", "es"]);
  expect(params.get("passage_id")).toBe("JHN.3.16");
  expect(params.get("page_size")).toBe("5");
  expect(await Effect.runPromise(provider.effects.media.getImage(images.data[0].id))).toEqual(image);
  const options = { acceptLanguage: "es, en;q=0.8", playlistIds: [12, 14], runtimeRanges: ["0-300", "900-"] };
  const videos = await provider.media.listVideos(options);
  expect(videos.data).toEqual([video]);
  expect(new URL(fetch.mock.calls[2][0]).searchParams.getAll("playlist_ids[]")).toEqual(["12", "14"]);
  expect(new Headers(fetch.mock.calls[2][1]?.headers).get("Accept-Language")).toBe(options.acceptLanguage);
  expect(new Headers(fetch.mock.calls[2][1]?.headers).get("X-YVP-App-Key")).toBe("test-key");
  expect(await provider.media.listVideos({ ...options, pageToken: videos.next_page_token })).toEqual({ data: [], next_page_token: null });
  expect(new URL(fetch.mock.calls[3][0]).searchParams.get("page_token")).toBe("next+/=");
  expect(await provider.media.getVideo(videos.data[0].id, options)).toEqual(video);
});

it("classifies YouVersion media validation, credentials, missing resources, and malformed data", async () => {
  const fetch = vi.fn(async () => Response.json({ data: [{ id: "incomplete" }] }));
  vi.stubGlobal("fetch", fetch);
  const media = createYouVersionProvider({ yvpPublicAppKey: "test-key" }).media;
  await expect(media.listImages({ passageId: "JHN.3" })).rejects.toMatchObject({ code: "invalid_reference" });
  await expect(media.listVideos({ pageSize: 100 })).rejects.toMatchObject({ code: "invalid_reference" });
  await expect(createYouVersionProvider({}).media.listVideos()).rejects.toMatchObject({ code: "authentication" });
  expect(fetch).not.toHaveBeenCalled();
  await expect(media.listVideos()).rejects.toMatchObject({ code: "invalid_response" });
  fetch.mockResolvedValueOnce(new Response(null, { status: 404 }));
  await expect(media.getImage("unknown")).rejects.toMatchObject({ code: "unavailable" });
});

it("discovers AO Lab narrators and requests indexed verse start times for the selected recording", async () => {
  const path = "/api/BSB/GEN/1.reader.audioTimings.json";
  const timings = {
    translationId: "BSB", bookId: "GEN", chapterNumber: 1, reader: "reader", audioLink: "https://audio.example/gen.mp3",
    thisChapterLink: "/api/BSB/GEN/1.json", nextChapterLink: "/api/BSB/GEN/2.json", previousChapterLink: null,
    thisChapterAudioTimingsLink: path, nextChapterAudioTimingsLink: null, previousChapterAudioTimingsLink: null,
    verses: [1.5, 4.25, 9],
  };
  const fetch = vi.fn(async (url: string) => {
    switch (new URL(url).pathname) {
      case path: return Response.json(timings);
      case timings.thisChapterLink: return Response.json({
        translation: { id: "BSB", name: "Test Bible", language: "eng", licenseUrl: "https://example.test" },
        book: { name: "Genesis" }, chapter: { content: [] },
        thisChapterAudioLinks: { reader: timings.audioLink, other: "https://audio.example/other.mp3" },
        thisChapterAudioTimings: { reader: path },
      });
      default: return new Response(null, { status: 404 });
    }
  });
  vi.stubGlobal("fetch", fetch);
  const provider = createAOLabProvider();
  const chapterId = "GEN.1";
  expect(await provider.audio.listChapterAudio({ chapterId })).toEqual([
    { reader: "reader", audioLink: timings.audioLink, hasTimings: true },
    { reader: "other", audioLink: "https://audio.example/other.mp3", hasTimings: false },
  ]);
  expect(await Effect.runPromise(provider.effects.audio.getAudioTimings({ chapterId, reader: "reader" }))).toEqual(timings);
  await expect(provider.audio.getAudioTimings({ chapterId, reader: "other" })).rejects.toMatchObject({ code: "unavailable" });
  await expect(provider.audio.getAudioTimings({ chapterId: "GEN.1.1", reader: "reader" })).rejects.toMatchObject({ code: "invalid_reference" });
  fetch.mockResolvedValueOnce(Response.json({ ...timings, verses: [2, 1] }));
  await expect(provider.audio.getAudioTimings({ chapterId, reader: "reader" })).rejects.toMatchObject({ code: "invalid_response" });
});

it("uses the official API.Bible audio resource and fetches signed chapter URLs fresh", async () => {
  const bible = {
    id: "audio-edition", name: "Audio Edition", abbreviation: null, type: "audio", updatedAt: null,
    language: { id: "eng", name: "English" }, countries: [], features: { timecodes: true }, copyright: "Publisher notice",
  };
  const book = { id: "GEN", bibleId: bible.id, abbreviation: "Gen", name: "Genesis" };
  const chapter = { id: "GEN.1", bookId: book.id, bibleId: bible.id, reference: "Genesis 1", number: "1" };
  let chapterRequests = 0;
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, _init) => {
    switch (new URL(String(input)).pathname) {
      case "/v1/audio-bibles": return Response.json({ data: [bible] });
      case "/v1/audio-bibles/audio-edition": return Response.json({ data: bible });
      case "/v1/audio-bibles/audio-edition/books": return Response.json({ data: [book] });
      case "/v1/audio-bibles/audio-edition/books/GEN": return Response.json({ data: book });
      case "/v1/audio-bibles/audio-edition/books/GEN/chapters": return Response.json({ data: [chapter] });
      case "/v1/audio-bibles/audio-edition/chapters/GEN.1": return Response.json({
        data: { ...chapter, resourceUrl: `https://cdn.example/audio?request=${++chapterRequests}`, expiresAt: 2_000_000_000,
          section: { id: "GEN.S1", firstVerseId: "GEN.1.1", lastVerseId: "GEN.2.1" } },
        meta: { fumsToken: "test-fums" },
      });
      default: return new Response(null, { status: 404 });
    }
  });
  const client = createBibleClient({ apiKey: "test-private-key", fetch, retry: { maxAttempts: 1 } });
  const { audio } = createApiBibleProvider({ client, defaultVersionId: "text-edition" });
  const [edition] = await Effect.runPromise(audio.listBibles({ language: "eng" }));
  expect(edition).toMatchObject({ id: bible.id, features: { timecodes: true } });
  expect(new URL(String(fetch.mock.calls[0][0])).searchParams.get("language")).toBe("eng");
  expect(await Effect.runPromise(audio.getBible(edition.id))).toMatchObject({ copyright: "Publisher notice" });
  expect(await Effect.runPromise(audio.listBooks(edition.id))).toEqual([book]);
  expect(await Effect.runPromise(audio.getBook(edition.id, book.id))).toEqual(book);
  expect(await Effect.runPromise(audio.listChapters(edition.id, book.id))).toEqual([chapter]);
  const result = await Effect.runPromise(audio.getChapter(edition.id, chapter.id));
  expect(result).toMatchObject({
    ...chapter, expiresAt: 2_000_000_000, section: { id: "GEN.S1" }, reporting: { kind: "api-bible-fums", token: "test-fums" },
  });
  expect((await Effect.runPromise(audio.getChapter(edition.id, chapter.id))).resourceUrl).not.toBe(result.resourceUrl);
  expect(chapterRequests).toBe(2);
  const { audio: absent } = createApiBibleProvider({ client: { ...client, audioBibles: undefined }, defaultVersionId: "text-edition" });
  await expect(Effect.runPromise(absent.listBibles())).rejects.toMatchObject({ code: "unsupported" });
  await expect(Effect.runPromise(audio.getChapter(edition.id, "GEN.1.1"))).rejects.toMatchObject({ code: "invalid_reference" });
  fetch.mockResolvedValueOnce(Response.json({ data: { ...result, resourceUrl: "javascript:bad" } }));
  await expect(Effect.runPromise(audio.getChapter(edition.id, chapter.id))).rejects.toMatchObject({ code: "invalid_response" });
});
