import { Effect } from "effect";
import { createScriptureClient as createEffectClient } from "./data-effect.js";
import type { GetPassageOptions, SearchOptions, VerseOfTheDayOptions } from "./data-types.js";
import type { BibleDataProvider } from "./data-types.js";
import type { BibleProvider } from "./providers.js";

export { ScriptureError } from "./data-types.js";
export type { BibleBook, BibleChapter, BibleVersion, DisplayInstruction, GetPassageOptions, ScriptureErrorCode, ScripturePassage, ScriptureSearchResult, SearchCapabilities, SearchOptions, VerseOfTheDay, VerseOfTheDayOptions } from "./data-types.js";

/** Async/await boundary over the same validated Effect operations and caches. */
export function createScriptureClient<P extends BibleProvider | BibleDataProvider = BibleProvider | BibleDataProvider>(options: { provider?: P } = {}) {
  const client = createEffectClient(options);
  return {
    provider: client.provider,
    capabilities: client.capabilities,
    listVersions: () => Effect.runPromise(client.listVersions()),
    listBooks: (options: { versionId?: string } = {}) => Effect.runPromise(client.listBooks(options)),
    listChapters: (options: { versionId?: string; bookId: string }) => Effect.runPromise(client.listChapters(options)),
    getPassage: (options: GetPassageOptions) => Effect.runPromise(client.getPassage(options)),
    search: (options: SearchOptions<P["id"]>) => Effect.runPromise(client.search(options)),
    getVerseOfTheDay: (options: VerseOfTheDayOptions = {}) => Effect.runPromise(client.getVerseOfTheDay(options)),
    clearCache: () => Effect.runPromise(client.clearCache()),
  };
}
