import { Effect, Schema } from "effect";
import { requestCache } from "./data-helpers.js";
import { ScriptureError } from "./data-types.js";
import { createLookup } from "./local-index.js";
import { decodeResponse, request } from "./runtime.js";
import { unsupportedSearch, type ProviderSearch } from "./search.js";

const Index = Schema.Struct({
  format: Schema.Literal(1), provider: Schema.Literal("helloao"), edition: Schema.Literal("BSB"),
  revision: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
  credit: Schema.NonEmptyString,
  books: Schema.Record(Schema.String, Schema.NonEmptyString),
  refs: Schema.Array(Schema.String.check(Schema.isPattern(/^[1-4A-Z][A-Z0-9]{2}\.[1-9]\d{0,2}\.[1-9]\d{0,2}$/))),
  lengths: Schema.Array(Schema.Int.check(Schema.isGreaterThan(0))),
  postings: Schema.Record(Schema.String, Schema.Array(Schema.Int)),
}).check(Schema.makeFilter(({ books, refs, lengths, postings }) => {
  if (!refs.length || refs.length !== lengths.length || new Set(refs).size !== refs.length) return false;
  if (!refs.every(id => Object.hasOwn(books, id.slice(0, 3)))) return false;
  const seen = new Uint8Array(refs.length);
  for (const [word, deltas] of Object.entries(postings)) {
    if (!/^[a-z0-9]+$/.test(word) || !deltas.length) return false;
    let row = 0;
    for (let i = 0; i < deltas.length; i++) {
      if (deltas[i] < (i ? 1 : 0)) return false;
      row += deltas[i];
      if (row >= refs.length) return false;
      seen[row] = 1;
    }
  }
  return !seen.includes(0);
}));

export type LocalSearch = ProviderSearch & { readonly provider: "helloao"; readonly clearCache: Effect.Effect<void> };

/** Experimental. Supply a bundled AO Lab BSB index or a lazy loader. No remote fallback. */
export function localSearch({ index, fuzzy = true, revision }: {
  index: Readonly<Record<string, unknown>> | (() => Promise<unknown>);
  fuzzy?: boolean;
  /** Pin the AO Lab translation revision when using a versioned resource. */
  revision?: string;
}): LocalSearch {
  const cache = requestCache();
  const load = cache.get("BSB", () => Effect.gen(function*() {
    const value = typeof index === "function" ? yield* request("localSearch.index", async () => index(), false) : index;
    const raw = value && typeof value === "object" && "default" in value ? value.default : value;
    const data = yield* decodeResponse(Index)(raw);
    if (revision !== undefined && revision !== data.revision) {
      return yield* new ScriptureError({ code: "invalid_response", message: "The BSB search index revision does not match." });
    }
    const lookup = createLookup(data);
    return { ...lookup, refs: data.refs };
  }));
  return {
    provider: "helloao", clearCache: cache.clear,
    capabilities: { passages: { scope: "version" } },
    run: Effect.fnUntraced(function*(options) {
      if ((options.kind && options.kind !== "passages") || !("versionId" in options) || options.versionId !== "BSB"
        || "youversion" in options || "apiBible" in options) return yield* unsupportedSearch();
      if (options.query.length > 128) return yield* new ScriptureError({ code: "invalid_reference", message: "Use at most 128 characters for local search." });
      const lookup = yield* load;
      const { rows } = lookup.search(options.query, fuzzy);
      const items = rows.map(i => ({ sourceId: lookup.refs[i], passageId: lookup.refs[i], reference: lookup.names[i] }));
      return { kind: "passages" as const, items, total: items.length };
    }),
  };
}
