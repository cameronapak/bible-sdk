# YouVersion Platform HTTP description

`openapi.json` is an independent OpenAPI 3.1 description of the eight YouVersion Platform HTTP requests that Bible SDK's YouVersion adapter makes. YouVersion did not write or endorse it. It describes the interface only. It contains no Scripture, no copyright notices, and no credentials.

**Verdict:** YouVersion publishes no reusable spec, so this description was written from public documentation and the Apache-2.0 SDK. It is good for documentation, drift checks, and response validation in tests. **Keep `@youversion/platform-core` as the runtime transport.** Do not replace it with a generated Effect HTTP client unless YouVersion confirms, in writing, that a client without the SDK still meets its usage-reporting condition and display requirements (see [Reporting](#reporting-ties-the-adapter-to-the-official-sdk)).

## No official spec can be reused

- **API reference:** [developers.youversion.com/api](https://developers.youversion.com/api) is rendered from an internal `openapi.yaml`. Its page data names `/app/devdocs/apis/openapi.yaml`, but that path returns 404. So do `/openapi.json`, `/openapi.yaml`, `/api/openapi.json`, and `/api/openapi.yaml`. The reference has no download link and states no license.
- **GitHub:** the `youversion` organization has no public OpenAPI repository. [`youversion/platform-sdk-react`](https://github.com/youversion/platform-sdk-react) is Apache-2.0 and contains no spec file. Its changelog (1.32.0) mentions syncing schemas "with the latest OpenAPI spec", which confirms that a private spec exists.
- **Terms:** the [Platform Terms of Use](https://platform.youversion.com/terms) (last modified 2026-08-17) forbid copying YouVersion IP or making derivative works of it, except as licensed. Under those terms, Apache-2.0 governs the open-source SDK. No copy of the private spec or of the reference pages is included here.

**Publishing decision:** the maintainer decided to publish this file without asking YouVersion. Everything it describes is already public in YouVersion's developer docs and its Apache-2.0 SDKs, and the file copies none of YouVersion's text. It is not exported from the package.

## Provenance and revisions

| Source | Revision checked |
| --- | --- |
| Bible SDK adapter, [`src/providers.ts`](../../src/providers.ts) `createYouVersionProvider` | `origin/main` a185544 |
| `@youversion/platform-core` (Apache-2.0, npm `latest`) | 3.4.0, published 2026-12-15. Read from `node_modules/@youversion/platform-core/dist` |
| [API Usage](https://developers.youversion.com/api-usage), [Bibles API](https://developers.youversion.com/api/bibles), [Verse of the day API](https://developers.youversion.com/api/verse-of-the-days), [Fonts API](https://developers.youversion.com/api/fonts), [Error Codes](https://developers.youversion.com/error-codes), [Caching](https://developers.youversion.com/guides/caching), [Display Bible HTML](https://developers.youversion.com/guides/display-bible-html) | Read 2026-12-17. Most pages say they were last modified 2026-12-17 |
| [Platform Terms of Use](https://platform.youversion.com/terms) and [Platform FAQ](https://www.youversion.com/platform) | Read 2026-12-17. Terms last modified 2026-08-17 |

`info.version` (`2026-12-17`) is the date of that review. When the SDK or the docs change, check them again and change that date.

## Adapter operations map to eight requests

| Adapter operation | SDK call | HTTP request (`operationId`) |
| --- | --- | --- |
| `listVersions` | `getVersions(client, "*", undefined, { page_size: 99, fields, page_token })` | `GET /v1/bibles` (`listBibles`), repeated until `next_page_token` is empty |
| `listBooks` | `getBooks` | `GET /v1/bibles/{bible_id}/books` (`listBooks`) |
| `listChapters` | `getChapters` | `GET /v1/bibles/{bible_id}/books/{book_id}/chapters` (`listChapters`) |
| `getPassageData` | `getVerses`, `getPassage(… "text", false, false)`, `getVersion`, and `getPassage(… "html", false, true, false)` only with `includeNotes` | `listVerses`, `getPassage`, `getBible` |
| `getPassageDisplay` | `getPassageDisplay({ includeHeadings: true, includeNotes: true })` | `getPassage` with `format=html` and `getBible`, then a local HTML transform |
| `getVerseOfTheDay` | `getVOTD(client, day)` | `GET /v1/verse-of-the-days/{day}` (`getVerseOfTheDay`) |
| Native HTML display | `getBibleStylesheets` only builds a URL. The browser fetches it from a `<link>` | `GET /v1/fonts/1/stylesheet?app_key=…` (`getFontStylesheet`) |

The file describes no other endpoint. Search, highlights, notes, images, audio, languages, licenses, sign-in, and the full-year verse calendar are out of scope because the adapter does not use them. Schemas list only the fields that the adapter or the SDK reads.

## The SDK adds requirements beyond plain HTTP

These come from the SDK's code in 3.4.0. They are not in the spec, because they are not part of the HTTP contract.

- **Headers on every request:** `X-YVP-App-Key`, `X-YVP-Sdk: ReactSDK=3.4.0`, `Content-Type: application/json`, and `X-YVP-Installation-Id` when storage allows it.
- **10-second timeout** per request. Bible SDK's `RequestPolicy` (15 seconds, two retries) wraps it.
- **Input checks:** the SDK checks version IDs, book IDs, and chapter numbers before sending. It also checks responses (Zod) for VOTD and display.
- **HTML transform:** `getPassageDisplay` transforms and sanitizes HTML with `DOMParser`, or with `jsdom` on servers. The adapter's footnote rewrite relies on the transformed `data-verse-footnote` attributes. The docs say raw REST HTML is safe to render but lacks those attributes.
- **Display resources:** the SDK supplies the container attributes `data-yv-sdk` and `data-slot="yv-bible-renderer"`, the Bible CSS at `https://cdn.youversion.com/platform/1/bible.css`, and the font stylesheet URL.
- **Optional allowlists:** the SDK can restrict versions to an allowlist and make extra metadata requests to enforce it. The adapter does not configure an allowlist.

## Auth uses one app key, which reaches browsers

- The key travels in the `X-YVP-App-Key` header (`appKeyHeader`). Only the font stylesheet takes it as the `app_key` query parameter (`appKeyQuery`), because a `<link>` cannot send headers. The query form leaks into page markup, logs, and `Referer`.
- A gateway rejects missing, unknown, or disabled keys with 401 and a `fault` body. On 2026-12-17, an unauthenticated request to `/v1/bibles/3034` and one to `/v1/fonts/1/stylesheet` each returned 401 with `steps.oauth.v2.FailedToResolveAPIKey`. A preflight allowed any origin and any header (`access-control-allow-origin: *`).
- 403 means the key is valid but the app has not accepted that Bible's publisher license. Metadata is gated the same way. Bible SDK maps both 401 and 403 to `authentication`.
- **Unresolved conflict:** the official examples put the key in browser code. The Terms' License Conditions require keys to stay confidential. Bible SDK calls it the "public" app key and tells users to confirm the policy. No live call was made with a real key, and no key is stored here.

## Reporting ties the adapter to the official SDK

The Terms' License Conditions require developers to "enable and maintain any usage reporting mechanisms built into YV IP". The SDK's `X-YVP-Sdk` and `X-YVP-Installation-Id` headers are the only reporting-like signals in the requests this adapter makes. The docs don't say whether they are that mechanism. A client that omits them may breach this condition. A client that copies them would report a fake SDK identity. **This is why the official SDK should stay the transport.** Bible SDK's `reporting` display field covers API.Bible FUMS only. It has no YouVersion entry.

## Attribution comes from version metadata on every request

- The SDK uses the version's `copyright`, or its `promotional_content` when `copyright` is blank. It fails when both are blank. Both the adapter's data path and its display path fetch `GET /v1/bibles/{id}` with every passage, so attribution stays current.
- The adapter appends "Source: YouVersion Platform" and a link to the developer docs. The maintainer accepted this factual source credit. It names the data source and does not imply endorsement, which the Terms forbid.
- `publisher_url` can be an empty string. The adapter filters it out.

## Privacy: the browser client stores an installation ID

- On the first YouVersion request, the browser client saves a random installation ID in the site's `localStorage` under `x-yvp-installation-id`. It sends the ID in the `X-YVP-Installation-Id` header on subsequent API requests as well as the first. The ID persists until the reader clears site data. When storage is unavailable or blocked, the client neither saves nor sends an ID.
- Bible SDK has no setting to disable the ID, and YouVersion documents no opt-out. Sites that use the YouVersion provider can describe this in their privacy policy.
- The Terms state that YouVersion owns Aggregate Data from Tool use, and they bring user PII under the [Bible.com privacy policy](https://www.bible.com/privacy). Publishers also receive developer PII to check license eligibility.
- AO Lab stays the default provider. No YouVersion request runs unless a page selects `youversion`.

## Caching: follow Cache-Control and never keep copies

- The caching guide says to reuse a response only as long as `Cache-Control` `max-age` allows, to honor `Vary` and `private`, and to treat a missing header as no reuse. It also says not to bulk-download Bibles or store text permanently.
- The adapter sets `cacheTimeToLive: Duration.zero` and fetches attribution on every request. Browser HTTP caching under the SDK's `fetch` is the only reuse. That matches the guide.
- The 401 response checked on 2026-12-17 had no `Cache-Control`. Authenticated `Cache-Control` values were not observed.

## Display needs YouVersion's CSS, hosted font, and container attributes

When showing native HTML, apply the returned container attributes and load both stylesheets. Load Untitled Serif only through the Fonts API, never self-hosted. Keep attribution as escaped text. A strict CSP needs `cdn.youversion.com` in `style-src` and `font-src`, and `api.youversion.com` in `style-src`. The adapter's `youversion-native-html` instruction already says this.

## Gaps and drift

- **The 429 response has no CORS headers** (Error Codes guide). In a browser, `fetch` fails with a `TypeError`, so neither the status nor `Retry-After` is readable, and Bible SDK reports `network`. The SDK doesn't expose `Retry-After` on servers either. So the adapter retries neither `rate_limit` nor rejected fetches. It still retries 5xx and timeouts. The browser case comes from the docs and was not reproduced.
- **204 No Content has no body.** The SDK returns `""` or `undefined` for it, and the adapter decodes either as an empty collection.
- **412 (archived app)** and **422** surface as `unavailable`, with no distinct message.
- **The verse-of-the-day path has no year**, so the adapter rejects other years. It sends no `language_ranges[]`, so `image_id` is always null.
- **Book introductions** (`GEN.INTRO`) are valid upstream passage IDs. Bible SDK's `PassageId` pattern rejects them.
- **Parameter names differ from the official reference.** Path parameters are named `bible_id` here but `bible_id_path` there. That does not affect requests, but tools that compare names will report a difference.
- **Drift to watch:** new SDK headers, SDK minor releases (it moves fast: 3.4.0 renamed parameters), required fields becoming optional, and new error shapes. The SDK's changelog is the best early signal.

## Validation

Everything below ran locally on 2026-12-17. Nothing was added to the repository's tooling.

- `pnpm dlx --package=@redocly/cli@2.94.0 redocly lint openapi.json --extends=recommended-strict` reports a valid description with no warnings or errors.
- Ajv 2020-12 checked the components against these cases:
  - Every inline 200 example validates against its own schema (7 operations).
  - The mock shapes in `src/data.test.ts` and `src/providers.test.ts` validate: VOTD, verses, passage, version, and the catalog page.
  - The live unauthenticated 401 body validates as `GatewayFault`.
  - Four wrong shapes are rejected: day 0, a missing `image_id`, a string version ID, and a missing `reference`.
- No request used a real app key, so authenticated responses were not compared against the spec.

Examples use made-up titles and notices, plus the placeholder "Exact Scripture." from the repository's tests. They contain no publisher text.
