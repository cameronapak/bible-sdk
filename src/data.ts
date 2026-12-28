import { Effect } from "effect";
import type { AudioOptions, RecordingOptions } from "./audio.js";
export type { AudioCue, AudioOptions, AudioSource, AudioUsage, BibleAudio, BibleRecording, RecordingOptions } from "./audio.js";
import { createScriptureClient as createEffectClient, validatePassageId as validateId, type ClientOptions } from "./data-effect.js";
import type { GetPassageOptions, VerseOfTheDayOptions } from "./data-types.js";
import type { ClientSearchOptions, SearchInput, SearchResponse } from "./search.js";
import type { LocalSearch } from "./local-search.js";
export type { ImageHit, PassageHit, SearchCapabilities, SearchCursor, SearchKind, SearchOptions, SearchResult, TopicHit, VideoHit, VideoSummary } from "./search.js";

export { ScriptureError } from "./data-types.js";
export { usageKeys } from "./data-types.js";
export { usageDecisions } from "./usage.js";
export { findReferences, type FoundReference } from "./find.js";
export type { BibleBook, BibleChapter, BibleVersion, DisplayInstruction, GetPassageOptions, ScriptureErrorCode, ScripturePassage, VerseOfTheDay, VerseOfTheDayOptions, VersionUsage } from "./data-types.js";

/** Check USFM syntax and range bounds without consulting a provider. */
export const validatePassageId = (passageId: string) => Effect.runPromise(validateId(passageId));

/** Async/await boundary over the same validated Effect operations and caches. */
export function createScriptureClient<Id extends string = "helloao", S extends LocalSearch | undefined = undefined>(options: ClientOptions<Id, S> = {}) {
  const client = createEffectClient<Id, S>(options);
  return {
    provider: client.provider,
    capabilities: client.capabilities,
    listRecordings: (options: RecordingOptions) => Effect.runPromise(client.listRecordings(options)),
    getAudio: (options: AudioOptions) => Effect.runPromise(client.getAudio(options)),
    checkUsage: (options: AudioOptions & { use: "stream" }) => Effect.runPromise(client.checkUsage(options)),
    search: <Q extends ClientSearchOptions<Id, S>>(options: SearchInput<Q>): Promise<SearchResponse<Q, Id>> => Effect.runPromise(client.search<Q>(options)),
    listVersions: () => Effect.runPromise(client.listVersions()),
    getUsage: (options: { versionId?: string } = {}) => Effect.runPromise(client.getUsage(options)),
    listBooks: (options: { versionId?: string } = {}) => Effect.runPromise(client.listBooks(options)),
    listChapters: (options: { versionId?: string; bookId: string }) => Effect.runPromise(client.listChapters(options)),
    getPassage: (options: GetPassageOptions) => Effect.runPromise(client.getPassage(options)),
    getVerseOfTheDay: (options: VerseOfTheDayOptions = {}) => Effect.runPromise(client.getVerseOfTheDay(options)),
    clearCache: () => Effect.runPromise(client.clearCache()),
  };
}
