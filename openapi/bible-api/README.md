# bible-api.com API description

**Verdict: bible-api.com suits an open-source Effect client as an optional, key-free, plain-text provider, not as a default or a source of record.** No open-source Effect client for it exists. The npm search on 2026-12-17 found only plain clients, such as `the-holy-bible-api` (MIT, Promise-based), and MCP wrappers. The adapter calls these routes through the shared Effect `httpGetJson` helper on `fetch` (in `src/runtime.ts`), and one test serves each operation's documented example and fails on any route outside `openapi.json`. `openapi.json` also generates a client that typechecks and decodes live payloads, but the adapter keeps its own schemas (see [Generated client](#generated-client)). **There is no official SDK to keep,** as [ADR 0002](../../docs/decisions/0002-effect-native-architecture.md) describes. The four `/data` routes are documented, stable in the service source, open to browsers, and need no credentials. The public host allows 15 requests per 30 seconds per IP and guarantees nothing. It returns plain verse strings with structure removed, and its rights strings are shorter than the source notices they summarize.

bible-api.com publishes no OpenAPI or other machine-readable spec, so [`openapi.json`](openapi.json) is an independent OpenAPI 3.1 description. It covers only the documented HTTP routes that Bible SDK's adapter calls. Everything here was checked on 2026-12-17 against the sources linked below. Nothing in this folder ships with the npm package, which publishes only `dist`.

## Official sources and specs

