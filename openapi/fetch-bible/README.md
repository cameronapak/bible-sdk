# fetch.bible OpenAPI description

## Public finder (2026-12-28)

[Terms](https://fetch.bible/legal/terms/) permit use of the service while requiring individual license checks. [Manual access](https://fetch.bible/access/manual/) documents parsing the public manifest. Like the [official catalog](https://github.com/gracious-tech/fetch/blob/f141e267eccc0439ba2897c213184d77a4284f20/site/src/_comp/PageBibles.vue#L89-L107), discovery relaxes all selection filters to show restrictions, never to authorize use. Preserve credit, licenses and partial-book flags. Use manifest metadata only: `listChapters` retrieves text. Link to [access instructions](https://fetch.bible/access/) rather than exporting files. Direct requests expose the visitor’s IP to the service.

The [BSB source record](https://github.com/gracious-tech/fetch_collection/blob/676354de497d8af2840b2233e0b61a8600879643/bibles/eng_bsb/meta.json) and AO Lab’s BSB identify the same translation and publisher (berean.bible). Associate the translation for discovery only. Revisions, coverage and rights stay provider-specific.

For Portuguese, match the eBible source IDs in the [AO Lab catalog](https://bible.helloao.org/api/available_translations.json), [fetch.bible metadata](https://github.com/gracious-tech/fetch_collection/tree/676354de497d8af2840b2233e0b61a8600879643/bibles) and [open-bibles notices](https://github.com/seven1m/open-bibles/blob/3c3298f0e12b14f279c3080851e07745d8403d0a/README.md#L74-L115). The finder keys these associations by source ID. Do not merge notices: `porbr2018` has differing CC BY versions and jurisdictions, and `porbrbsl` can differ by revision and canon.

`openapi.json` is an unofficial OpenAPI 3.1 description of the four static fetch.bible CDN files that Bible SDK's fetch.bible adapter (`src/providers/fetch-bible.ts`) requests. fetch.bible publishes no spec. This one describes HTTP only. It contains no Scripture text and grants no rights to any translation. It is not shipped with the npm package, which publishes only `dist`.

**Verdict:** no official spec or Effect client exists, and the official client's code is MIT-0, so this description is free to write and to share. **Bible SDK now calls fetch.bible directly through the shared Effect `httpGetJson` helper**, because no obligation ties it to the official client (see [ADR 0002 obligations](#adr-0002-obligations-allow-a-direct-adapter)). `@gracious.tech/fetch-client` is no longer installed. Most of what the adapter returns comes from client logic, not from the files, so the adapter ports that logic (see [What the Effect adapter preserves](#what-the-effect-adapter-preserves)) and matched client 2.6.0 on recorded live files. The response schemas stay open to additions, so a generated client keeps decoding when upstream adds fields, tags, or book codes.

## No official spec or Effect client exists

| Source | What it is | Rights |
| --- | --- | --- |
| [fetch.bible manual access](https://fetch.bible/access/manual/) | Prose docs for `manifest.json` and the `usx`, `usfm`, `html`, and `txt` book files at `https://v1.fetch.bible/` | Site source is MIT-0 |
| [gracious-tech/fetch](https://github.com/gracious-tech/fetch) | Collector, converters, client, and docs. No OpenAPI or Swagger file. | [MIT-0](https://github.com/gracious-tech/fetch/blob/master/LICENSE) |
| [`@gracious.tech/fetch-client`](https://www.npmjs.com/package/@gracious.tech/fetch-client) | Official Promise-based client, the only client. One dependency, its own `@gracious.tech/bible-references`. No Effect integration. | MIT-0 |
| [Terms](https://fetch.bible/legal/terms/) | "you can use it however you like", but each translation keeps its own license, and fetch.bible does not guarantee its license detection | Applies to the service |

No community Effect client turned up. Effect's [`@effect/openapi-generator`](https://www.npmjs.com/package/@effect/openapi-generator) 4.2.1 (MIT), the same version as this repo's `effect`, generates a working one from this file.

The schemas restate the MIT-0 collector types. The two response examples are copied from the MIT-0 [USX to JSON converter README](https://github.com/gracious-tech/fetch/tree/master/converters/usx-to-json), with its `\\n` escapes written as real newlines. They are illustrative strings, not Scripture. MIT-0 needs no notice, and `info.license` covers only this description.

**Each translation has its own license.** About 52% of translations are CC BY-NC-ND, and only 45% allow commercial use ([statistics](https://fetch.bible/content/stats/)).

## Provenance and revisions

| Source | Revision checked |
| --- | --- |
| Bible SDK adapter | Direct Effect adapter, checked on `origin/main` `d15485a` (2027-01-01) |
| Official client the adapter ports | 2.6.0 (npm latest, 2026-10-25), with `@gracious.tech/bible-references` 1.2.1. Neither is installed. |
| gracious-tech/fetch | `f141e267eccc0439ba2897c213184d77a4284f20` (2026-12-26). Source declares client 2.7.0 and adds section-heading methods and types; npm still publishes 2.6.0. |
| Upstream types | `collector/src/parts/shared_types.ts`, SHA-256 `3296c0cf5a259a22e0457fb59e2a7f3ac820adfcd836b29c2b5deb3d9ff3af77` |
| Live collection | `manifest.json` `ETag "4fa25e59c7d4072bfe3b73418985eeba"`, `Last-Modified: Sun, 27 Dec 2026 12:24:49 GMT`, 788,761 bytes, 1,464 Bibles |
| fetch.bible docs | Read 2027-01-01 |

`info.version` is the date this description was checked. fetch.bible has two kinds of revision:

- **Format:** the `v1.` host is the only API version. The client docs' [Breaking Changes](https://fetch.bible/access/client/#breaking-changes) say version 1.0.0 moved to it and removed or renamed some translation IDs.
- **Content:** the collection is republished in place. The manifest's `ETag` and `Last-Modified` change when it is.

Each schema maps to an upstream type, so a diff of `shared_types.ts` shows which schema to edit:

| Schema | Upstream type |
| --- | --- |
| `Manifest`, `ManifestItem` | `DistManifest`, `DistManifestItem` |
| `TranslationName`, `Copyright`, `Restrictions`, `StandardLicense`, `Language` | `MetaTranslationName`, `MetaCopyright`, `MetaRestrictions`, `MetaStandardLicense`, `MetaLanguage` |
| `BookText`, `TextPart`, `TextHeading`, `TextNote` | `BibleJsonTxt`, `TxtContent`, `TxtHeading`, `TxtNote` |
| `BookHtml`, `BookNames` | `BibleJsonHtml`, `BookNames` |
| `TranslationExtra`, `BookSection` | `DistTranslationExtra`, `BookSection` |

## The spec covers only the files the adapter requests

| Operation | Path | Documented by | Adapter methods |
| --- | --- | --- | --- |
| `getManifest` | `/manifest.json` | Manual access page | Every method, through the cached catalog. `listVersions` reads it directly. |
| `getBookText` | `/bibles/{translation}/txt/{book}.json` | Manual access page | `listChapters`, `getPassageData`, and `getPassageDisplay` (for its data) |
| `getBookHtml` | `/bibles/{translation}/html/{book}.json` | Manual access page | `getPassageDisplay`, and `getPassageData` for verse 1 of a Psalm to find its superscription |
| `getTranslationExtra` | `/bibles/{translation}/extra.json` | URL undocumented. The documented client method `fetch_translation_extras()` requests it. | `listBooks` (local book names) |

`extra.json` is a real public file, but only the client's code fixes its URL, so it can change without a docs change. The client docs make the method call required for local book names.

The spec leaves out the USX and USFM files, descriptions, glosses, study notes, cross-references, sections, section headings, and search data, because the adapter does not request them. It describes no client behavior. Upstream `f141e267` adds section-heading methods and types and fixes heading conversion so notes embedded in headings are omitted; the four requested files and their schemas are unchanged.

## No authentication or usage reporting

The collection needs no key, account, or header, so the spec sets `security: []`. fetch.bible asks for no usage reporting or analytics.

The adapter's required `usage` declaration (`commercial`, plus optional `attributionless`, `limitless`, `derivatives`) never leaves the device. The adapter, like the client it ports, uses it to hide translations whose licenses forbid that use. That filter is a convenience, not a legal check.

**Browsers can make only simple requests.** Responses send `Access-Control-Allow-Origin: *` when the request has an `Origin` header. A CORS preflight returns `403` with no CORS headers. So any custom request header breaks browser requests, including `If-None-Match`. Effect's `HttpClient` adds a `traceparent` header by default, so a browser Effect client must set `HttpClient.TracerPropagationEnabled` to `false`.

## Attribution follows each translation

Each manifest item has `copyright.attribution` (the minimum its licenses require), `copyright.attribution_url`, and `copyright.licenses`, which holds standard license IDs or custom restriction objects. fetch.bible itself asks no credit.

The adapter builds attribution in the client's formats, not straight from the manifest. It uses the translation's first license that passes the usage filter:

- **Text:** `[<license name> - <attribution>]`, such as `[Public domain - BSB Publishing, LLC]`. The adapter appends ` · Source: fetch.bible`.
- **HTML:** the adapter sanitizes the client's `div.fb-attribution` into text and links, removing the wrapper. It links the owner and license when URLs are available and adds a separate fetch.bible credit. If the owner credit is missing, it uses the translation name.
- **Custom licenses** get the name "Custom license".

## Privacy

The [privacy policy](https://fetch.bible/legal/privacy/) says Gracious Tech Pty Ltd may collect "IP addresses, browser versions, and time of requests" to prevent abuse and count usage by region. It does not sell the data or track individuals or devices. Files come from Amazon S3 through CloudFront, and each request path shows which translation and book a reader opened.

## Caching

- Responses carry `ETag` and `Last-Modified`, and the CDN answers `If-None-Match` with `304`. There is no `Cache-Control`, so browser caching is heuristic.
- The manifest is about 780 KB and `eng_bsb`'s `extra.json` about 330 KB. A book's text is small: 3 John is about 2 KB.
- fetch.bible sets no limit on how long content may be kept. Translation licenses may.
- The adapter caches successful responses in its own `requestCache` with no expiry. A long-running process sees a republished collection, including changed manifest licenses that feed `getUsage`, only after the client's `clearCache()` or eviction from the 256-entry cache. Hosts clear it on their own schedule, before rechecking usage, and when they learn of a license change ([docs](https://bible-sdk.com/docs/offline/#refresh-catalogs)).

## Display

- Book HTML uses class names meant for the client stylesheet (`dist/client.css`). The adapter wraps passages in a `fetch-bible` container, links the 2.6.0 stylesheet from jsDelivr or `stylesheetUrl`, and sanitizes all HTML with `sanitize-html`. `baseUrl` changes only the collection root.
- The client, not the CDN, wraps each chapter of a passage in `<div class="fb-chapter" data-c="N">`, and the adapter keeps that wrapper.
- Cross-chapter data and displays load both TXT and HTML. Check the slot counts for open-ended chapters and verify each selected text verse against the corresponding HTML. Preserve empty slots and sanitize each displayed chapter independently. BSB Isaiah 52 and 53 had matching slot counts in both files on 2026-12-21.
- Canonical Psalm superscriptions are `.fb-d` elements in HTML. In text they become level 3 headings, mixed with editorial headings.
- Notes sit inside verse content in both formats. Separate them from Scripture when displaying or copying.
- The manifest's `direction` and `script` give text direction and script.

## What the Effect adapter preserves

The four files are only the transport. To return what the official client returned, the adapter reproduces this client logic. Everything listed is MIT-0 and was ported without a notice.

1. **Usage defaults:** `commercial`, `attributionless`, and `derivatives` default to `false`, and `limitless` defaults to `true`.
2. **License filter:** `forbid_other` is ignored. `derivatives: "same-license"` allows only licenses whose `forbid_derivatives` is `"same-license"` or `false`. A translation with no allowed license disappears.
3. **Manifest repair, one entry at a time:** drop an item that lacks a name, a numeric year, any books, or a usable license, or whose ID prefix is not a known language. Drop unknown tags and book codes. Treat a direction other than `rtl` as `ltr`, a non-number `pop` as null, and missing strings or maps as empty. Use the bundled 66-book order instead of `books_ordered`. Decoding the whole manifest as one value would let one bad entry hide all 1,464 translations.
4. **Language and books:** a translation's language is the first three letters of its ID. Ignore malformed language tags and their editions without discarding the rest of the catalog. `books_ot: true` or `books_nt: true` expands to the bundled 39 or 27 books. Availability ignores `partial`. Before caching either a TXT or HTML file, check that its `book` matches the requested lowercase book code.
5. **Book names:** prefer local `normal` names from `extra.json`. Unlike the upstream client, use the collection’s `book_names_english` fallback rather than bundling names. If neither source has a name, show the uppercase book ID.
6. **Verse ranges:** index 0 is a placeholder at both levels of `contents`, and empty verse slots stay. An omitted end verse means the end of the chapter. HTML ranges join the first verse's opening, every verse's contents, and the last verse's closing, inside the chapter wrapper described above.
7. **Attribution strings** in the formats above.
8. **Composite IDs:** the client accepts `ot_id|nt_id` and resolves each book to one real ID before building a URL. The adapter does not use them.
9. **Errors:** the adapter checks the manifest, fetching it if uncached, and rejects unknown translations and books before requesting a book file. HTTP 401 and 403 map to `authentication`, 429 to `rate_limit`, and other 4xx responses to `unavailable`. A network failure maps to `network`.

## ADR 0002 obligations allow a direct adapter

[ADR 0002](../../docs/decisions/0002-effect-native-architecture.md) allows replacing an official SDK only when the direct path keeps every obligation it carries:

| Obligation | Tied to the official client? |
| --- | --- |
| Behavior | No, but the client logic above must be ported. The direct path adds cancellation, which the client's `fetch` ignored. |
| Licensing | No. The code is MIT-0. Translation licenses travel in the manifest. |
| Attribution | No. The strings come from manifest fields in the formats above. |
| Usage reporting | None exists. |
| Privacy | No. Both paths send the same plain GETs with no identifiers. |
| Caching | No. fetch.bible sets no limits, and the adapter owns its cache. |
| Display | Only the stylesheet, which stays a CDN link. |
| Credentials | None exist. |

## Gaps and drift

The converter stores combined verses in the first slot. In `por_tft`, John 4:6–8 appears under 6, with empty slots for 7 and 8. The files carry no range metadata to distinguish those slots from omissions ([fetch #20](https://github.com/gracious-tech/fetch/issues/20)).

For hosted `por_tft`, the SDK checks the [TfTP range table](../bible-api/README.md#portuguese-edition-fidelity) against the TXT slots. It requires text in the first slot and an existing empty slot for every remaining number. It resolves the whole range, verifies the HTML against TXT, then labels the visible number without changing the native slot address. [The publisher’s John 4](https://ebible.org/portft/JHN04.htm) confirms 1–2, 6–8 and 43–44. Custom endpoints retain their own numbering.

1. **Missing paths return `200 text/html`, not `404`.** The CDN serves its collection browser page for any unknown path. The spec cannot document a 404 the service never sends, so Redocly reports 4 `operation-4xx-response` warnings, which are expected. A generated client fails with `HttpClientError` (`DecodeError`). The adapter checks the manifest first, so it only meets this page when the manifest lists a file the CDN lacks. It treats a `200` response with a `text/html` content type as missing and reports `unavailable`, where the official client reported `invalid_response`. Malformed JSON served as JSON still reports `invalid_response`.
2. **The response schemas are deliberately open.** Objects allow extra properties. Tags, direction, book codes in responses, heading levels, and text part types are plain strings or integers, because upstream adds values (the `byz` and `alex` tags arrived in October 2026). Only bibles, languages, licenses, and each item's name, year, books, and copyright are required. A renamed or retyped required field still fails. The `book` request parameter keeps the closed 66-book list.
3. **`extra.json` has no docs page.** Watch `client/src/client.ts` and `client/src/collection/bibles.ts` upstream.
4. **Translation IDs change.** Client 1.0.0 removed or renamed some. Today every ID starts with a three-letter language code and an underscore, and two have three segments (`ckb_bib_obol`, `rhg_wft_rst`). The spec requires only a non-empty ID, as upstream does.
5. **The adapter ports client 2.6.0.** Version 2.7.0 changes nothing for these four paths. Port later client fixes by hand.

To follow upstream without a Bible SDK release, compare the manifest's `ETag` with the value above, diff `shared_types.ts` against the hash above, read the client's Breaking Changes, and rerun the checks below.

## Checks run on 2026-12-17

- `@redocly/cli` 2.95.0 `lint`: valid, with the 4 expected `operation-4xx-response` warnings.
- Ajv 2020 against live responses: the manifest, plus `extra.json`, text, and HTML for `eng_bsb`, `eng_web`, a right-to-left translation (`aeb_wbt`), a partial New Testament (`abc_wbt`, Philemon), and a custom-license translation (`amh_amh`). All 16 passed, and both response examples passed. A malformed HTML verse was rejected.
- `@effect/openapi-generator` 4.2.1 `httpclient` and `httpapi` output typechecks under strict TypeScript. The generated client decoded all four live files, and failed with `DecodeError` for a missing translation.
- Adapter parity, after the direct port: the adapter on `@gracious.tech/fetch-client` 2.6.0 and the direct adapter read the same recorded live files for `eng_bsb`, `eng_web`, `aeb_wbt`, `abc_wbt`, and `amh_amh` under four usage declarations. Of 4,354 comparisons of versions, books, chapters, passage data with and without notes, and native HTML, all matched except the 8 intended cases where a manifest-listed file is missing and now reports `unavailable`. A manifest damaged 13 ways repaired identically. In Chromium, a cross-origin page sent only simple GETs with no preflight.
- Upstream additions: the generated decoders accepted the live manifest with a new tag, direction, book code, and field and without `glosses`, `notes`, and `books_ordered`. They also accepted a text book with a new part type and heading level 4. They still rejected `licenses` that was not an array and a book code that was not a USX code.

To rerun the lint and generation:

```sh
npx @redocly/cli@2.95.0 lint openapi/fetch-bible/openapi.json
npx -p @effect/openapi-generator@4.2.1 openapigen -s openapi/fetch-bible/openapi.json -n FetchBible > /tmp/fetch-bible-client.ts
```
