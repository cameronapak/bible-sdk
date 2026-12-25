// Compile-only consumer check, run after building the package declarations.
import { Effect } from "effect";
import type { SearchResult } from "@faith-tools/bible-sdk/data";
import { localSearch } from "@faith-tools/bible-sdk/search";
import { createScriptureClient, ScriptureError, type ScripturePassage, type ScriptureErrorCode, type VerseOfTheDay } from "@faith-tools/bible-sdk/data";
import { createScriptureClient as createEffectClient, scripture, type BibleDataProvider, type BibleSource } from "@faith-tools/bible-sdk/data/effect";
import { createHelloAOProvider } from "@faith-tools/bible-sdk/providers/helloao";
import { createAOLabProvider, aoLabProvider } from "@faith-tools/bible-sdk/providers/ao-lab";
import { createYouVersionProvider } from "@faith-tools/bible-sdk/providers/youversion";
import { createFetchBibleProvider } from "@faith-tools/bible-sdk/providers/fetch-bible";
import { createBibleApiProvider } from "@faith-tools/bible-sdk/providers/bible-api";
import { createApiBibleProvider } from "@faith-tools/bible-sdk/providers/api-bible";
import { createEsvProvider } from "@faith-tools/bible-sdk/providers/esv";
import { createBibleClient } from "@americanbible/api-bible-sdk";

export async function checkOffline() {
  const { offlineBible } = await import("@faith-tools/bible-sdk/offline");
  const library = offlineBible({ catalog: "/catalog.json" });
  const snapshot = await library.open();
  const client = createScriptureClient(snapshot);
  const page: SearchResult<"passages"> = await client.search({ query: "love" });
  const native = createEffectClient(await Effect.runPromise(library.effects.open()));
  const result: Effect.Effect<SearchResult<"passages">, ScriptureError> = native.search({ query: "love" });
  // @ts-expect-error Offline editions never silently substitute another translation.
  client.search({ versionId: "WEB", query: "love" });
  return { page, result };
}

