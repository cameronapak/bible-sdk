# YouVersion Platform HTTP description

`openapi.json` is an independent OpenAPI 3.1 description of the sixteen YouVersion Platform HTTP requests that Bible SDK's YouVersion adapter makes. YouVersion did not write or endorse it. It describes the interface only. It contains no Scripture, no copyright notices, and no credentials.

**Verdict:** YouVersion publishes no reusable spec, so this description was written from public documentation and the Apache-2.0 SDK. It is good for documentation, drift checks, and response validation in tests. **The adapter calls these requests directly through `httpGetJson` and no longer depends on `@youversion/platform-core`.** The reporting basis is the maintainer's confirmation, recorded under [Reporting](#reporting-bible-sdk-identifies-itself-and-keeps-the-installation-id). It is not a public YouVersion statement or separate written approval from YouVersion.

## No official spec can be reused

- **API reference:** [developers.youversion.com/api](https://developers.youversion.com/api) is rendered from an internal `openapi.yaml`. Its page data names `/app/devdocs/apis/openapi.yaml`, but that path returns 404. So do `/openapi.json`, `/openapi.yaml`, `/api/openapi.json`, and `/api/openapi.yaml`. The reference has no download link and states no license.
- **GitHub:** the `youversion` organization has no public OpenAPI repository. [`youversion/platform-sdk-react`](https://github.com/youversion/platform-sdk-react) is Apache-2.0 and contains no spec file. Its changelog (1.32.0) mentions syncing schemas "with the latest OpenAPI spec", which confirms that a private spec exists.
- **Terms:** the [Platform Terms of Use](https://platform.youversion.com/terms) (last modified 2026-08-17) forbid copying YouVersion IP or making derivative works of it, except as licensed. Under those terms, Apache-2.0 governs the open-source SDK. No copy of the private spec or of the reference pages is included here.

**Publishing decision:** the maintainer decided to publish this file without asking YouVersion. Everything it describes is already public in YouVersion's developer docs and its Apache-2.0 SDKs, and the file copies none of YouVersion's text. It is not exported from the package.

## Provenance and revisions

| Source | Revision checked |
| --- | --- |
| Bible SDK adapter, [`src/providers.ts`](../../src/providers.ts) `createYouVersionProvider` | this change, based on `origin/main` `d15485a` |
| `@youversion/platform-core` (Apache-2.0), the former transport | Parity baseline: 3.5.0 in the packed ES module (resolved from `^3.4.0`), 3.4.0 bundled in the packed script tag; upstream latest 3.6.0 (2026-12-21) |
| [`youversion/platform-sdk-react`](https://github.com/youversion/platform-sdk-react) source, as an optional reference for reporting, installation ID, and display | `324af21` (core 3.4.0), `ecc9a6d` (endnotes, 2026-12-28) and `bbe497a` (`main`, 2026-12-30) |
| [API Usage](https://developers.youversion.com/api-usage), [Bibles API](https://developers.youversion.com/api/bibles), [Verse of the day API](https://developers.youversion.com/api/verse-of-the-days), [Fonts API](https://developers.youversion.com/api/fonts), [Error Codes](https://developers.youversion.com/error-codes), [Caching](https://developers.youversion.com/guides/caching), [Display Bible HTML](https://developers.youversion.com/guides/display-bible-html) | Read 2027-01-01. Docs sitemap last modified 2026-12-22 |
| [Platform Terms of Use](https://platform.youversion.com/terms) and [Platform FAQ](https://www.youversion.com/platform) | Read 2027-01-01. Terms last modified 2026-08-17 |

`info.version` is the date of the latest revision, including search, book introductions, the book detail route and the live introduction ID alias on 2027-01-02. When the SDK or the docs change, check them again and change that date.

## Adapter operations map to sixteen requests

[Audio Bibles](https://developers.youversion.com/api/audio-bibles), checked 2026-12-23: keep the same direct transport, public app key and reporting headers. Match `bible_id` and use `stable_id` for selection, never for routing. The app-private chapter carries nullable timings, MP3 and HLS sources. Load playback URLs unchanged without API headers. Preserve the recording copyright. No persistent or offline rights inferred.

Streaming review, 2026-12-24: the [REST contract](https://developers.youversion.com/api/audio-bibles) says the catalog returns “the audio Bibles that the calling app can play” and requires a chapter request before offering playback. The [audio guide](https://developers.youversion.com/sdks/javascript/guides/audio) plays that chapter directly. Treat the official API’s app-specific catalog match plus a validated playable chapter as the in-app streaming signal. Do not ask for duplicate confirmation or infer this from a public app key, custom host or index alone. [Platform terms](https://platform.youversion.com/terms) leave biblical works to their licensors. The app must still honor those licenses, reporting and withdrawals. A narrower app policy takes precedence.

| Adapter operation | HTTP request (`operationId`) |
| --- | --- |
| `listRecordings` | `GET /v1/audio-bibles` (`listAudioBibles`), paged by version |
| `getAudio` | Recheck the recording, then `GET /v1/audio-bibles/{audio_bible_id}/books/{book_id}/chapters/{chapter_id}` (`getAudioChapter`) |
| `listVersions` | `GET /v1/bibles?language_ranges[]=*&page_size=99&fields[]=…` (`listBibles`), repeated until `next_page_token` is empty |
| `listBooks` | `GET /v1/bibles/{bible_id}/books` (`listBooks`) |
| `listChapters` | `GET /v1/bibles/{bible_id}/books/{book_id}/chapters` (`listChapters`) plus `GET /v1/bibles/{bible_id}/books/{book_id}` (`getBook`) for an optional introduction |
| `getPassageData` | `listVerses`, `getPassage` with `format=text&include_headings=false&include_notes=false`, `getBible`, and `getPassage` with `format=html&include_headings=false&include_notes=true` for notes, cross-chapter verification or a single-verse text 404. Book introductions skip `listVerses` and verse-marker checks. |
| `getPassageDisplay` | `getPassage` with `format=html&include_headings=true&include_notes=true` and `getBible`, then the ported HTML transform. Book introductions use their `BOOK.INTRO` ID without verse markers. |
| `getVerseOfTheDay` | `GET /v1/verse-of-the-days/{day}` (`getVerseOfTheDay`) |
| Native HTML display | The adapter only builds `GET /v1/fonts/1/stylesheet?app_key=…` (`getFontStylesheet`); the browser fetches it from a `<link>` |
| `search` | `GET /v1/search-{verses,images,videos,topics,unified}` (one route per request) |

Book introductions (2027-01-01, live-checked 2027-01-02): public docs accept `BOOK.INTRO` on passages and expose optional `intro.passage_id` metadata on a book. `listChapters` requests the book and chapter list together and prepends `{ passageId, kind: "intro" }` only when `intro.passage_id` matches `BOOK.INTRO`. Data and display requests use the passage endpoint without verse-list validation; notes keep `passageId` equal to the introduction. In the live check, book metadata advertised `GEN.INTRO` while passage responses returned `GEN.INTRO1`; the adapter accepts that numeric-suffix alias and keeps the SDK's `passageId` canonical as `BOOK.INTRO`. Edition 3034's BSB exposed no introduction metadata, while edition 111 did. `capabilities.introductions` is true for YouVersion.

Cross-chapter ranges (2026-12-21): BSB returned 404 for both `ISA.52.13-53.12` and `ISA.52.13-ISA.53.12`. For data and displays, use `listVerses` per chapter and send single-chapter IDs (`ISA.52.13-15`, `ISA.53.1-12`). Keep reporting headers on every request, fetch attribution once per SDK call and transform HTML separately per chapter so verse and note numbers stay local.

The shared passage request checks the returned ID for every text and HTML response. Within a single chapter, displays and data with notes reject numeric verse markers outside the selection, descending ranges and endpoints that are not positive safe integers. Ignore references inside notes, allow missing markers and accept combined verses that overlap the selection. A note on a combined verse keeps the full range in its passage ID and display label, and its offset in the plain text. This checks only HTML already requested. Plain text alone has no markers, and a matching ID cannot prove completeness.

For cross-chapter data, request marked HTML without headings alongside each plain-text slice even when notes are off. Reject disagreement with the edition’s verse list or the non-whitespace Scripture characters in the HTML.

BLT (3254) lists Matthew 17:21 but returns 404 for that verse in text format. Its HTML returns 200 with a verse marker and a footnote. After a single listed verse returns a text 404, the adapter accepts empty text only if the same edition’s HTML confirms the exact passage ID, only the requested verse marker, a nonempty footnote and no Scripture. Combined markers cannot establish this single-verse exception. It returns the note only with `includeNotes`. It never extracts replacement Scripture from HTML.

Search revision (2026-12-20): checked the Apache-2.0 platform-core 3.5.0 search methods and authenticated response shapes. Keep direct GETs and reporting headers. Verses, images and videos page by token. Topics and unified results do not page. Videos use Accept-Language rather than a Bible ID. Live video hits can have null passage_ids. Return identifiers and descriptive metadata only, without playback, media display or storage rights. Search queries go to YouVersion.

The file describes no other endpoint. Suggestions, highlights, notes, media detail, languages, licenses, sign-in, and the full-year verse calendar are out of scope because the adapter does not use them. Schemas list only the fields that the adapter reads. The 3.6.0 `VideosClient.getVideos()` route and `parseUsfmReferenceWithIntro` utility are upstream additions; the adapter supports `BOOK.INTRO` directly and does not expose video browsing.

## The adapter keeps what the SDK added beyond plain HTTP

SDK 3.4.0 added these on top of the HTTP contract. The direct adapter keeps each one, or says why not.

- **Headers:** `X-YVP-App-Key` on every request, `X-YVP-Sdk: BibleSDK=<package version>` instead of the SDK's `ReactSDK=<version>`, and `X-YVP-Installation-Id` when storage allows. It drops the SDK's `Content-Type: application/json`, which a GET has no body for. The version is stamped from `package.json` at build time.
- **Timeout and cancellation:** `RequestPolicy` (15 seconds across two retries) replaces the SDK's 10-second per-request timer. Interruption and the deadline now abort the fetch, which the SDK could not do.
- **Response checks:** Effect Schema validates the 13 fields exposed through `yvpBibleVersion`, discards other keys and checks the returned version ID against the request. `abbreviation`, `title`, `books`, and `youversion_deep_link` are optional but validated when present.
- **HTML transform:** `src/providers/youversion-html.ts` adapts the Apache-2.0 transform from `324af21`, including the endnote fix in `ecc9a6d`. It sanitizes markup, wraps verses, normalizes tables and renders Bible SDK note buttons directly for both `.yv-n.f` footnotes and `.yv-n.fe` endnotes. It also accepts previously transformed footnote anchors. Browsers use `DOMParser`. Servers load `parse5` for display only. `/server` applies the same rules with native note popovers, restricted data attributes, hosted stylesheets and credit. Render per request with a browser-approved public app key. Share upgrades independently, without another passage request. This grants no storage or redistribution rights.
- **Plain-text fallback:** If single-chapter HTML returns 404, lacks content in a matching response, or sanitizes to an empty display, request the same edition and passage through `getPassageData`. A formatting failure can also use that path after the HTML passes marker checks. Cross-chapter requests still require complete marked HTML. Never recover authorization errors, inconsistent IDs or contradictory markers. Require nonblank text and matching fresh credit, and keep the same reporting headers. `plainTextFallback: true` tells renderers to disclose that formatting and notes are unavailable. The component shows that notice separately from the Scripture. This does not expand the app's permitted uses.
- **Display resources:** for native HTML the adapter returns the same container attributes (`data-yv-sdk`, `data-slot="yv-bible-renderer"`), Bible CSS URL, and font stylesheet URL with the app key URL-encoded. The escaped plain-text fallback preserves whitespace without native HTML resources.
- **Optional allowlists:** the SDK could restrict versions to an allowlist. The adapter never configured one.

## Auth uses one app key, which reaches browsers

- The key travels in the `X-YVP-App-Key` header (`appKeyHeader`). Only the font stylesheet takes it as the `app_key` query parameter (`appKeyQuery`), because a `<link>` cannot send headers. The query form leaks into page markup, logs, and `Referer`.
- A gateway rejects missing, unknown, or disabled keys with 401 and a `fault` body. On 2026-12-17, an unauthenticated request to `/v1/bibles/3034` and one to `/v1/fonts/1/stylesheet` each returned 401 with `steps.oauth.v2.FailedToResolveAPIKey`. A preflight allowed any origin and any header (`access-control-allow-origin: *`).
- Bible SDK maps 401 and 403 to `authentication`. The [Bibles API](https://developers.youversion.com/api/bibles) now documents metadata with a valid public app key without a Bible license, and `all_available` discovery beyond the app’s licenses. Child resources including books still require the license.
- Public finder review (2026-12-28): the [Platform terms](https://platform.youversion.com/terms) reserve publication and redistribution rights. No grant was established to publish an authenticated catalog in a third-party comparison. Link to the [Platform directory](https://platform.youversion.com/content-library/bibles); don’t mirror catalog or [developer-specific license responses](https://developers.youversion.com/api/licenses). Confirm Tool terms or written authorization, reporting, caching and removal obligations before expanding.
- **Unresolved conflict:** the official examples put the key in browser code. The Terms' License Conditions require keys to stay confidential. Bible SDK calls it the "public" app key and tells users to confirm the policy. Only the search checks used a real public app key. No key is stored here.

## Reporting: Bible SDK identifies itself and keeps the installation ID

The Terms' License Conditions require developers to "enable and maintain any usage reporting mechanisms built into YV IP". What is confirmed, and by whom:

- **Public guidance (read 2026-12-18):** [API Usage](https://developers.youversion.com/api-usage) presents the REST API for "a fully custom integration", and its examples and the [Display Bible HTML](https://developers.youversion.com/guides/display-bible-html) REST example send only `X-YVP-App-Key`. Neither page names `X-YVP-Sdk` or `X-YVP-Installation-Id` or states a reporting rule for REST clients. The [JavaScript SDK reference](https://developers.youversion.com/sdks/javascript/index) documents the installation ID and that `additionalHeaders` override the SDK's headers.
- **Upstream records (not terms):** `youversion/platform-sdk-react` ADR 0002 says `X-YVP-Sdk` exists "so platform telemetry can attribute traffic to the SDK", and its changelog (`02c2330`) lets wrappers replace it with their own identifier. YouVersion's React Native SDK sends `ReactNativeSDK=<version>`.
- **Maintainer's confirmation (2026-12-18):** Cam Pak confirmed that YouVersion permits this independent client to send `X-YVP-Sdk: BibleSDK=<version>` and keep the existing `X-YVP-Installation-Id` behavior to satisfy its reporting requirements. This record is that confirmation as relayed by the maintainer. It is not a public statement or separate written approval from YouVersion. If YouVersion's terms or guidance change, recheck this section.

Bible SDK's `reporting` display field covers API.Bible FUMS only. It has no YouVersion entry.

## Attribution comes from version metadata on every request

- The adapter uses the version's `copyright`, as the SDK and the display guide do, or its `promotional_content` when `copyright` is blank. It fails when both are blank. Both the adapter's data path and its display path fetch `GET /v1/bibles/{id}` with every passage, so attribution stays current.
- The adapter returns the publisher notice without adding a YouVersion brand link. The [Platform Terms](https://platform.youversion.com/terms) restrict use of marks, including the name, unless the applicable Tool terms or written permission allow it. Check your agreements before adding branding.
- Display links the escaped notice to a valid HTTP(S) `publisher_url`. Empty or unsafe links leave the notice readable. The fallback checks both the fresh notice and publisher URL against the requested edition.
- Headings and verse labels alone do not establish readable content. A genuine publisher note can stand in place of a verse. Reject empty chapter slices rather than displaying a partial range.

## Privacy: the browser client stores an installation ID

- Each attempt reads `x-yvp-installation-id` from `window.localStorage`, reusing the web client's ID or saving a new random ID if absent. Unlike the former SDK, Bible SDK keeps no in-memory copy and ignores server-global storage. If storage is unavailable, blocked or rejects the write, it omits `X-YVP-Installation-Id`, including any host-provided default. Clearing site data therefore takes effect on the next attempt, even during retries.
- Bible SDK has no setting to disable the ID, and YouVersion documents no opt-out. Sites that use the YouVersion provider can describe this in their privacy policy.
- The Terms state that YouVersion owns Aggregate Data from Tool use, and they bring user PII under the [Bible.com privacy policy](https://www.bible.com/privacy). Publishers also receive developer PII to check license eligibility.
- AO Lab stays the default provider. No YouVersion request runs unless a page selects `youversion`.

## Caching: follow Cache-Control and never keep copies

- The caching guide says to reuse a response only as long as `Cache-Control` `max-age` allows, to honor `Vary` and `private`, and to treat a missing header as no reuse. It also says not to bulk-download Bibles or store text permanently.
- The adapter sets `cacheTimeToLive: Duration.zero` and fetches attribution on every request. Browser HTTP caching under `fetch` is the only reuse. That matches the guide.
- The 401 response checked on 2026-12-17 had no `Cache-Control`. Authenticated `Cache-Control` values were not observed.

## Display needs YouVersion's CSS, hosted font, and container attributes

When showing native HTML, apply the returned container attributes and load both stylesheets. Load Untitled Serif only through the Fonts API, never self-hosted. Keep attribution as escaped text. A strict CSP needs `cdn.youversion.com` in `style-src` and `font-src`, and `api.youversion.com` in `style-src`. The adapter's `youversion-native-html` instruction already says this.

## The direct adapter matched the SDK on every surface

Offline fixtures compared packed builds of `41562fe` (SDK 3.5.0 in the ES module) and the direct adapter through `/data`, `/data/effect`, `/providers/youversion` `.effects`, and `<bible-sdk-passage>`. Catalog pagination, 204 collections, daily verses, text, note offsets, attribution, stylesheet descriptors and rendered DOM matched. The display string now serializes SVG paths with explicit closing tags. Chromium showed identical passage pixels at 1280 and 390 px in both themes with local Bible CSS and a stub font stylesheet. Server display matched across jsdom 24, 28 and 31.

Packed sizes: the script tag fell from 340 KB (109 KB gzip) to 259 KB (87 KB gzip), including the [Apache-2.0 notice and license](../../THIRD_PARTY_NOTICES.md) for the transform. The ES module drops the 112 KB lazy SDK chunk and adds a 5.7 KB lazy transform chunk.

## Gaps and drift

- **The 429 response has no CORS headers** (Error Codes guide). In a browser, `fetch` fails with a `TypeError`, so neither the status nor `Retry-After` is readable, and Bible SDK reports `network`. The SDK doesn't expose `Retry-After` on servers either. So the adapter retries neither `rate_limit` nor rejected fetches. It still retries 5xx. A timeout now fails as `timeout` without a retry, because `RequestPolicy`'s deadline covers the whole retry sequence; the SDK's own 10-second timer surfaced as a retried `network` error. The browser case comes from the docs and was not reproduced.
- **204 No Content has no body.** `httpGetJson` returns `undefined` for a 204, which decodes as an empty collection. A 200 with an empty body is `invalid_response`, where the SDK returned an empty collection.
- **412 (archived app)** and **422** surface as `unavailable`, with no distinct message.
- **The verse-of-the-day path has no year**, so the adapter rejects other years. It sends no `language_ranges[]`, so `image_id` is always null.
- **Parameter names differ from the official reference.** Path parameters are named `bible_id` here but `bible_id_path` there. That does not affect requests, but tools that compare names will report a difference.
- **Bible SDK maintains its adapted transform independently.** Check verse targeting, notes and table layout if YouVersion changes its HTML or `bible.css`.
- **Custom headers make browser requests CORS preflighted.** A preflight on 2026-12-17 allowed any origin and header. If YouVersion narrows that, browser requests fail as `network`.
- **Drift to watch:** new SDK headers, SDK minor releases (it moves fast: 3.4.0 renamed parameters), required fields becoming optional, and new error shapes. The SDK's changelog is the best early signal.

## Validation

Everything below ran locally on 2026-12-17. Nothing was added to the repository's tooling.

- `pnpm dlx --package=@redocly/cli@2.94.0 redocly lint openapi.json --extends=recommended-strict` reports a valid description with no warnings or errors.
- Ajv 2020-12 checked the components against these cases:
  - Every inline 200 example validates against its own schema (7 operations).
  - The mock shapes in `src/data.test.ts` and `src/providers.test.ts` validate: VOTD, verses, passage, version, and the catalog page.
  - The live unauthenticated 401 body validates as `GatewayFault`.
  - Four wrong shapes are rejected: day 0, a missing `image_id`, a string version ID, and a missing `reference`.
- No request in the original validation used a real public app key, so authenticated responses were not compared against the spec.
- The repository's tests drive the adapter through a stubbed `fetch` (`src/test/youversion-fetch.ts`), covering the reporting headers, installation ID storage, DOM-free server display, sanitization, and the cases above. The packed-build comparison harness stays out of the repository; every request went to a placeholder host.

Examples use made-up titles and notices, plus the placeholder "Exact Scripture." from the repository's tests. They contain no publisher text.
