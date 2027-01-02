# API.Bible OpenAPI subset

Public finder review (2027-01-01): [Terms](https://api.bible/terms-and-conditions) §§2.4, 4.2, 8 and 9.5 cover API information, written distribution approval, database extraction and substitute services; the terms page is dated December 15, 2026. [Authenticated discovery](https://docs.api.bible/guides/bibles/#fetching-your-available-bibles) reflects one account. A server protects credentials but does not establish permission to republish that catalog. Link to the [public directory](https://api.bible/bibles) instead. Before expanding, obtain written scope for comparison, fields, indexing, attribution, reporting, refresh and removal. No scraping or public proxy.

`openapi.json` here is an **independently written** OpenAPI 3.0.3 description of the nine API.Bible v1 `GET` operations that Bible SDK's server-only adapter (`src/providers/api-bible.ts`) calls. It is not the official specification and is not a copy of it. It describes HTTP only and grants no right to any API.Bible content.

Verdict: **offer both transports.** `createApiBibleProvider({ apiKey })` calls these nine operations directly through Effect `HttpClient`, and `createApiBibleProvider({ client })` keeps the host's own official SDK client. The direct path differs in `User-Agent` and requests audio timecodes. No open-source Effect client for API.Bible exists. API.Bible's own OpenAPI document generates a working Effect v4 client, but it has no license, so this repository does not vendor it. It also gets three of the shapes the adapter depends on wrong. The subset here exists to document, type-check, and test those nine calls.

## Official sources

| Source | What it is | Rights |
| --- | --- | --- |
| [`https://rest.api.bible/v1/swagger.json`](https://rest.api.bible/v1/swagger.json) | Official OpenAPI 3.0.1, `info.version` 1.6.3, converted from Swagger 2.0 (Stoplight). `llms-full.txt` calls it the "source of truth". Listed in the [RFC 9727 API catalog](https://rest.api.bible/.well-known/api-catalog). | **No `info.license`.** Publicly readable. The [Terms](https://api.bible/terms-and-conditions) §15 incorporate the documentation by reference and §20 restricts non-public information, but neither grants redistribution. Not vendored. |
| [`americanbible/api-bible-sdks`](https://github.com/americanbible/api-bible-sdks) `ts-v2.0.2` (`0be4995c`) / npm `@americanbible/api-bible-sdk@2.0.2` | Official TypeScript SDK (zod schemas, retries, error classes). It ships no OpenAPI file. | Apache-2.0. This covers the SDK code only, not API use or content. |
| Same repo: `tests/contract/fixtures/recordings.json` | Sanitized live recordings. Text is the Berean Standard Bible (public domain, CC0). | Apache-2.0. Used locally for validation only, not copied here. |
| Same repo: `skills/api-bible/references/*.md` | Official guidance on errors, quotas, FUMS, and caching. | Apache-2.0. |
| [docs.api.bible](https://docs.api.bible/), [care.api.bible](https://care.api.bible/) | Prose guides and help articles. | All rights reserved. Linked, not copied. |

## Provenance and revisions

- Written on 2026-12-17 and revised on 2027-01-01 (`info.version` `2027-01-01`) against official spec 1.6.3. That spec's SHA-256 at retrieval was `cd448ce4…3bbc7` (69,954 bytes); it remained unchanged on 2027-01-01. It sends no `ETag` or `Last-Modified`, so check revisions by `info.version` and hash.
- SDK 2.0.2 (`api-bible-sdk-js/2.0.2` User-Agent, default base `https://rest.api.bible/v1`). It is pinned exactly in `devDependencies`.
- Names, descriptions, and structure are original. Only facts are shared: paths, parameter names, defaults, and field names.
- To revise, compare a fresh `swagger.json` and SDK release against the nine operations below. Rerun the checks at the end, then bump `info.version` to the revision date.

## Adapter operations covered

The adapter's `ApiBibleClient` calls only these nine SDK methods, one HTTP operation each:

[Audio Bibles](https://docs.api.bible/guides/audio-bibles/), checked 2026-12-23: use the existing server-only transports. Intersect fresh text `audioBibles` with the key's audio catalog. Live REST returned decimal seconds as strings and Unix expiry seconds as a string. The guide advises against direct streaming despite SDK 2.0.2's comment. Keep acquisition URLs on the server, enforce expiry, preserve section coverage, copyright and FUMS context, and confirm delivery and reporting obligations with the licensor. No media fetch or automatic reporting.

Streaming review, 2026-12-24: accept a special audio agreement for the covered catalog or editions on the app’s licensed delivery bridge. [Terms §§4–7](https://api.bible/terms-and-conditions) still require metadata review, any applicable third-party terms, in-context citations and applicable copyright and publisher links. The app handles plan-specific credits and reporting. A declaration never turns the acquisition URL into a player source.

| SDK call (adapter use) | HTTP | Query the adapter sends |
| --- | --- | --- |
| `audioBibles.list` (recording discovery) | `GET /audio-bibles` | none |
| `audioBibles.getChapter` (fresh acquisition) | `GET /audio-bibles/{audioBibleId}/chapters/{chapterId}` | Only REST requests `include-timecodes=true` and can discard `null` or malformed timecodes. SDK 2.0.2 accepts omitted timecodes but rejects `null` or invalid cue shapes before the adapter can fall back (`invalid_response`). |
| `bibles.list` (`listVersions`) | `GET /bibles` | `include-full-details=true` |
| `bibles.get` (cached details for attribution, language, direction) | `GET /bibles/{bibleId}` | none |
| `books.list` (`listBooks`) | `GET /bibles/{bibleId}/books` | none |
| `chapters.list` (`listChapters`; `number: "intro"` becomes `{ passageId: BOOK.INTRO, kind: "intro" }`) | `GET /bibles/{bibleId}/books/{bookId}/chapters` | none |
| `chapters.get` (whole-chapter and book-introduction `getPassageData` / `getPassageDisplay`) | `GET /bibles/{bibleId}/chapters/{chapterId}` | data: `content-type=json`, `include-titles=true`, `include-chapter-numbers=false`, `include-verse-numbers=true`, `include-notes=<option>`; display: `content-type=html`, `include-notes=true`, `include-verse-numbers=true`, `include-verse-spans=true`. Introductions use the native `BOOK.intro` ID and skip verse-coverage checks. |
| `passages.get` (verse and range passages) | `GET /bibles/{bibleId}/passages/{passageId}` | same as `chapters.get`; ranges use two full verse IDs, including `ISA.52.13-ISA.53.12` |
| `search.search` | `GET /bibles/{bibleId}/search` | `query`, `limit`, `offset`, optional `range`, `sort`, `fuzziness` |

Verified 2026-12-21 with BSB: a single native passage returned both chapters, all 15 verse IDs and one FUMS token in each format (JSON and HTML). Reject truncated responses rather than splitting a request into multiple reporting tokens.

Live introduction check (2027-01-02): BSB edition `317e03834065a236-01` listed a `GEN.intro` chapter with `number: "intro"`. JSON and HTML requests returned only the book title as an `mt1` heading and no body prose, so `getPassageData` returned empty text while `getPassageDisplay` kept the heading. Both responses carried FUMS tokens. API.Bible editions may supply different introduction content.

Verified 2026-12-22 with Portuguese TfTP: `JHN.4.7` resolves to `JHN.4.6-8` in JSON and HTML. The SDK accepts a wider endpoint only when a grouped verse ID spans that endpoint. `JHN.3.36-4.9` returns seven records covering ten numbers. In Portuguese BLT, `MAT.17.21` contains a publisher note without Scripture text. The JSON request includes verse markers so the SDK can identify the verse by its USX `sid` and number, even when notes are off. Marker labels never enter the returned text.

In BSB, JSON returned all 16 chapters of `PSA.120.1-PSA.135.21` (122 verses) and all 200 verses of `PSA.119.1-PSA.122.9`. Extending the latter to `PSA.123.1` returned HTTP 200 with the previous, shorter ID and only 200 verses. The SDK rejects that response as `invalid_response`.

Search revision (2026-12-20): checked SDK 2.0.2 and live BSB keyword and reference shapes. Use the same two transports. Only keyword results page (limit up to 200). Discard text, HTML and tokens without displaying or caching them. Resolve references through the existing passage flow for attribution and reporting.

Left out on purpose: sections, verses, `parallels`, `use-org-id`, and the `language`/`abbreviation`/`name`/`ids`/`features` filters. The adapter does not use them. The FUMS reporting endpoint is also out of scope: Bible SDK never calls it, because the host reports views.

## SDK requirements

- With the `client` option, each application constructs its own client on its server with `createBibleClient({ apiKey, retry: { maxAttempts: 1 } })`. The host must set `maxAttempts: 1` so Effect owns request policy; the adapter cannot change a client it is given. Without it, the SDK makes up to three total attempts per call for 429, 5xx, and network errors, beneath Effect's own retries.
- Effect retries `network` and `rate_limit` failures twice by default (`RequestPolicy`). A quota 403 is `rate_limit` but is not retried, because the quota stays exhausted until it resets. A 429 still retries.
- Node 20+ for the SDK, and Node 22.12+ or Bun for Bible SDK's `node` export condition. Construction throws if `window` or a web worker's `importScripts` exists, for both options.
- The SDK refuses redirects (to protect the key) and non-HTTPS non-loopback base URLs. It times out after 10 s by default and caps bodies at 10 MiB. The direct transport keeps the redirect refusal and body cap, allows only the fixed HTTPS origin, and relies on `RequestPolicy`'s 15 s deadline instead of a per-attempt timeout.

## Authentication

Send an `api-key` request header with the application's own **private** key, from the server only. Never send it from a browser, put it in markup, share it between applications, or commit it. A missing header returns 401. Almost every other refusal returns **403**: an invalid key, an unknown or unlicensed `bibleId` (not 404), daily or monthly quota exhaustion, or an inactive application. Read `message` to tell them apart. The API currently sends no 429.

## Reporting (FUMS)

Every content response carries `meta.fumsToken`. Discovery responses carry no `meta`. Any web or embedded-web display must report each actual view through FUMS ([Understanding FUMS](https://care.api.bible/article/417-understanding-fums), Terms §3, §14). That includes views served from cache. Fetching or prefetching is not a view. Only fully native apps are exempt. The adapter returns the token as `reporting.token` and sends nothing itself.

## Attribution and display

- Show `data.copyright` with the text. Terms §7 require a linked copyright page with the full translation name, the API-supplied abbreviation, the IP holder, and a link to the holder's site (Appendix A gives the format). Starter apps must also show a visible API.Bible citation and link.
- `copyright`, `info`, and `html` content are untrusted HTML. The adapter sanitizes passage display HTML from `getPassageDisplay` and reduces the passage notice to plain text. It returns `publisher.copyrightHtml` and `publisher.infoHtml` raw, so hosts must sanitize them before rendering.
- Only `getPassageDisplay` requires `copyrightUrl`. Passage data and discovery work without it.
- Content integrity: do not modify text. Copyrighted text stays text (no TTS without the holder's consent). Direct publisher agreements take precedence over API.Bible's minimums.
- Passages return at most 200 verses, and `data.id` reports the range actually returned. In JSON and HTML, a supplied `verseCount` must match either the distinct ordered records or the verse numbers they cover. Adjacent fragments of one record count once. Only single-chapter responses may omit the count.

## Privacy

FUMS takes anonymous device and session IDs, plus an optional internal user ID that the official tracker hashes. Never send names, emails, or other personal data. The host owns these identifiers and any consent notice.

## Caching

Four limits apply, from different sources. Checked 2026-12-22.

| Limit | Source | Kind |
| --- | --- | --- |
| Refresh at least every **30 days** | Terms §11 and Minimum Acceptable Use | Contract. Content readers can still see must be no more than 30 days out of date. |
| Refresh every **14 days** or less | [Caching Content](https://care.api.bible/article/401-caching-content); the SDK guidance below also says 14 days | Recommendation. The care article calls it best practice, not a contractual requirement. |
| Cache fewer than **500 consecutive verses** of a translation | SDK `skills/api-bible/references/errors-and-quotas.md`, "Caching" (`ts-v2.0.2`, unchanged on `main`) | SDK guidance on how much to store. Neither the Terms nor the care article states it. |
| At most **200 verses** per passage response | Observed API behavior (see above) | Response cap. It limits one call, not what a host may store. |

The same SDK section says lists of Bibles and books "change rarely and are safe to cache longer". API.Bible sends no change notifications. Removal requests must be honored within 24 hours (§13) or 72 hours (§10, termination). The adapter still refreshes discovery and publisher metadata after 14 days and preserves the original `cache.expiresAt`. It does not enforce the 500-verse limit, which the host owns.

## Licensing and use limits

[Section 4.2](https://api.bible/terms-and-conditions) requires written API.Bible approval for redistribution. Refreshable caching alone does not establish permission to bundle Scripture with an application.

A working key does not grant content rights. Plan and translation licenses decide access. Starter is noncommercial even for public-domain text. Terms §12 require DRM (copy and distribution limits, printing capped at 100 verses, territory, and device count). §9 limits AI training and electronic correspondence to public-domain, permissively licensed, or holder-authorized text. NKJV has its own restriction.

[Pro Commercial](https://care.api.bible/article/384-understanding-commercial-use) covers eligible translations selected and licensed for commercial use. Noncommercial licenses do not automatically carry over. The [noncommercial agreement](https://api.bible/terms-and-conditions) bars in-app purchases. Its revocable exception for minor, nonintrusive donation links excludes for-profit companies. Edition metadata cannot establish the app’s plan, payment flow or license scope, so `getUsage` leaves commercial permission unknown.

## Gaps and drift

Each item below was confirmed against the official spec, the SDK, or the public-domain recordings.

1. **`scriptDirection` casing.** The official spec and all 45 recorded languages use `"LTR"`/`"RTL"`. The adapter now compares case-insensitively for both passage data and displays, and still accepts lowercase.
2. **403 means several things.** A 403 can mean an invalid key, an unknown or unlicensed Bible, an exhausted quota, or an inactive application. The official SDK throws an `AuthError` carrying the API's `message`. The adapter matches the start of the documented messages, so trailing diagnostics are allowed, and maps them to `authentication`, `unavailable`, or `rate_limit`. Any other 403 stays `authentication`. Returned errors carry a fixed adapter message and no cause. Message wording is not part of the official spec, so a reworded message falls back to `authentication`.
3. **Official spec says `content` is always a string.** With `content-type=json` it is an array of nodes. Decoding a node array through a client generated from the official spec fails (`Expected string at data.content`). The node structure (`type`, `name`, `attrs.style`, `attrs.verseId`, `items`, `text`) is not specified anywhere official. The adapter's own Effect Schema is the only definition, and this subset deliberately types nodes as open objects.
4. **Official spec makes `Bible.relatedDbl` a required string.** Live responses return `null`, so the official-spec client fails to decode the BSB `GET /bibles` and `GET /bibles/{id}` recordings. This subset omits the field.
5. **Official spec over-requires fields** (`orgId`, `chapterIds`, `verseCount`, `Language.script`, `nameLocal`, …). The SDK makes most of them optional. This subset requires only the fields the adapter validates.
6. **Undocumented errors.** The official spec documents no error body schema and omits 403 on `GET /bibles`. The SDK guidance documents `{ statusCode, error, message }` and says 403 can occur on any request. This subset includes that response on all nine operations, including both audio routes.
7. **`meta` in fixtures.** The SDK recordings have FUMS tokens stripped (`meta: {}`), so they cannot confirm `meta.fumsToken`. Both the official spec and SDK guidance say content responses carry it, so this subset requires it, as the adapter does.
8. **Official spec lint.** Redocly reports 2 errors (a leftover Swagger 2 `host`, and an invalid security scheme name `"API Key"`) and 3 warnings (no license, `$ref` siblings). The generator still accepts it.

## Direct Effect transport

The `apiKey` option ships in `src/providers/api-bible.ts` (`viaHttp`). It is opt-in beside `client`; neither is the default, and passing both throws. Its tests in `src/providers/api-bible.test.ts` run the official client and the direct transport against one mocked `fetch` with an invented key, through `/data`, `/data/effect`, and `getPassageDisplay`. The original six operations were checked offline. Search was also checked live on both transports.

Credential boundary, as implemented:

- The key is wrapped in Effect `Redacted` at construction (a caller may pass one) and unwrapped only into the outgoing `api-key` header.
- The URL origin is fixed to `https://rest.api.bible/v1`; there is no base URL option. `FetchHttpClient.RequestInit` is replaced with `{ redirect: "manual" }`, so a host's `RequestInit` cannot add `redirect: "follow"`, credentials, or headers.
- `TracerPropagationEnabled` is off, so no `traceparent` or `b3` goes to API.Bible. `api-key` is added to `Headers.CurrentRedactedNames`, so request spans and logged `Headers` show `<redacted>` (Effect's defaults cover only `authorization`, `cookie`, `set-cookie` and `x-api-key`).
- Turning off propagation does not hide search terms from local spans. The adapter adds `query` to `UrlParams.CurrentRedactedNames` so `url.full` and `url.query` show `query=REDACTED` while the path and response status remain visible.
- A host that provides its own `FetchHttpClient.Fetch`, or replaces global `fetch`, runs code that receives the key and the reader's search terms. Do not log the raw headers or URL.
- Every failure is rebuilt by the same `upstreamError` classifier as the SDK path, with a fixed message and no cause, so no URL, body, header, or key leaves in an error.
- Construction throws `unsupported` when `window` or `importScripts` exists, for both options, before any request. The `./providers/api-bible` export maps `browser` to `null` and resolves only under `node`.

The earlier offline comparison covered the original six operations. The prototype allowed a loopback base URL for testing. The shipped `apiKey` transport accepts only the fixed API.Bible endpoint above.

| Check | Official SDK 2.0.2 | Direct prototype |
| --- | --- | --- |
| Requests for all six operations | Path, query (compared regardless of order), `api-key` and `Accept: application/json` | Identical |
| Redirects | `redirect: "manual"`, never followed | Same, through `FetchHttpClient.RequestInit` |
| Base URL and key | HTTPS only, except loopback; rejects a blank key | Same in the prototype |
| Body limits | 10 MiB by `Content-Length` and while streaming; rejects non-JSON 2xx and empty bodies | Same |
| Trace headers to API.Bible | None | None after `TracerPropagationEnabled` is set to `false` (Effect's default sends `traceparent` and `b3`) |
| Key in logged requests | Not applicable | Effect redacts `x-api-key` but not `api-key` by default; the prototype adds it |
| Discovery, passage data, FUMS token, attribution, sanitized display | Baseline | Identical output from `/data/effect` and `getPassageDisplay` |
| 25 error cases (401; 403 key, Bible, daily, monthly overage, nested message, inactive app, other; 404; 400; 405; 429; 500; HTML 503; 302; HTML 200; empty 200; bodiless 204, 401 and 404; bad JSON; two oversize 200 bodies; oversized 429; transport failure) | Baseline | Same `ScriptureError` code, message and call count; no key in any error |
| Interruption | Aborts the in-flight `fetch` | Same |
| `User-Agent` | `api-bible-sdk-js/2.0.2` | Runtime default (none set). Whether API.Bible relies on it is unknown |

FUMS reporting, caching, attribution, HTML sanitization and display rules were already in the adapter or host, not the SDK. The SDK only types `meta.fumsToken`, so a direct transport changes none of them.

The same tests found three gaps in the adapter, independent of transport. One is fixed:

- **Fixed: final SDK failures are no longer retried.** A redirect, an HTML or empty 2xx, or an oversized body reaches the adapter as the SDK's base `ApiError`. An HTML 5xx is a `ServerError` and still retries. The adapter used to call it `network`, so Effect retried it, making 3 calls under the default policy. It is now `invalid_response`, made once and not retryable, including an oversized 429. Other oversized 4xx bodies keep their non-retryable codes. The SDK has named this class `ApiError` since its first release and uses the base class only for failures it does not retry. `ServerError`, `RateLimitError` and `NetworkError` still retry.
- **Neither path honors `Retry-After` on a 429.** The host sets `maxAttempts: 1`, so the SDK cannot honor it, and `RequestPolicy` uses its own backoff. The API currently sends no 429.
- **Displays still require Effect.** `createApiBibleProvider` returns only Effect methods: no `.effects` and no Promise `getPassage`. `/data` and `/data/effect` compose with it, and `RequestPolicy` from `/data/effect` controls its retries and deadline. The documented display route still has to import `effect` and call `Effect.runPromise`. A Promise edge cannot reuse `withPromises` unchanged, because `listVersions` is already an Effect method on this provider.

Still open before the direct transport could become the documented default: check live JSON and HTML bodies, an RTL Bible, and whether API.Bible relies on `User-Agent`.

## Validation

I ran these locally under `.amp/in/orb-backup/apibible-validate` with no key and no live API calls:

- `redocly lint openapi.json`: valid, no errors or warnings.
- `@apidevtools/swagger-parser validate`: passed.
- `@effect/openapi-generator@4.2.1` (matches the repo's `effect@4.2.1`): generated an `httpclient` with all six operations, and `tsc --strict` passed. The official spec also generated a client and type-checked.
- I decoded the SDK's public-domain BSB recordings with the generated schemas. List and get Bibles, books, and chapters decode with this subset. The official spec fails on both Bible operations (`relatedDbl`). Chapter and passage `text` bodies decode with both once a placeholder `fumsToken` is added (the fixtures strip it). A JSON node-array body decodes with this subset only. The documented 403 error body decodes.

Not checked: live responses outside search, `content-type=html`/`json` bodies from the live API, and RTL Bibles.
