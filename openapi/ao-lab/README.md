# AO Lab Free Use Bible API: OpenAPI subset

**Verdict: AO Lab works for open-source Effect clients.** AO Lab publishes an official OpenAPI 3.1 document, its source is MIT licensed, the API needs no key, and its terms allow caching, storage, and redistribution. `openapi.json` here is a verbatim subset of that document. It covers only the four HTTP operations Bible SDK's AO Lab adapter calls. **Treat it as a guide, not a strict validator:** every live response sampled on 2026-12-17 includes fields the official schemas reject.

This file records where the spec came from, what the adapter needs from it, and where the spec, the live API, and the adapter disagree. Nothing here is published with the npm package, which ships only `dist`.

## The official spec is public and reusable

AO Lab's [OpenAPI reference page](https://bible.helloao.org/docs/reference/openapi.html) publishes the document at `GET https://bible.helloao.org/openapi.json` and invites people to generate clients from it, import it into tools, and validate responses against it. AO Lab generates the document with `packages/helloao-cli/openapi.ts` from the Zod schemas in `packages/helloao-tools/generation/api.ts`. Both files are in [HelloAOLab/bible-api](https://github.com/HelloAOLab/bible-api), which is MIT licensed.

The served document has no `info.license` field, so its license comes from the repository that generates it. This subset keeps AO Lab's text unchanged and ships the repository's MIT notice as [LICENSE-AO-Lab.txt](LICENSE-AO-Lab.txt). AO Lab's [terms](https://bible.helloao.org/docs/terms.html) also let anyone redistribute API content, which gives a second basis for copying the spec. Bible SDK's own license does not cover these two files.

AO Lab also maintains MIT clients for JavaScript (`free-use-bible-api`, which the adapter used until it moved to direct calls), React, Swift, and Kotlin, plus an MCP server. It has no Effect client.

## Provenance

| Item | Value |
| --- | --- |
| Source URL | `https://bible.helloao.org/openapi.json` |
| Retrieved | 2026-12-17 14:40 UTC |
| `Last-Modified` / `ETag` | `Thu, 29 Oct 2026 18:30:54 GMT` / `"d1592cf082d05a2b08dd1d11e89aca80"` |
| Upstream document | OpenAPI 3.1.0, `info.version` 1.0.0, 29 paths, 215,525 bytes, SHA-256 `7edaa5cbaf60d8eecaebe1888101d895601b64a1dba98639f183f9c6ebbf5447` |
| This subset | 4 paths, 23 schemas, SHA-256 `ed0d7dcbac58af07288f85ba61d9ae69ad0ff5550380b902f165ba4e2bef837d` |
| Generator source checked | HelloAOLab/bible-api `main` at `fd5acbb62d1e51d6cb3d09782d0c2ac7e971f437` (2026-12-16) |
| License notice | HelloAOLab/bible-api `LICENSE` at that commit, SHA-256 `c0c0f34437e984508bfccfd483bbbd98c4398009f753074fe9dde016ffa9b149` |
| Client the adapter uses | None. Direct calls through the shared `httpGetJson` helper; the daily verse selection is ported from `free-use-bible-api` 1.16.0 (MIT) |
| Bible SDK revision | `a185544d94cca0f2dc2ca83ba70490412514d4dd` |

`info.version` has stayed at 1.0.0 while the schemas changed, so compare the SHA-256 and `Last-Modified` values rather than the version to detect a new revision. To refresh the subset, download the upstream document, save this script as `extract.mjs`, and run `node extract.mjs upstream.json openapi.json`. It copies `openapi`, `info`, `servers`, the four paths, and every schema they reference, in upstream order, without editing any text.

```js
import { readFileSync, writeFileSync } from "node:fs";
const [src, out] = process.argv.slice(2);
const doc = JSON.parse(readFileSync(src, "utf8"));
const keep = ["/api/available_translations.json", "/api/{translation}/books.json", "/api/{translation}/{book}/{chapter}.json", "/api/d/{dataset}/verses.json"];
const paths = Object.fromEntries(keep.map((p) => { if (!doc.paths[p]) throw new Error(`missing ${p}`); return [p, doc.paths[p]]; }));
const needed = new Set();
const walk = (node) => {
  if (Array.isArray(node)) return node.forEach(walk);
  if (!node || typeof node !== "object") return;
  for (const [k, v] of Object.entries(node)) {
    if (k === "$ref" && typeof v === "string") {
      if (!v.startsWith("#/components/schemas/")) throw new Error(`unexpected ref ${v}`);
      const name = v.replace("#/components/schemas/", "");
      if (!needed.has(name)) { needed.add(name); walk(doc.components.schemas[name]); }
    } else walk(v);
  }
};
walk(paths);
const schemas = Object.fromEntries(Object.keys(doc.components.schemas).filter((n) => needed.has(n)).map((n) => [n, doc.components.schemas[n]]));
writeFileSync(out, JSON.stringify({ openapi: doc.openapi, info: doc.info, servers: doc.servers, paths, components: { schemas } }, null, 2) + "\n");
```

