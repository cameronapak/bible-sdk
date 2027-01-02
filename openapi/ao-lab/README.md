# Free Use Bible API: OpenAPI subset

**Verdict: AO Lab works for open-source Effect clients.** AO Lab publishes an official OpenAPI 3.1 document, its source is MIT licensed, the API needs no key, and its terms allow caching, storage, and redistribution. `openapi.json` here is a verbatim subset of that document. It covers only the five HTTP operations Bible SDK's AO Lab adapter calls. **Treat it as a guide, not a strict validator:** the official schema now declares `sha256`, but two fields seen in the 2026-12-22 live responses remain undeclared.

This file records where the spec came from, what the adapter needs from it, and where the spec, the live API, and the adapter disagree. Nothing here is published with the npm package, which ships only `dist`.

## The official spec is public and reusable

AO Lab's [OpenAPI reference page](https://bible.helloao.org/docs/reference/openapi.html) publishes the document at `GET https://bible.helloao.org/openapi.json` and invites people to generate clients from it, import it into tools, and validate responses against it. AO Lab generates the document with `packages/helloao-cli/openapi.ts` from the Zod schemas in `packages/helloao-tools/generation/api.ts`. Both files are in [HelloAOLab/bible-api](https://github.com/HelloAOLab/bible-api), which is MIT licensed.

The served document has no `info.license` field, so its license comes from the repository that generates it. This subset keeps AO Lab's text unchanged and ships the repository's MIT notice as [LICENSE-AO-Lab.txt](LICENSE-AO-Lab.txt). AO Lab's [terms](https://bible.helloao.org/docs/terms.html) also let anyone redistribute API content, which gives a second basis for copying the spec. Bible SDK's own license does not cover these two files.

AO Lab also maintains MIT clients for JavaScript (`free-use-bible-api`, which the adapter used until it moved to direct calls), React, Swift, and Kotlin, plus an MCP server. It has no Effect client.

## Provenance

| Item | Value |
| --- | --- |
| Source URL | `https://bible.helloao.org/openapi.json` |
| Retrieved | 2027-01-01 13:42 UTC |
| `Last-Modified` / `ETag` | `Wed, 30 Dec 2026 02:29:37 GMT` / `"20feb1edd34d26478cfac2c70360c5bc"` (compressed responses send the weak `W/` form) |
| Upstream document | OpenAPI 3.1.0, `info.version` 1.0.0, 36 paths, 283,185 bytes, SHA-256 `f2e5193c12bf2fd64612f5466b1f0cfe4bd27084e88e04ba32d2e6e57cf3409a` |
| This subset | 5 paths, 24 schemas, SHA-256 `7927e5f73c042de353d322500773ada5a2861a0161ee86af5d013eed72633e7f` |
| Generator source checked | HelloAOLab/bible-api `main` at `44c2e44e0b0b61e7a79b1fde57c08ca61f79ac16` (2026-12-28). Its generator emits 35 paths; the served document additionally includes a commentary audio-timings path |
| License notice | HelloAOLab/bible-api `LICENSE` at `fd5acbb62d1e51d6cb3d09782d0c2ac7e971f437`, SHA-256 `c0c0f34437e984508bfccfd483bbbd98c4398009f753074fe9dde016ffa9b149` |
| Client the adapter uses | None. Direct calls through the shared `httpGetJson` helper; the daily verse selection is ported from `free-use-bible-api` 1.16.0 (MIT) |
| Bible SDK revision | `d15485a65d04d01f2e83156f77c3ed63325be20b` |

`info.version` has stayed at 1.0.0 while the schemas changed, so compare the SHA-256 and `Last-Modified` values rather than the version to detect a new revision. To refresh the subset, download the upstream document, save this script as `extract.mjs`, and run `node extract.mjs upstream.json openapi.json`. It copies `openapi`, `info`, `servers`, the five paths, and every schema they reference, in upstream order, without editing any text.