export function checkDataTypes(error: unknown) {
  const aoLab = createAOLabProvider();
  const legacy = createHelloAOProvider();
  const youversion = createYouVersionProvider({ yvpPublicAppKey: "public-app-key" });
  const fetchBible = createFetchBibleProvider({ usage: { commercial: false, derivatives: "same-license" } });
  const apiBible = createApiBibleProvider({
    client: createBibleClient({ apiKey: "compile-only-placeholder", retry: { maxAttempts: 1 } }),
    defaultVersionId: "bba9f40183526463-01",
  });
  const regular = createScriptureClient({ provider: fetchBible });
  const native = createEffectClient({ provider: aoLab });
  const server = createScriptureClient({ provider: apiBible });
  const esv = createScriptureClient({ provider: createEsvProvider({ apiKey: "compile-only-placeholder" }) });
  const resumed: Promise<SearchResult<"passages">> = esv.search({ cursor: "serialized" });
  // @ts-expect-error ESV search accepts no API.Bible filters.
  esv.search({ query: "hope", apiBible: { range: "ROM" } });
  // @ts-expect-error ESV only searches passages.
  esv.search({ query: "hope", kind: "images" });
  const yv = createEffectClient({ provider: youversion });
  const search: Promise<SearchResult<"passages">> = server.search({ query: "hope", apiBible: { range: "ROM" } });
  const preview: Effect.Effect<SearchResult<"all">, ScriptureError> = yv.search({ query: "hope", kind: "all", language: "en" });
  const topics: Effect.Effect<SearchResult<"topics">, ScriptureError, BibleSource> = scripture.search({ query: "hope", kind: "topics", language: "en" });
  const videos: Effect.Effect<SearchResult<"videos">, ScriptureError> = yv.search({ query: "hope", kind: "videos", language: "en" });
  const images = createScriptureClient({ provider: youversion }).search({ query: "hope", kind: "images" });
  images.then(page => {
    if (page.nextCursor) {
      const more: Effect.Effect<SearchResult<"images">, ScriptureError> = yv.search({ cursor: page.nextCursor });
      // @ts-expect-error API.Bible cannot resume an image search.
      server.search({ cursor: page.nextCursor });
      return more;
    }
  });
  // @ts-expect-error API.Bible has no media search.
  server.search({ query: "hope", kind: "images" });
  // @ts-expect-error Provider options cannot cross adapters.
  server.search({ query: "hope", youversion: { intent: "text" } });
  // @ts-expect-error YouVersion cannot limit a query to a book.
  yv.search({ query: "hope", apiBible: { range: "ROM" } });
  // @ts-expect-error Videos require a language.
  yv.search({ query: "hope", kind: "videos" });
  // @ts-expect-error Unified previews cannot page.
  yv.search({ query: "hope", kind: "all", language: "en", pageSize: 5 });
  // @ts-expect-error Default AO Lab has no search.
  createScriptureClient().search({ query: "hope" });
  // @ts-expect-error Explicit AO Lab has no search.
  native.search({ query: "hope" });
  const plugin = localSearch({ index: async () => ({}) });
  const local = createScriptureClient({ search: plugin });
  const localEffect = createEffectClient({ provider: aoLab, search: plugin });
  local.search({ query: "hope" }) satisfies Promise<SearchResult<"passages">>;
  localEffect.search({ query: "hope", versionId: "BSB" }) satisfies Effect.Effect<SearchResult<"passages">, ScriptureError>;
  // @ts-expect-error Local search covers only the BSB edition.
  local.search({ query: "hope", versionId: "ENGWEBP" });
  // @ts-expect-error A verse index does not add media search.
  localEffect.search({ query: "hope", kind: "images" });
  // @ts-expect-error There are no pages to resume.
  local.search({ cursor: "other" });
  // @ts-expect-error Local results are unpaged.
  local.search({ query: "hope", pageSize: 10 });
  // @ts-expect-error The BSB plugin cannot override another provider.
  createScriptureClient({ provider: youversion, search: plugin });
  // @ts-expect-error fetch.bible has no remote search.
  regular.search({ query: "hope" });
  // @ts-expect-error bible-api.com supports reference lookup only.
  createEffectClient({ provider: createBibleApiProvider() }).search({ query: "hope" });
  const promise: Promise<ScripturePassage> = regular.getPassage({ passageId: "JHN.3.16" });
  const effect: Effect.Effect<ScripturePassage, ScriptureError> = native.getPassage({ passageId: "JHN.3.16" });
  const bibleApi = createBibleApiProvider();
  const bibleApiPromise: Promise<ScripturePassage> = createScriptureClient({ provider: bibleApi }).getPassage({ passageId: "JUD.1" });
  const bibleApiEffect: Effect.Effect<ScripturePassage, ScriptureError> = createEffectClient({ provider: bibleApi }).getPassage({ passageId: "JUD.1" });
  const apiPromise: Promise<ScripturePassage> = createScriptureClient({ provider: apiBible }).getPassage({ passageId: "JHN.3.16" });
  const apiEffect: Effect.Effect<ScripturePassage, ScriptureError> = createEffectClient({ provider: apiBible }).getPassage({ passageId: "JHN.3.16" });
  const dailyPromise: Promise<VerseOfTheDay> = regular.getVerseOfTheDay({ calendarSource: "ao-lab", date: "2026-12-25" });
  const dailyEffect: Effect.Effect<VerseOfTheDay, ScriptureError> = native.getVerseOfTheDay();
  const nativeCalendar: boolean = regular.capabilities.verseOfTheDay;
  if (error instanceof ScriptureError) {
    const code: ScriptureErrorCode = error.code;
    return { code, search, preview, topics, videos, promise, effect, bibleApiPromise, bibleApiEffect, apiPromise, apiEffect, dailyPromise, dailyEffect, nativeCalendar, youversion, legacy, aoLabProvider };
  }
}

export async function checkDynamicSearch(provider: BibleDataProvider, cursor: string) {
  const client = createScriptureClient({ provider });
  const search = client.capabilities.search;
  if (search && search.images) {
    const images = await client.search({ query: "hope", kind: "images" });
    images.items[0].passageId.toUpperCase();
  }
  const page = await client.search({ cursor });
  // @ts-expect-error A serialized cursor needs narrowing first.
  page.items[0].title;
  if (page.kind === "videos") page.items[0].title.toUpperCase();
  const preview = await client.search({ query: "hope", kind: "all", language: "en" });
  preview.videos[0].id.toUpperCase();
  // @ts-expect-error A preview only carries video IDs.
  preview.videos[0].title;
}