## The adapter uses four GET operations

Every operation is a static JSON file served from Amazon S3 through CloudFront. The adapter calls them directly through the shared Effect `httpGetJson` helper on `fetch`, with path segments encoded by `encodeURIComponent` and no trace headers, so browsers send simple GETs without a CORS preflight.

| Operation ID | Path | Adapter use |
| --- | --- | --- |
| `getAvailableTranslations` | `/api/available_translations.json` | `listVersions`, the translation picker |
| `getTranslationBooks` | `/api/{translation}/books.json` | `listBooks`, `listChapters` |
| `getTranslationBookChapter` | `/api/{translation}/{book}/{chapter}.json` | `getPassageData`, `getPassageDisplay`; a verse or range is cut from the whole chapter |
| `getDatasetVerses` | `/api/d/{dataset}/verses.json` | `getVerseOfTheDay`, always with `dataset` = `verse-of-the-day` |

The other 25 upstream paths (simple formats, complete downloads, words, audio timings, commentaries, and other datasets) are left out because the adapter does not call them. Missing resources return `404` with an HTML body, which the spec documents for three of the four paths without a body schema.

**The daily verse is not an HTTP feature.** The endpoint returns the whole calendar dataset (750 verses and 14 holidays). The npm client then picks a verse with its `pickVerseOfTheDay` algorithm in the browser. The spec does not describe that algorithm. Bible SDK ports that algorithm, with AO Lab's MIT notice, in `src/providers/ao-lab-verse-of-the-day.ts`. On the 2026-12-17 calendar it picks the same verse as `free-use-bible-api` 1.16.0 on every day from 1990 through 2060.

## What an Effect client needs

- An HTTP client with a configurable base URL (`https://bible.helloao.org`), JSON decoding, and abort support. It needs no request headers, body, or query parameters.
- Path segments encoded with `encodeURIComponent`, as the npm client does. `@tim-smart/openapi-gen` 1.0.5 interpolates them unencoded, and it types `book` and `chapter` as plain strings.
- Decoders that ignore unknown fields. Effect `Schema.Struct` does this by default. A generator that copies `additionalProperties: false` into a strict decoder would reject every live response (see Drift).
- USFM book IDs (`BookId` in the spec), positive chapter numbers, and AO Lab's own translation IDs, such as `BSB`.
- A port of `pickVerseOfTheDay` when the daily verse must match AO Lab's.

## No authentication or usage reporting

