# bible-api.com API description

## Public finder (2026-12-28)

The [host’s terms and CORS documentation](https://bible-api.com/#terms-of-use) support browser discovery, not harvesting a database or downloading whole Bibles. Read `/data` once, request an edition’s book list only on demand within the shared IP quota, and describe only the service’s book listing (it can omit books). Keep the license string, provider credit and [full source notices](https://github.com/seven1m/open-bibles#translation-details). Link to those sources for acquisition. Never infer matching editions from names alone.

**Verdict: bible-api.com suits an open-source Effect client as an optional, key-free, plain-text provider, not as a default or a source of record.** No open-source Effect client for it exists. The npm search on 2026-12-17 found only plain clients, such as `the-holy-bible-api` (MIT, Promise-based), and MCP wrappers. The adapter calls these routes through the shared Effect `httpGetJson` helper on `fetch` (in `src/runtime.ts`), and one test serves each operation's documented example and fails on any route outside `openapi.json`. `openapi.json` also generates a client that typechecks and decodes live payloads, but the adapter keeps its own schemas (see [Generated client](#generated-client)). **There is no official SDK to keep,** as [ADR 0002](../../docs/decisions/0002-effect-native-architecture.md) describes. The four `/data` routes are documented, stable in the service source, open to browsers, and need no credentials. The public host allows 15 requests per 30 seconds per IP and guarantees nothing. It returns plain verse strings with structure removed, and its rights strings are shorter than the source notices they summarize.

bible-api.com publishes no OpenAPI or other machine-readable spec, so [`openapi.json`](openapi.json) is an independent OpenAPI 3.1 description. It covers only the documented HTTP routes that Bible SDK's adapter calls. The contract was checked on 2027-01-01 against the sources linked below; the last live response sample was taken on 2026-12-17. Nothing in this folder ships with the npm package, which publishes only `dist`.

## Official sources and specs

| Source | What it is | State on 2027-01-01 |
| --- | --- | --- |
| [bible-api.com](https://bible-api.com/) | Official prose docs, terms of use, privacy policy | The only official API documentation |
| [seven1m/bible_api](https://github.com/seven1m/bible_api) | Service source (Ruby/Sinatra) | Latest commit [`9fc05d2`](https://github.com/seven1m/bible_api/commit/9fc05d2eeb3c349bc73cac8512b3534065e14b5d) (2026-12-22). No OpenAPI, JSON Schema, or spec route |
| [seven1m/open-bibles](https://github.com/seven1m/open-bibles) | Imported Bible XML and per-edition rights notes | `bible_api` pins submodule [`3c3298f`](https://github.com/seven1m/open-bibles/commit/3c3298f0e12b14f279c3080851e07745d8403d0a) |

No official spec existed to retrieve. `openapi.json` was written from the public docs, the route and middleware code in [`app.rb` at 9fc05d2](https://github.com/seven1m/bible_api/blob/9fc05d2eeb3c349bc73cac8512b3534065e14b5d/app.rb), and six live responses (four 200s, two 404s) taken on 2026-12-17. It adds no routes outside those sources. No live responses were fetched for the 2027-01-01 revision; the new `verse_end` field was checked against the source commit and tests.

## Licensing of this description

The service code is MIT licensed (© 2014 Tim Morgan). `openapi.json` paraphrases documented behavior and copies no code, so it carries Bible SDK's MIT-0 license, for the description only. That license grants no rights to Bible text or to the service. The service owner has not reviewed or endorsed it.

Bible text has separate rights per edition. The only Scripture in this folder is one World English Bible verse, John 3:16, used as a response example. The live catalog marks WEB `Public Domain`, and the upstream README prints the same verse. Examples otherwise contain only catalog metadata.

## Provenance and revisions

| Item | Value |
| --- | --- |
| Description version | `2027-01-01` (`info.version`) |
| Service code reviewed | `bible_api` `9fc05d2`. `app.rb` last changed in [`5f200f8`](https://github.com/seven1m/bible_api/commit/5f200f8dcd8872ce3611a18e3ba31d5324f941de) (2026-12-22, combined verse ranges) |
| Data reviewed | `open-bibles` `3c3298f`. The live catalog listed 44 translations on 2026-12-17 |
| Bible SDK adapter | `src/providers/bible-api.ts` on the Effect `httpGetJson` helper in `src/runtime.ts`, replacing the `fetch` call in `request` from `b044c89`. Routes and the no-retry path are unchanged; `verse_end` is now read first with the pinned TfTP table as fallback |
| Live responses | Six on 2026-12-17: `GET /data`, `/data/web`, `/data/web/JHN`, and `/data/web/JHN/3` returned 200; `/data/web/XYZ/1` and `/data/nope` returned 404, under the 10-per-30-second 404 limit |
| Middleware | `rack-attack` 6.8.0 (default 429 responder), local `Rack::AbuseMiddleware` |

The service has no API versioning, changelog, or version headers. When upstream changes, update `info.version`, re-pin both commits here, and re-run the checks below.

## Adapter operations

`openapi.json` covers four `GET` operations. Each matches one call in `src/providers/bible-api.ts`.

| Operation | Route | Adapter use |
| --- | --- | --- |
| `listTranslations` | `/data` | `listVersions` |
| `listBooks` | `/data/{translationId}` | `listBooks` |
| `listChapters` | `/data/{translationId}/{bookId}` | `listChapters` |
| `getChapter` | `/data/{translationId}/{bookId}/{chapter}` | `getPassageData`, `getPassageDisplay` (one request per uncached chapter, verses filtered locally) |

Chapter verse records may include optional `verse_end` for a combined USFX verse (for example `verse: 6, verse_end: 8`). The adapter uses that field for labels, resolved IDs and gap detection, then falls back to the pinned TfTP range table only when an older or self-hosted response omits the field.

Documented but deliberately not described: the user-input reference route `/{reference}` with `translation` and `single_chapter_book_matching` (or its `X-Single-Chapter-Book-Matching` header), and the random-verse routes `/data/{translationId}/random[/{bookIds}]`. The adapter uses neither. Their parsing is language- and canon-dependent, and the random routes are not a daily calendar. The reference route's `verse_numbers` parameter, the legacy `/?random` route, and JSONP callbacks (`callback`, `jscallback`, `jsonp`, `jsoncallback`) appear in the source but not in the docs, so they are not described either. `/data` success responses ignore them, but these routes' 404s would come back as `text/javascript` if one were sent. The adapter never sends them.

## SDK requirements

- Send plain `GET` requests with no custom headers. They are CORS simple requests, so no preflight is needed.
- Send uppercase book IDs. The docs accept any case, but responses return uppercase, and the adapter checks that `book_id` matches the request.
- Decode responses with tolerant schemas. They have no `additionalProperties: false` because upstream may add fields.
- Validate consistency the schema cannot express: the returned `translation.identifier` equals the request, verses ascend, and each verse belongs to the requested book and chapter. The adapter does this and reports `invalid_response`.
- Treat `language_code` as unnormalized. Live values mix ISO 639-3 (`eng`), 639-2/B (`cze`, `dut`), and region tags (`zh-cn`, `zh-tw`). The adapter's `Intl.Locale` check accepts all 44 current values.
- Allow empty verse `text`, and do not assume contiguous verse numbers. `verse_end` identifies combined ranges; reject a returned `verse_end` smaller than `verse`. Open-bibles notes say `blt` keeps empty verse markers and `tftp` keeps combined verse ranges.
- Accept a self-hosted base URL (origin plus optional path). Use the final URL: the SDK rejects redirects on mirrors to keep requests, attribution and quota policy on the same host.
- Percent-encode every path segment. The adapter's `url()` uses `encodeURIComponent`, and the generated client encodes segments too.
- Do not retry automatically. Independent clients behind one IP share the quota, and retries hasten the abuse block.
- The [host's limit](https://bible-api.com/) (rechecked 2026-12-21) counts requests, not chapters. Each hosted provider instance counts cache misses across discovery, data and display in a rolling 30-second window. It fails with `rate_limit` before sending a sixteenth request. Cache hits are free and clearing the cache does not reset the window. Other clients sharing an IP may exhaust the quota sooner. Self-hosted instances do not apply this guard.
- For Promise and component access, keep the Effect provider as the source and expose Promises at the edge, as the adapter does through `httpGetJson` and `withPromises` in `src/runtime.ts`. A generated client needs a base URL (`HttpClientRequest.prependUrl`), since `servers` alone does not set one.
- Send no trace headers. Effect's `HttpClient` adds `traceparent` and `b3` by default, which makes a browser request non-simple and triggers a CORS preflight. `httpGetJson` calls `fetch` itself and adds no headers of its own.

## Authentication

None. The public service has no keys, tokens, or accounts, so `openapi.json` declares `security: []` and no security schemes. A 403 means an abuse block, not an authentication failure. When the status is readable (server runtimes, or a proxy that adds CORS), the adapter reports it as `unavailable`, not `authentication`. Browsers on the public host cannot read the 403 or 429 status, so the adapter reports `network`.

## Reporting

- Errors: 404 bodies are JSON `{ "error": "..." }` with CORS headers. 429 (throttle) and 403 (abuse block) are plain text from middleware, **without CORS headers**, so browsers surface them as network errors. The source configures no `Retry-After` header.
- Abuse block: in the source, more than 10 404s from one IP within 30 seconds block that IP for one hour. Clients should not probe unknown IDs in a loop.
- Upstream issues: service bugs go to [seven1m/bible_api issues](https://github.com/seven1m/bible_api/issues). Text or rights errors go to [seven1m/open-bibles](https://github.com/seven1m/open-bibles).
- The service offers no status page, usage reporting, or deprecation notices.

## Attribution

- Keep each edition's returned `license` string unchanged in data and standalone attribution. Components also show it beside the edition name except when the hosted response matches ID `web`, name `World English Bible` and license `Public Domain` exactly. Its [publisher confirms public domain status](https://worldenglish.bible/), so the component links the title to the import details instead. Self-hosted collections retain the full notice.
- Link the [open-bibles translation details](https://github.com/seven1m/open-bibles#translation-details) for every Creative Commons edition. The API string often omits what the notes require: `tftp`, `bdl`, `blt`, `onbv`, and `blivre` return only the license name and URL. The notes name copyright holders for four of them and source credits for `bdl` (Wycliffe Associates, Door43, and a contributor manifest), and `onbv` adds a Biblica trademark notice. The adapter already adds this link whenever a license URL differs from it.
- `leningrad` returns `See https://github.com/seven1m/open-bibles#hebrew-leningrad-codex`. Its source asks for citation with version number 26.0.
- `Public Domain` is the importer's assertion, not a worldwide guarantee. The maintainer removed `almeida` and `ylt` in November 2026 after failing to verify their rights.
- Credit "Bible API" (bible-api.com) as the source. The adapter adds this in `attribution` and `attributionHtml`.

## Privacy

The [privacy policy](https://bible-api.com/) (updated 2026-10-28) says server logs record IP address, request time, URL and query, status, client details, referrer, and error details, and are deleted after 30 days. Nothing else is retained. Requests from a browser therefore reveal the reader's IP address and requested passage to the service. Applications should disclose this, or proxy through their own server or a self-hosted deployment. The adapter adds no credentials or identifiers. Browsers may send same-origin cookies, and a host-supplied `fetch` or `RequestInit` can add credentials.

## Caching

Responses carry no `Cache-Control`, `ETag`, `Last-Modified`, or `Expires` headers, so HTTP caches get no guidance. The terms forbid downloading whole Bibles and point to [open-bibles](https://github.com/seven1m/open-bibles) for bulk data. Each adapter provider keeps one cache, keyed by request URL and shared by all four routes, holding at most 256 entries for 24 hours. Failed lookups are not cached. The adapter never retries automatically, because independent clients may share one IP quota.

## Display

Verse `text` is plain text from the importer. Psalm superscriptions, headings, notes, translator emphasis, poetry lines, and red letters are not delivered, and the API returns no HTML. Strings can contain line breaks. Render them as text and escape them before inserting into HTML. `leningrad` (Hebrew) is right-to-left, and its source has joined words and slash markers. [ADR 0001](../../docs/decisions/0001-bible-api-plain-text.md) records these limits and the adapter's choices.

## Gaps and drift

- **The catalog and response shape changed after the ADR 0001 audit.** The November audit used `bible_api` `a8531e0` and `open-bibles` `8b33065`. The December review used `86d091e` and `3c3298f`. On 2026-11-27, `bible_api` [imported seven Portuguese editions](https://github.com/seven1m/bible_api/commit/540b0a6): `arc1911`, `bdl`, `blivre`, `blt`, `bpm`, `onbv`, `tftp`. On 2026-12-22, [`5f200f8`](https://github.com/seven1m/bible_api/commit/5f200f8dcd8872ce3611a18e3ba31d5324f941de) changed `app.rb` and the importer to read `bible_parser` 1.1.5 `num_end` values and return optional `verse_end` on verse records. No routes were removed.
- **Book discovery hides some books.** `/data/{translationId}` lists only Protestant-canon books. Open-bibles notes say `bpm` includes extra books, which this route cannot list.
- **Verse numbering varies by edition.** See [Portuguese edition fidelity](#portuguese-edition-fidelity) for what `tftp`, `blt` and `arc1911` return and what the adapter does with it.
- **Limits can change without notice.** The docs say the 15-per-30-second limit "may change", and the hosting proxy may enforce more. Error bodies (`Retry later`, `Forbidden`) come from source defaults, not documentation, so the spec types them only as `text/plain` strings.
- **Upstream tests check shapes loosely.** `spec/requests/data_api_spec.rb` pins the translation list, the 404 bodies, and CORS headers, and checks key presence and types on the first item of each route. It would not catch added fields or problems in other translations.

## Portuguese edition fidelity

Reviewed on 2026-12-22 against `bible_api` `86d091e`, `open-bibles` `3c3298f`, `bible_parser` 1.1.4 (the version then pinned), and five bounded live requests: `/data`, `/data/tftp/JHN/4`, `/data/tftp/COL/1`, `/data/blt/MAT/17` and `/data/arc1911/2CO/13`. A replica of the parser and importer run over the three pinned XML files matched every live verse number and empty string. Tests use synthetic fixtures; this folder contains no text from these editions.

The 2027-01-01 source revision pins `bible_parser` 1.1.5 and adds [combined USFX verse support](https://github.com/seven1m/bible_api/commit/5f200f8dcd8872ce3611a18e3ba31d5324f941de). Its tests cover a `verse_end` range on John 4:6–8 and confirm published labels stay out of Colossians 1:20 text. On 2027-01-02, hosted `/data/tftp/JHN/4` returned three records with an integer `verse_end`, and `JHN.4.7` resolved to `JHN.4.6-8` without a gap notice. The adapter still accepts both the new field and older gap-only responses.

### Upstream limitations

We reported the `tftp` range and label problems in [bible_api #131](https://github.com/seven1m/bible_api/issues/131) and added the line-break example to [#32](https://github.com/seven1m/bible_api/issues/32#issuecomment-7937164983). The hosted reference lookup returned 404 for `JHN 4:7` and 200 for `JHN 4:6` with the combined text at the 2026-12-22 revision.

- **`tftp` combined ranges were flattened before `5f200f8`.** With `bible_parser` 1.1.4, the USFX parser read `<v id="6-8"/>` with `to_i`, storing the range's text as verse 6 without verses 7 or 8. John 4 returned verses 1, 3–6, 9–43 and 45–54. The 1.1.5 importer records `verse_end`, and the API now exposes that end number; older data or deployment state may still need the adapter's pinned table fallback.
- **`tftp` published verse labels joined the text under 1.1.4.** The older parser ignored `<vp>`, so 18 labels such as `36` or `13a` became words inside verse strings (Romans 6:1, 1 Corinthians 7:38, Colossians 1:20 and 2 Thessalonians 2:3). The 1.1.5 tests assert the Colossians 1:20 label stays out; the adapter keeps whatever text the source returns.
- **`tftp` strings carry XML line breaks.** Many `<add>` elements start on a new line. The importer drops the markup but keeps the newlines. In John 4, 40 of 50 verse strings contain line breaks, including a mid-sentence break in verse 3. The SDK preserves them because the JSON cannot distinguish XML formatting from poetry ([ADR 0001](../../docs/decisions/0001-bible-api-plain-text.md)).
- **`blt` empty markers arrive as empty strings.** The source keeps 17 empty verse markers, such as Matthew 17:21, Acts 8:37 and Revelation 12:18. They arrive as `""` with no reason given. Its 1,219 footnotes are dropped.
- **`arc1911` numbering follows the transcription, not the 1911 print.** Its [quality notes](https://github.com/mazza/biblia-arc1911/blob/eda2823f85894a2b09f5c191186325467410739f/QUALITY.md) move five boundaries to Protestant chapter limits (Judges 5, 1 Samuel 20, 1 Kings 22, 2 Corinthians 13, Revelation 12) and keep 3 John 15. The API returns 31,104 verses with no gaps. Superscriptions and section titles sit outside verses in the XML, so they never reach the API, and italics are flattened.

### Adapter behavior

- An empty verse keeps its number in displays, with no text target, and adds no line to `text`. A requested empty verse such as `MAT.17.21` in `blt` returns `text: ""`.
- Combined verses use an explicit `verse_end` when supplied. The adapter reads it for every edition and falls back to the table of 52 `tftp` ranges in `open-bibles` `3c3298f` only when the field is absent. A fallback range applies only while the received chapter still matches that import: the first verse is present and every later number in the range is absent. A matched range shows its label (`6-8`) and gets the target `JHN.4.6-8`. A request that starts or ends inside it, such as `JHN.4.7`, resolves to the whole range, so `passageId` and `reference` read `JHN.4.6-8` and 4:6-8 while `requestedPassageId` keeps the request. Update the table if an older deployment remains pinned and `open-bibles` changes.
- When the next received number in a chapter skips otherwise, as at Mark 9:44 in `tftp`, the verse before the gap gets no `data-scripture-passage-id`, because its extent is unknown. A `bible-api-verse-gap` notice lists the missing numbers. References keep the received numbers. The adapter never fills a gap from another verse, edition or provider.
- `numbering` stays `unknown`, so `arc1911` numbers are not mapped to another edition.

## Generated client

At the 2026-12-17 description, `@effect/openapi-generator` 4.2.1 (`httpclient` format) turned `openapi.json` into 309 lines; two runs produced identical output (SHA-256 `a80627d609db3643fc572a0303434d5ba58ec2335fe64e7858aad13e68bcad75`). The 2027-01-01 description adds one optional field. The adapter does not ship the generated client. On the same fixtures, the adapter's schemas and consistency checks compare like this:

| Fixture | Generated schemas | Adapter |
| --- | --- | --- |
| Catalog or book list without `url` | Rejects | Accepts; it never reads `url` |
| Chapter 4 returned for a chapter 3 request | Accepts | Rejects as `invalid_response` |
| Returned translation differs from the request | Accepts | Rejects |
| Verses out of order, or none | Accepts | Rejects |
| Empty translation name, or a language code `Intl.Locale` rejects | Accepts | Rejects |

`url` is an incidental field: the SDK builds its own URLs from the base URL, so requiring it would only break self-hosted or forked deployments that omit it. The generated schemas catch nothing the adapter misses, and their descriptions would add browser bytes. The generated typed 404 error also maps to the same `unavailable` code the adapter already returns. Regenerate with the script in the [contract index](../README.md#how-to-check-drift) when the spec changes, and adopt the output only if that comparison changes.

## Checks

Ran on 2026-12-17 in a scratch directory outside the package. The only network use was the six live responses above; every check below reused those captures.

| Check | Result |
| --- | --- |
| `redocly lint` (`@redocly/cli` 2.95.0, recommended rules) | Valid, no warnings |
| `@apidevtools/swagger-parser` 13.1.0 `validate` | Valid |
| Ajv 8.20.0 (draft 2020-12): four live 200 payloads and two live 404 bodies against the component schemas | All pass |
| Ajv: every inline example against its schema | All pass |
| Ajv negative controls: string `chapter`, catalog entry without `url` | Both rejected |
| `@effect/openapi-generator` 4.2.1 (`httpclient`, matching the repo's `effect` 4.2.1) | Generates all four operations; `tsc --strict` passes |
| Generated client over a stub `HttpClient` serving the captures | Decodes 44 translations, 66 books, 21 chapters, and John 3:16 with `Public Domain`. The 404 becomes a typed `GetChapter404`, a plain-text 429 becomes `StatusCodeError`, and `a/b` is sent as `a%2Fb` |
| `createBibleApiProvider` with `fetch` stubbed to the captures | Decodes 44 versions, 66 books, 21 chapters, and John 3:16 with `Public Domain` |
| `src/providers/bible-api.test.ts` (runs in `pnpm check`) | Serves each operation's 200 example and answers 418 for any undocumented path. All four adapter operations hit documented routes and decode the examples |
| `verse_end` coverage added 2027-01-01 | Synthetic combined-range records resolve interior requests, keep legacy TfTP fallback, and reject a `verse_end` smaller than `verse` (`invalid_response`). On 2027-01-02 the hosted `tftp` John 4 response carried three `verse_end` fields and resolved `JHN.4.7` to `JHN.4.6-8`; no text was logged |

Not checked: live 403 or 429 responses, editions other than `web` and the three in [Portuguese edition fidelity](#portuguese-edition-fidelity), and the open-bibles rights notes beyond the README sections cited.