| Source | What it is | State on 2026-12-17 |
| --- | --- | --- |
| [bible-api.com](https://bible-api.com/) | Official prose docs, terms of use, privacy policy | The only official API documentation |
| [seven1m/bible_api](https://github.com/seven1m/bible_api) | Service source (Ruby/Sinatra) | Latest commit [`86d091e`](https://github.com/seven1m/bible_api/commit/86d091ee9a0df09ec0b938e941e9467a2552071d) (2026-11-27). No OpenAPI, JSON Schema, or spec route |
| [seven1m/open-bibles](https://github.com/seven1m/open-bibles) | Imported Bible XML and per-edition rights notes | `bible_api` pins submodule [`3c3298f`](https://github.com/seven1m/open-bibles/commit/3c3298f0e12b14f279c3080851e07745d8403d0a) |

No official spec existed to retrieve. `openapi.json` was written from the public docs, the route and middleware code in [`app.rb` at 86d091e](https://github.com/seven1m/bible_api/blob/86d091ee9a0df09ec0b938e941e9467a2552071d/app.rb), and six live responses (four 200s, two 404s). It adds no undocumented routes.

## Licensing of this description

The service code is MIT licensed (© 2014 Tim Morgan). `openapi.json` paraphrases documented behavior and copies no code, so it carries Bible SDK's MIT license, for the description only. That license grants no rights to Bible text or to the service. The service owner has not reviewed or endorsed it.

Bible text has separate rights per edition. The only Scripture in this folder is one World English Bible verse, John 3:16, used as a response example. The live catalog marks WEB `Public Domain`, and the upstream README prints the same verse. Examples otherwise contain only catalog metadata.

## Provenance and revisions

| Item | Value |
| --- | --- |
| Description version | `2026-12-17` (`info.version`) |
| Service code reviewed | `bible_api` `86d091e`. `app.rb` last changed in [`8e669ab`](https://github.com/seven1m/bible_api/commit/8e669ab) (2026-11-07, favicon route) |
| Data reviewed | `open-bibles` `3c3298f`. The live catalog lists 44 translations |
| Bible SDK adapter | `src/providers/bible-api.ts` on the Effect `httpGetJson` helper in `src/runtime.ts`, replacing the `fetch` call in `request` from `b044c89`. Routes, schemas, and the no-retry path are unchanged |
| Live responses | Six: `GET /data`, `/data/web`, `/data/web/JHN`, and `/data/web/JHN/3` returned 200; `/data/web/XYZ/1` and `/data/nope` returned 404, under the 10-per-30-second 404 limit |
| Middleware | `rack-attack` 6.8.0 (default 429 responder), local `Rack::AbuseMiddleware` |

The service has no API versioning, changelog, or version headers. When upstream changes, update `info.version`, re-pin both commits here, and re-run the checks below.

## Adapter operations

`openapi.json` covers four `GET` operations. Each matches one call in `src/providers/bible-api.ts`.

| Operation | Route | Adapter use |
| --- | --- | --- |
| `listTranslations` | `/data` | `listVersions` |
| `listBooks` | `/data/{translationId}` | `listBooks` |
| `listChapters` | `/data/{translationId}/{bookId}` | `listChapters` |
| `getChapter` | `/data/{translationId}/{bookId}/{chapter}` | `getPassageData`, `getPassageDisplay` (one chapter request, verses filtered locally) |

Documented but deliberately not described: the user-input reference route `/{reference}` with `translation` and `single_chapter_book_matching` (or its `X-Single-Chapter-Book-Matching` header), and the random-verse routes `/data/{translationId}/random[/{bookIds}]`. The adapter uses neither. Their parsing is language- and canon-dependent, and the random routes are not a daily calendar. The reference route's `verse_numbers` parameter, the legacy `/?random` route, and JSONP callbacks (`callback`, `jscallback`, `jsonp`, `jsoncallback`) appear in the source but not in the docs, so they are not described either. `/data` success responses ignore them, but these routes' 404s would come back as `text/javascript` if one were sent. The adapter never sends them.

## SDK requirements

- Send plain `GET` requests with no custom headers. They are CORS simple requests, so no preflight is needed.
- Send uppercase book IDs. The docs accept any case, but responses return uppercase, and the adapter checks that `book_id` matches the request.
- Decode responses with tolerant schemas. They have no `additionalProperties: false` because upstream may add fields.
- Validate consistency the schema cannot express: the returned `translation.identifier` equals the request, verses ascend, and each verse belongs to the requested book and chapter. The adapter does this and reports `invalid_response`.
- Treat `language_code` as unnormalized. Live values mix ISO 639-3 (`eng`), 639-2/B (`cze`, `dut`), and region tags (`zh-cn`, `zh-tw`). The adapter's `Intl.Locale` check accepts all 44 current values.
- Allow empty verse `text`, and do not assume contiguous verse numbers. Open-bibles notes say `blt` keeps empty verse markers and `tftp` keeps combined verse ranges.
- Accept a self-hosted base URL (origin plus optional path). Response `url` fields use the responding host.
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
- Upstream issues: service bugs go to [seven1m/bible_api issues](https://github.com/seven1m/bible_api/issues). Text or rights errors go to [seven1m/open-bibles](https://github.com/seven1m/open-bibles). This work sent no reports.
- The service offers no status page, usage reporting, or deprecation notices.

## Attribution

- Keep each edition's returned `license` string unchanged in data and standalone attribution. Components also show it beside the edition name except when the hosted response matches ID `web`, name `World English Bible` and license `Public Domain` exactly. Its [publisher confirms public domain status](https://worldenglish.bible/), so the component links the title to the import details instead. Self-hosted collections retain the full notice.
- Link the [open-bibles translation details](https://github.com/seven1m/open-bibles#translation-details) for every Creative Commons edition. The API string often omits what the notes require: `tftp`, `bdl`, `blt`, `onbv`, and `blivre` return only the license name and URL. The notes name copyright holders for four of them and source credits for `bdl` (Wycliffe Associates, Door43, and a contributor manifest), and `onbv` adds a Biblica trademark notice. The adapter already adds this link whenever a license URL differs from it.
- `leningrad` returns `See https://github.com/seven1m/open-bibles#hebrew-leningrad-codex`. Its source asks for citation with version number 26.0.
- `Public Domain` is the importer's assertion, not a worldwide guarantee. The maintainer removed `almeida` and `ylt` in November 2026 after failing to verify their rights.
- Credit "Bible API" (bible-api.com) as the source. The adapter adds this in `attribution` and `attributionHtml`.

## Privacy

The [privacy policy](https://bible-api.com/) (updated 2026-10-28) says server logs record IP address, request time, URL and query, status, client details, referrer, and error details, and are deleted after 30 days. Nothing else is retained. Requests from a browser therefore reveal the reader's IP address and requested passage to the service. Applications should disclose this, or proxy through their own server or a self-hosted deployment. The adapter sends no cookies, credentials, or identifiers.

## Caching

Responses carry no `Cache-Control`, `ETag`, `Last-Modified`, or `Expires` headers, so HTTP caches get no guidance. The terms forbid downloading whole Bibles and point to [open-bibles](https://github.com/seven1m/open-bibles) for bulk data. Each adapter provider keeps one cache, keyed by request URL and shared by all four routes, holding at most 256 entries for 24 hours. Failed lookups are not cached. The adapter never retries automatically, because independent clients may share one IP quota.

## Display

Verse `text` is plain text from the importer. Psalm superscriptions, headings, notes, translator emphasis, poetry lines, and red letters are not delivered, and the API returns no HTML. Strings can contain line breaks. Render them as text and escape them before inserting into HTML. `leningrad` (Hebrew) is right-to-left, and its source has joined words and slash markers. [ADR 0001](../../docs/decisions/0001-bible-api-plain-text.md) records these limits and the adapter's choices.

## Gaps and drift

- **The catalog changed after the ADR 0001 audit.** The November audit used `bible_api` `a8531e0` and `open-bibles` `8b33065`. The December review used `86d091e` and `3c3298f`. Routes and response shapes are unchanged (`app.rb` untouched since `8e669ab`). On 2026-11-27, `bible_api` [imported seven Portuguese editions](https://github.com/seven1m/bible_api/commit/540b0a6): `arc1911`, `bdl`, `blivre`, `blt`, `bpm`, `onbv`, `tftp`.
- **Book discovery hides some books.** `/data/{translationId}` lists only Protestant-canon books. Open-bibles notes say `bpm` includes extra books, which this route cannot list.
- **Verse numbering varies by edition.** `tftp` combined ranges, `arc1911` source numbering, and `blt` empty verses were not exercised live. The adapter may report missing verses for some requests in these editions. This is unverified.
- **Limits can change without notice.** The docs say the 15-per-30-second limit "may change", and the hosting proxy may enforce more. Error bodies (`Retry later`, `Forbidden`) come from source defaults, not documentation, so the spec types them only as `text/plain` strings.
- **Upstream tests check shapes loosely.** `spec/requests/data_api_spec.rb` pins the translation list, the 404 bodies, and CORS headers, and checks key presence and types on the first item of each route. It would not catch added fields or problems in other translations.

## Generated client

`@effect/openapi-generator` 4.2.1 (`httpclient` format) turns `openapi.json` into 309 lines. Two runs produced identical output (SHA-256 `a80627d609db3643fc572a0303434d5ba58ec2335fe64e7858aad13e68bcad75`). The adapter does not ship it. On the same fixtures, the adapter's schemas and consistency checks compare like this:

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
| `createBibleApiProvider` with `fetch` stubbed to the captures (before the move to `HttpClient`; `FetchHttpClient` still calls `globalThis.fetch`) | Decodes 44 versions, 66 books, 21 chapters, and John 3:16 with `Public Domain` |
| `src/providers/bible-api.test.ts` (runs in `pnpm check`) | Serves each operation's 200 example and answers 418 for any undocumented path. All four adapter operations hit documented routes and decode the examples |

Not checked: live 403 or 429 responses, editions other than `web`, and the open-bibles rights notes beyond the README sections cited.