The API has no accounts, keys, or tokens, and the spec has no security schemes. Redocly's recommended rules flag the missing `security` field. That reflects the open API, not a gap to fill. AO Lab's [terms](https://bible.helloao.org/docs/terms.html) promise "no usage reporting", so clients send nothing like API.Bible's FUMS.

## Attribution follows each translation

The terms let anyone "access, download, cache, store, analyze, modify, combine, publish, redistribute, and commercially use" API content, subject only to the license notice on each resource. Anyone who changes a translation's wording must give their version a different name. AO Lab asks no credit for itself, but Bible SDK adds "Source: AO Lab Free Use Bible API" by choice.

Per-translation rights arrive in `ApiTranslation`: `licenseUrl`, `licenseNotice` (the spec says to display it with the text), `licenseNotes`, and the structured `license` object (`attribution`, `commercialUse`, `derivatives`, `copyleft`, `publicDomain`). In the 2026-12-17 catalog, 296 of 1,529 translations carry a `licenseNotice` and 1,512 carry a `license` object. The adapter shows `licenseNotice` (or the name and license URL) plus `website`, passes `license` through as `licenses[].restrictions`, and passes `licenseNotes` through as an instruction.

## Privacy

AO Lab's [privacy policy](https://bible.helloao.org/docs/privacy.html) says the API uses no accounts, analytics, or tracking cookies. AO Lab receives only aggregate statistics from its hosts. API requests still reach Amazon S3 through Amazon CloudFront with the user's IP address, and the requested path shows which passage was read. Responses allow any origin (`access-control-allow-origin: *`), so browsers call the API directly.

## Caching

The terms allow caching and storage without expiry, and AO Lab offers complete downloads and self-hosting. Responses send `cache-control: max-age=86400, public` with an `ETag` and `Last-Modified`.

The adapter keeps successful catalog, book, and chapter responses in memory for the life of the page, up to 256 entries, and never caches failures. The provider's `clearCache` empties it. It does not cache the calendar dataset, so each daily verse request downloads it again (69 KB uncompressed). The catalog is 1.28 MB uncompressed.

## Display data

Chapters arrive as structured content rather than HTML: `heading`, `hebrew_subtitle`, `line_break`, and `verse` items. Verse content mixes strings, formatted text with `poem` indent levels and `wordsOfJesus`, footnote references, inline headings, and line breaks. Footnotes come with each chapter. `textDirection` (`ltr` or `rtl`) and the language tag drive layout; the adapter returns both and renders right-to-left text for translations such as `HBOMAS` and `ARBNAV`.

## Gaps and drift

**The official schemas reject live data.** All ten sampled responses fail strict validation against this subset, and pass once `additionalProperties: false` is relaxed. Every object in the spec is closed, but live responses add fields the spec does not declare:

| Undeclared field | Where |
| --- | --- |
| `sha256` | every translation, book, and dataset object |
| `translationId` | every book object |
| `descriptive` | formatted text, such as the Psalm 3 superscription |

Upstream `main` at `fd5acbb` does not declare these fields in its Zod schemas either, so regenerating the spec would not fix this.

Other gaps:

- The catalog differs by compression on CloudFront. On 2026-12-17, the gzip variant was older (`Last-Modified` 4 Dec, 1,518 translations) than the uncompressed and Brotli variants (16 Dec, 1,529). Clients that accept gzip, including browsers and Node and Bun `fetch`, may receive the older catalog. CloudFront chose differently for identical requests.
- The spec types the `chapter` path parameter, verse numbers, and counts as `number` rather than `integer`, so it accepts fractions. The adapter requires integers where they matter.
- The spec has no operation summaries, error body schemas, or `info.license`.
- `ApiAvailableTranslations` describes its path as `/api/available-translations.json`, but the real path uses an underscore.
- The adapter ignores `descriptive`, so a Psalm superscription renders as plain verse 1 text instead of a title.
- The adapter is looser than the spec in places, such as optional `website`, `textDirection`, and `footnotes`. That is safe.

## Checks run

- Redocly CLI 2.95.0 with the `spec` ruleset: the subset and the full upstream document are both valid. The `recommended` ruleset reports only missing summaries and `security`, one missing `4XX` response, and the missing license.
- `@apidevtools/swagger-parser` validates both documents.
- Ajv 2020-12 against ten live responses: the catalog; books for `BSB`, `HBOMAS`, and `aab_wft`; chapters `BSB` John 3 and Psalm 3, `HBOMAS` Genesis 1, `ARBNAV` John 1, and `aab_wft` Mark 1; and the calendar. All fail strictly for the reasons above, and all pass with open objects. A malformed verse still fails.
- `@tim-smart/openapi-gen` 1.0.5 generates an Effect `HttpClient` client that typechecks against Effect 4.2.1. It fetched all four operations live and returned `HttpClientError` for a missing chapter.
- The Bible SDK adapter decodes live `BSB`, `HBOMAS`, `ARBNAV`, and `aab_wft` data and the calendar.
- `@effect/openapi-generator` 4.2.1 generates a client whose decoders accept all ten live responses, because Effect structs ignore unknown keys. The adapter does not use it: the generated client adds about 30 KB minified (6 KB gzip) plus Effect's HTTP client, makes every upstream field required, and still needs AO Lab's error mapping and the adapter's own validation. The four operations are hand-written GETs instead.
- `httpGetJson` calls `fetch` directly rather than through Effect's `HttpClient`, so the script tag stays lean: `bible-sdk.js` is 109.0 KB gzip with the direct adapter and the ported notice, against 109.8 KB with `free-use-bible-api`.
- The direct adapter matches the former `free-use-bible-api` adapter on saved live responses for 18 passages, the catalog, books, chapters, and nine daily verse dates through the data, display, and Effect surfaces, including errors, retry counts, and request URLs. Malformed JSON now reports the shared message "Bible provider returned invalid data." with the same `invalid_response` code.