```js
import { readFileSync, writeFileSync } from "node:fs";
const [src, out] = process.argv.slice(2);
const doc = JSON.parse(readFileSync(src, "utf8"));
const keep = ["/api/available_translations.json", "/api/{translation}/books.json", "/api/{translation}/{book}/{chapter}.json", "/api/{translation}/{book}/{chapter}.{reader}.audioTimings.json", "/api/d/{dataset}/verses.json"];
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

## The adapter uses five GET operations

[Chapter audio](https://bible.helloao.org/docs/reference/translations/standard.html#get-the-audio-timings-for-a-chapter), checked 2026-12-23: use the same direct transport for the selected reader's advertised timing file. Match the recording URL and edition before interpreting ordered verse starts in seconds. Verify rights for the recording separately from the translation.

Streaming review, 2026-12-24: [AO Lab’s terms](https://bible.helloao.org/docs/terms.html) permit app use subject to resource notices. Its [catalog mapping](https://github.com/HelloAOLab/bible-api/blob/main/packages/helloao-tools/generation/audio-translations.ts) identifies the hosted BSB readings for BSB and AAB across chapters. Apply that permission to matching hosted streams, credit BSB and link [Berean’s audio terms](https://berean.bible/terms.htm). This relies on provider coverage, not a claim that every file matches a publisher download. Mirrors, different sources and other collections such as Wordproject need their own coverage.

Every operation is a static JSON file served from Amazon S3 through CloudFront. The adapter calls them directly through the shared Effect `httpGetJson` helper on `fetch`, with path segments encoded by `encodeURIComponent` and no trace headers, so browsers send simple GETs without a CORS preflight.

The hosted catalog and structured BSB snapshot both identify the translation with `shortName: "BSB"` and `englishName: "Berean Standard Bible"` (checked 2026-12-25). The spec requires `englishName`, but the SDK accepts older metadata without either field. If a supplied name conflicts, `getUsage` withholds BSB permissions and the offline index builder rejects the snapshot. An explicit commercial prohibition still applies.

| Operation ID | Path | Adapter use |
| --- | --- | --- |
| `getAvailableTranslations` | `/api/available_translations.json` | `listVersions`, `getUsage`, the translation picker |
| `getTranslationBooks` | `/api/{translation}/books.json` | `listBooks`, `listChapters` |
| `getTranslationBookChapterAudioTimings` | `/api/{translation}/{book}/{chapter}.{reader}.audioTimings.json` | `getAudio` when the selected reader has timings |
| `getTranslationBookChapter` | `/api/{translation}/{book}/{chapter}.json` | `getPassageData`, `getPassageDisplay`; a verse or range is cut from the whole chapter |
| `getDatasetVerses` | `/api/d/{dataset}/verses.json` | `getVerseOfTheDay`, always with `dataset` = `verse-of-the-day` |

The other 31 upstream paths (simple formats, complete downloads, words, commentaries, author texts, and other datasets) are left out because the adapter does not call them. The 2026-12-30 document added `/api/available_authors.json` and four `/api/t/...` author-text paths, plus a commentary audio-timings path not yet emitted by the repository generator at `44c2e44`. The 2026-12-17 document had already added two commentary complete paths from upstream commit `1f7c122` (2026-11-24). Missing resources return `404` with an HTML body. Four of the five GETs document `404` without a body schema; only the translation catalog omits it.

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

The terms let anyone "access, download, cache, store, analyze, modify, combine, publish, redistribute, and commercially use" API content, subject only to the license notice on each resource. Anyone who changes a translation's wording must give their version a different name. AO Lab asks no credit for itself, but Bible SDK adds "Source: Free Use Bible API" by choice.

Per-translation rights arrive in `ApiTranslation`: `licenseUrl`, `licenseNotice` (the spec says to display it with the text), `licenseNotes`, and the structured `license` object (`attribution`, `commercialUse`, `derivatives`, `copyleft`, `publicDomain`). In the 2026-12-22 catalog, 296 of 1,530 translations carry a `licenseNotice` and 1,513 carry a `license` object. The adapter shows `licenseNotice` (or the name and license URL) plus `website`, passes `license` through as `licenses[].restrictions`, and passes `licenseNotes` through as an instruction.

### Complete translation downloads in the permissions finder

The site uses the [documented](https://bible.helloao.org/openapi.json) `GET /api/{translation}/complete.json` on the hosted API after checking the requested uses, storage and redistribution. This is a site export, not an additional published adapter endpoint. The structured response nests each chapter under its book and supplies translation metadata once. Check its book membership, chapter ranges and totals against the edition’s own catalog, then feed that hierarchy into the SDK’s verified chapter reader. A missing download (404), inconsistent credit or incomplete data blocks the entire export. Never substitute a different edition or assume a 66-book canon.

The [provider terms](https://bible.helloao.org/docs/terms.html) allow redistribution subject to each edition’s notices. Keep the chapter credit, license links, instructions and notes in both file formats. These exports contain text, not recordings or playback rights.

### How `getUsage` reads hosted catalog evidence (2026-12-27)

The [provider terms](https://bible.helloao.org/docs/terms.html) cover storage, redistribution, commercial use, AI retrieval and model development subject to each resource’s terms. The [translation reference](https://bible.helloao.org/docs/reference/translations/#licenses) describes automatically detected summaries. Reject catalog redirects before reading metadata, including for version discovery. Mirrors cannot establish hosted permissions.

`verifyPassage` checks hosted evidence before each chapter lookup, including cache hits. It bypasses the display cache and rejects redirects. Discovery requires the requested translation ID. Each chapter must match the catalog edition, language, license and credit, `thisChapterReference` and any supplied book `translationId`. Changed terms, unsafe publisher links or missing evidence withhold the whole passage. The optional `redistribution` decision describes a separate use.

Trust a complete public-domain declaration with a usable license link, commercial use and derivatives allowed, no required attribution or copyleft and no conflicting evidence. Preserve `licenseNotice` as credit. Carry `licenseNotes` as conditions without interpreting prose. Rename altered translations. Text guidance does not cover recordings or enable offline installation of another edition.

For credited excerpts, rely on the hosted grant and complete, consistent structured terms. A single edition page can identify both source and license. When no notice is supplied, name the translation and provider and retain the link. Never infer a rights holder or license version from the flags. A recognizable license URL can identify a conflict or supply a label, but a particular URL or license version is not a prerequisite. [CC BY 4.0 §§2–3](https://creativecommons.org/licenses/by/4.0/legalcode.en) illustrate attribution appropriate to the medium. [Upstream #197](https://github.com/HelloAOLab/bible-api/issues/197) tracks fuller credit metadata. AO Lab requires no view reports; separate publisher obligations still apply.

[CC BY-SA 4.0 §§1–3](https://creativecommons.org/licenses/by-sa/4.0/legalcode.en) permit sharing excerpts, including commercially. Necessary technical format changes alone do not create an adaptation. ShareAlike applies when sharing an adaptation: license contributions under the same license elements (4.0 or later) or a compatible license. A display credit does not invalidate conditional commercial, offline or cache guidance. A malformed license path still requires review.

Terminal and JSON output preserve wording, supplied notices, source and license links and a description of formatting changes. Keep copyright, disclaimer and prior change notices with the excerpt. Do not impose downstream restrictions. A credited excerpt does not settle a separate AI use.

[BY-NC](https://creativecommons.org/licenses/by-nc/4.0/legalcode.en), [BY-NC-SA](https://creativecommons.org/licenses/by-nc-sa/4.0/legalcode.en) and [BY-NC-ND](https://creativecommons.org/licenses/by-nc-nd/4.0/legalcode.en) 4.0 §§1–3 permit sharing unchanged excerpts for purposes not primarily intended for or directed toward commercial advantage or monetary compensation. The same credit and metadata checks apply. ShareAlike governs shared adaptations. NoDerivatives does not permit sharing adaptations. Necessary technical format changes alone do not create an adaptation.

For any commercial exclusion `getUsage` retains the prohibition. A verified `getPassage` requires `noncommercial: true` on that request, even on cache hits. Only an otherwise eligible excerpt returns `requiredDeclaration: "noncommercial"` on refusal. Never infer purpose from the caller, persist it or treat it as permission for AI processing.

These specific discrepancies prevent verified readings. Remove each hold when the provider resolves the discrepancy or the SDK can meet the obligation. Do not scrape these pages at request time.

- [car_wbt](https://ebible.org/Scriptures/details.php?id=car): the linked page states all rights reserved and differs from the catalog’s Creative Commons attribution.
- [ron_bayash](https://ebible.org/Scriptures/details.php?id=ronBayash): the linked terms were unavailable at review.
- [ARBNAV](https://ebible.org/Scriptures/details.php?id=arbnav): the required trademark and copyright statements are missing from the credit.
- [amh_amh](https://ebible.org/amh/copyright.htm): the publisher requires the full statement.
- [eng_leb](https://biblia.com/books/leb/article/TITLE): AO Lab excludes commercial use. The linked Lexham license permits some sales, but exact edition identity, attribution and reporting obligations need verification. Keep the hosted restriction until resolved.

AO Lab’s [Wordproject research](https://github.com/HelloAOLab/bible-api/blob/be9350aa1dbc6d8295dcf89a3d610e57d15f1177/packages/helloao-cli/wordproject-licenses.md#L35-L40) identifies possible territorial limits for `fin_wp`, `sin_wp` and `ron_wp` absent from the catalog. Pending clarification of [notice scope](https://github.com/HelloAOLab/bible-api/issues/193) and [territorial metadata](https://github.com/HelloAOLab/bible-api/issues/194), retain notices and notes for review without interpreting prose. Missing evidence and unfamiliar license fields leave permission unknown. Report contradictions with public-domain declarations or recognized Creative Commons license links as conflicting. Explicit commercial exclusions still prohibit commercial use.

Preserve attribution, ShareAlike and NoDerivatives conditions even when another permission is prohibited or unresolved. For complete, consistent licensed editions, report AO Lab’s grant as conditional on the edition’s terms, including for AI retrieval and model development. Apply those conditions to inputs and outputs. An explicit commercial exclusion remains prohibited. Territorial conditions appear with verified passage credit instead of blocking a reading. Remove each local qualification once AO Lab supplies it.

For `eng_kjv`, `eng_kja` and `eng_cpb`, [Cambridge’s UK conditions](https://www.cambridge.org/gb/bibles/about/rights-and-permissions/rights-and-permissions-kjv) cover reproduction by any means. Check the purpose, quotation limits and acknowledgement, and obtain written approval outside those terms. A shared abbreviation alone does not identify the Authorized Version.

## Privacy

AO Lab's [privacy policy](https://bible.helloao.org/docs/privacy.html) says the API uses no accounts, analytics, or tracking cookies. AO Lab receives only aggregate statistics from its hosts. API requests still reach Amazon S3 through Amazon CloudFront with the user's IP address, and the requested path shows which passage was read. Responses allow any origin (`access-control-allow-origin: *`), so browsers call the API directly.

## Caching

The terms allow caching and storage without expiry, and AO Lab offers complete downloads and self-hosting. Responses send `cache-control: max-age=86400, public` with an `ETag` and `Last-Modified`.

The adapter keeps successful catalog, book, and chapter responses in memory for the life of the provider, up to 256 entries, and never caches failures. The provider's `clearCache` empties it. The catalog holds each edition's license fields, which feed `getUsage`, so a long-lived server or page can keep old license data until it clears or evicts the catalog. Hosts call the client's `clearCache()` on their own schedule, before rechecking usage, and when they learn of a license change ([docs](https://bible-sdk.com/docs/offline/#refresh-catalogs)). In browsers the next download can still come from the one-day HTTP cache. It does not cache the calendar dataset, so each daily verse request downloads it again (69 KB uncompressed). The catalog is 1.28 MB uncompressed.

## Display data

Chapters arrive as structured content rather than HTML: `heading`, `hebrew_subtitle`, `line_break`, and `verse` items. Verse content mixes strings, formatted text with `poem` indent levels, `wordsOfJesus`, and the undeclared `descriptive` flag, footnote references, inline headings, and line breaks. Footnotes come with each chapter. `textDirection` (`ltr` or `rtl`) and the language tag drive layout; the adapter returns both and renders right-to-left text for translations such as `HBOMAS` and `ARBNAV`.

In Psalm 3, `ENGWEBP` and `eng_kjv` send a `hebrew_subtitle` before verse 1. `BSB` puts the superscription inside verse 1 as `descriptive: true`, separate from the editorial heading. Neither `HBOMAS` nor `eng_lsv` marks a title in this Psalm, so the adapter does not infer one.

In the 2026-12-22 sample, `BSB` used 145 descriptive parts for 116 Psalm titles. Footnotes can split one title across several parts. The adapter renders each run once as a `.scripture-subtitle` block, keeps the verse number with the verse text and separates the title with a blank line in plain text. It preserves source order because descriptive text can also close a verse, as in Habakkuk 3:19.

## Catalog snapshots

CloudFront served different revisions by encoding on December 17. On December 22 the identity, gzip and Brotli responses at `SEA900-P13` were byte-identical after decompression, with 1,530 distinct IDs. This checks one edge only.

| Checked (UTC) | Encoding | Last-Modified (UTC) | Translations | ETag value without weak prefix |
| --- | --- | --- | ---: | --- |
| 2026-12-17 | gzip | Dec 4 16:28:58 | 1,518 | `b87c017cbdd3d7a19a9b98109049f79a` |
| 2026-12-17 | identity, Brotli | Dec 16 17:25:54 | 1,529 | `68a7a4edd0a69354de49facd2deb00e3` |
| 2026-12-22 | identity, gzip, Brotli | Dec 17 23:03:08 | 1,530 | `9c1ef7aa1470e1cf341b2afe9efccf7e` |

The 1,529 and 1,530 counts come from different revisions. We could not retrieve the 1,529-entry ID list for comparison. The [December 7 archive](https://web.archive.org/web/20261207100445id_/https://bible.helloao.org/api/available_translations.json) has 1,518 entries. Compared with that earlier snapshot, the December 22 sample has 12 additional IDs and none missing. Neither that comparison nor the net increase of one identifies which editions changed between December 16 and 17.

## Gaps and drift

In `por_tft`, John 4:1–2, 6–8 and 43–44 appear under their first numbers without range metadata ([AO Lab #184](https://github.com/HelloAOLab/bible-api/issues/184)). A missing number alone cannot establish a range. In `por_blt`, Matthew 17:21 instead has an explicit verse containing only a footnote. The SDK keeps that note with verse 21 and leaves the Scripture text empty.

For hosted `por_tft`, the SDK checks the [TfTP range table](../bible-api/README.md#portuguese-edition-fidelity) against each chapter. Only a present first number followed by absent covered numbers qualifies. The display label, text target, reference and resolved passage ID cover the full range. [The publisher’s John 4](https://ebible.org/portft/JHN04.htm) confirms all three examples. Custom endpoints retain their own numbering.

**Strict validation still depends on undeclared live fields.** The ten live responses sampled on 2026-12-22 failed strict validation because every object is closed and added fields the spec did not declare. The 2026-12-30 served spec now declares `sha256` on relevant objects, including `ApiTranslation`, `ApiTranslationBook` and `ApiDataset` in this subset. Strict validation was not rerun against live data for this revision. Two known fields declared by the live samples remain absent from the current schemas:

| Undeclared field | Where |
| --- | --- |
| `translationId` | every book object |
| `descriptive` | formatted text, such as the `BSB` Psalm 3 superscription |

Upstream `main` at `44c2e44` still does not declare these two fields in its Zod schemas.

Other gaps:

- The spec types the `chapter` path parameter, verse numbers, and counts as `number` rather than `integer`, so it accepts fractions. The adapter requires integers where they matter.
- The spec has no operation summaries, error body schemas, or `info.license`.
- `ApiAvailableTranslations` describes its path as `/api/available-translations.json`, but the real path uses an underscore.
- The adapter is looser than the spec in places, such as optional `website`, `textDirection`, and `footnotes`. That is safe.

## Checks run

- Redocly CLI 2.95.0 with the `spec` ruleset: the subset and the full upstream document are both valid. The `recommended` ruleset reports only missing summaries and `security`, one missing `4XX` response, and the missing license.
- `@apidevtools/swagger-parser` validates both documents.
- Ajv 2020-12 against ten live responses on 2026-12-22: the catalog; books for `BSB`, `HBOMAS`, and `aab_wft`; chapters `BSB` John 3 and Psalm 3, `HBOMAS` Genesis 1, `ARBNAV` John 1, and `aab_wft` Mark 1; and the calendar. All failed strictly at that time, and all passed with open objects. A malformed verse still fails. This was not rerun against live data after the 2026-12-30 schema revision.
- `@tim-smart/openapi-gen` 1.0.5 generated an Effect `HttpClient` client that typechecked against Effect 4.2.1. It fetched the four operations in the subset at the time and returned `HttpClientError` for a missing chapter. That live check did not cover audio timings.
- The Bible SDK adapter decodes live `BSB`, `HBOMAS`, `ARBNAV`, and `aab_wft` data and the calendar.
- `@effect/openapi-generator` 4.2.1 generates a client whose decoders accept all ten live responses, because Effect structs ignore unknown keys. The adapter does not use it: the generated client adds about 30 KB minified (6 KB gzip) plus Effect's HTTP client, makes every upstream field required, and still needs AO Lab's error mapping and the adapter's own validation. The adapter now uses five hand-written GETs.
- `httpGetJson` calls `fetch` directly rather than through Effect's `HttpClient`, so the script tag stays lean: `bible-sdk.js` is 109.0 KB gzip with the direct adapter and the ported notice, against 109.8 KB with `free-use-bible-api`.
- The direct adapter matches the former `free-use-bible-api` adapter on saved live responses for 18 passages, the catalog, books, chapters, and nine daily verse dates through the data, display, and Effect surfaces, including errors, retry counts, and request URLs. Malformed JSON now reports the shared message "Bible provider returned invalid data." with the same `invalid_response` code.
