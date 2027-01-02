# @faith-tools/bible-sdk

## 0.22.0

### Minor Changes

- 5351797: Add `BOOK.INTRO` support for YouVersion and API.Bible book introductions in data, displays, chapter discovery, and passage components. `BibleChapter` now includes `{ passageId, kind: "intro" }`, clients expose `capabilities.introductions`, and notes on introductions work. Accept YouVersion's numeric-suffix introduction response IDs while reporting canonical `BOOK.INTRO`. Render YouVersion endnotes (`.yv-n.fe`) through the note pipeline. bible-api.com combined verse ranges now use `verse_end` with the pinned TfTP table kept as a fallback.

## 0.21.0

### Minor Changes

- f7c03eb: Expose `usageKeys` and `usageDecisions(report)` from both data entries. Targeted CLI checks now show the sources for the requested use. Report redistribution restrictions for YouVersion and API.Bible and explain AO Lab’s commercial restriction on the Lexham English Bible.
  
  Include listed and partial book IDs in `catalogBooks` on fetch.bible’s `listVersions()` results so apps can check availability without fetching text.
- 60899e4: Render YouVersion passages without a server DOM using `renderYouVersionPassage` from `/server`. Native notes and credit work without JavaScript. Optionally enable sharing with `defineShare()`. Server display now loads parse5 instead of requiring jsdom. Show verified text with a notice when formatting is unavailable, or a reader message and eligible reference link when verification fails.

## 0.20.1

### Patch Changes

- 80f85ad: Link both READMEs to copyable setup instructions and reading rules for asking an agent for Scripture in your own words.

## 0.20.0

### Minor Changes

- fb17215: Use AO Lab’s structured license evidence and known territorial conditions in `getUsage`. Report redistribution separately from credited reading. With `verifyPassage`, check each chapter against the catalog, preserve edition credit and terms even when they share a link, and require a per-request `noncommercial` declaration where applicable. Expose `findReferences` and `validatePassageId` from both DOM-free data entries.

### Patch Changes

- c36604c: Explain API.Bible’s Pro Commercial licensing and donation limits in `getUsage()` and passage instructions. Commercial permission stays unknown for individual editions until the app verifies its license.
  
  Clarify YouVersion’s free Platform access, paid-app disclosure and limits on temporary caching and offline reading without changing permission statuses.

## 0.19.2

### Patch Changes

- 7fc93f1: AO Lab’s `getUsage()` now recognizes AAB’s CC0 dedication, explains territorial and storage conditions, and distinguishes conflicting licenses from missing evidence. Version discovery and usage checks reject redirected catalogs.

## 0.19.1

### Patch Changes

- 135487d: Keep the previous offline Bible installation when an update contains a verse with no searchable words.
- 135487d: Reject mismatched YouVersion passages, misrouted fetch.bible books and inconsistent API.Bible verse counts. Ignore invalid fetch.bible language entries without losing the catalog. Keep AO Lab editorial headings out of plain Scripture text, withhold BSB permissions when edition evidence conflicts, and report malformed daily passages as typed errors.
  
  Preserve opaque search tokens, keep reader search terms out of SDK HTTP traces and bound AO Lab chapter discovery. Self-hosted bible-api.com servers must use the final URL because the SDK now rejects mirror redirects.
  
  Restore Share after correcting a reference, respect input method composition and language changes, and clean up cloned reference links and popover listeners.

## 0.19.0

### Minor Changes

- 1ceb978: Style passages, reference links and cards with `--bible-sdk-passage-*`, `--bible-sdk-link-*` and `--bible-sdk-card-*`. Existing `--scripture-*` names remain available as fallbacks.
- c9e2716: Play Scripture with `<bible-sdk-audio>` or add `audio` to `<bible-sdk-passage>`. Choose block or inline controls, offer narrator selection, and see when a verse request plays the whole chapter.
  
  Effect UI apps can render the same player with `Audio(h)` from `@faith-tools/bible-sdk/ui/effect`.
  
  Style either player with `--bible-sdk-audio-accent`, other `--bible-sdk-audio-*` custom properties or `::part()` selectors.
  
  Recording notices follow the paragraph, sit beside compact controls or appear separately below the passage’s text credit. Multi-paragraph notices stay visible in full under the recording title. All passage credit links underline on hover and keyboard focus and stay underlined on touchscreens.
  
  Credit recordings by title when a notice is missing. Keep the edition name visible when AO Lab or fetch.bible supplies a blank text credit.
  
  Both players check the provider’s authorization before loading media. Custom players can read `usage.canPlay` on the `getAudio()` result. Use `checkUsage` for inspection and `scripture-audio-blocked` for diagnostics. Custom providers supply the decision with each recording.

### Patch Changes

- 50f1ca1: Show how to find and credit audio recordings in the README and update the third-party notices for the audio guide icons.
- 6b7e21c: Use Effect UI inside the player, passage, Scripture card, sharing controls and both inputs. Existing tags, events and forms work without any new setup. Use `linkReferences()` to keep linking new content without bundling Scripture cards or providers.
- 3871827: Clear stale passage suggestions on reset, ignore delayed hovers on removed references, and preserve the QR code's accessible name after a retry. Keep late clip seeks muted outside the requested range. Browser stalls can still delay the end of playback on chapter streams.

## 0.18.0

### Minor Changes

- 6343304: Discover recordings with `listRecordings` and resolve chapter audio with `getAudio` on the Promise and Effect clients or through a loaded passage’s `audio` property. YouVersion and AO Lab provide stream sources. API.Bible returns expiring server-only acquisition details. Use `scope` to distinguish timed verse clips from whole chapters and sections. Your app controls playback, attribution and reporting.
- eafcbd1: Opt into experimental, typo-tolerant passage search for AO Lab's Berean Standard Bible with `localSearch` from `@faith-tools/bible-sdk/search`. Supply your own bundled or lazily loaded index. Both data clients keep their native search behavior unless you explicitly select local search.
  
  Use the experimental `/offline` browser library to install BSB books from an app-hosted catalog, update changed books together and open a snapshot for local reading and search with either data client.

### Patch Changes

- 84db1f0: Bible SDK’s original code and accompanying documentation now use MIT-0. You can redistribute them without giving us credit. Both browser scripts now include the missing Effect and grab-bcv notices. Third-party licenses, provider terms and Scripture permissions still apply.

## 0.17.2

### Patch Changes

- a89688b: Show Free Use Bible API in passage credits and provider messages. Existing provider IDs, imports and publisher notices stay the same.

## 0.17.1

### Patch Changes

- b237159: AO Lab and API.Bible now preserve publisher footnotes on verses without Scripture text. YouVersion also handles a listed verse that returns a text 404 when its HTML confirms a footnote and no Scripture. API.Bible accepts combined verses when their markers confirm the resolved range, including in cross-chapter passages.
  
  Hosted bible-api.com (`tftp`), AO Lab and fetch.bible (`por_tft`) now label confirmed combined verses and resolve requests inside them to the whole range. For example, `JHN.4.7` returns `passageId` `JHN.4.6-8` and keeps the original `requestedPassageId`.
  
  bible-api.com no longer adds a blank line for empty `blt` markers. When an edition skips other verse numbers, the verse before the gap gets no `data-scripture-passage-id`, and a `bible-api-verse-gap` instruction names the missing numbers.
- e684505: `scriptureInline()` no longer links references inside `<bible-sdk-version-input>` and its compatibility names, matching the other Bible SDK components.

## 0.17.0

### Minor Changes

- 08a2891: Choose a light, dark or automatic Scripture card palette with `data-theme` or `theme`. Use `setTheme()` to update open and future cards without reloading the passage. Style reference links, including underline color, style, thickness and offset, and card colors, borders, corners, shadows and width with `--scripture-*` CSS properties.
- d583806: Open Scripture card headings on route.bible and share a reference by link, QR code or the system share sheet. Use `<bible-sdk-share>` with a passage ID or passage input without fetching Scripture. Embedded passages can opt into sharing and linked references, and both cards and passages can link individual verse numbers. Links and sharing apply to passages within one chapter. Valid single-chapter passages that fail to load offer an alternative link unless `reference-link="none"` is set.
  
  Give passage and translation pickers, card controls and sharing actions larger touch targets. Share labels and QR codes fit narrow screens with enlarged text, and keyboard and reduced-motion users see less movement.

### Patch Changes

- 6d7211a: Show AO Lab Psalm superscriptions as titles. The Berean Standard Bible marks them inside verse 1, and passages used to render and copy them as ordinary verse text after the verse number. Each title now appears once, in italics on its own line, apart from editorial headings and still shown when `headings="hide"`. The verse number starts the first line of the verse, and plain text from the data SDK sets the title apart with a blank line.
- d583806: Use canonical HTML language tags for AO Lab Scripture and citations so screen readers can choose the correct pronunciation.
- 53280c0: Explain how to refresh AO Lab and fetch.bible catalogs, including self-hosted mirrors, without interrupting readers. Distinguish API.Bible’s 30-day contractual refresh, 14-day recommendation and SDK guidance to cache fewer than 500 consecutive verses per translation from the 200-verse response cap. Cache behavior is unchanged.

## 0.16.0

### Minor Changes

- ed8cd5f: AO Lab and bible-api.com now identify verse fragments in passage HTML with `data-scripture-passage-id`. Apps can locate Scripture without parsing visible verse numbers and keep their own annotations.
- ed8cd5f: Check a translation before retrieving Scripture with `client.getUsage({ versionId })` on `/data` and `/data/effect`. All five built-in providers return source-linked guidance on commercial display, storage, caching, AI, attribution, reporting and reader privacy.
- ed8cd5f: Request a same-book passage such as `ISA.52.13-53.12` through any built-in provider in one SDK call. Data and displays preserve provider formatting, one attribution and the earliest applicable cache deadline. The SDK rejects spans over 150 chapters. API.Bible retains its 200-verse limit and one FUMS token per response. Each hosted bible-api.com provider instance now returns `rate_limit` before sending a 16th request in 30 seconds, including discovery and single chapters.
  
  AO Lab checks declared chapter counts. Cross-chapter API.Bible responses need a matching `verseCount`. YouVersion and fetch.bible also load publisher HTML to verify cross-chapter text even when notes are off.
  
  YouVersion recognizes HTML character references and alternate verse labels when matching Scripture and notes. fetch.bible checks each displayed verse against its text slot and rejects whole chapters with inconsistent lengths.
- ed8cd5f: Show a data passage's notice and HTTP(S) links without another request using `renderAttribution`.
- 7d24223: Set `baseUrl` on `createAOLabProvider` or `createFetchBibleProvider` to read from your own collection. Set `stylesheetUrl` on fetch.bible to serve its browser styles locally too. Hosted defaults remain unchanged.
- 63ac010: Localize Scripture cards, passages and both inputs in English, Spanish, Arabic and Japanese. Use `lang`, `data-locale` or application messages without changing the selected Bible version. Keep publisher notices visible and localize the provider credit.
  
  Show the Bible source’s reference in passages and cards. Set `passage-input-id` on a translation picker to keep a passage input’s book names in sync, or assign the edition’s `listBooks` result to `books` directly. When fetch.bible lacks a local title, use its manifest name or the book ID.

### Patch Changes

- c5a9d85: Preserve custom provider link descriptions when the interface language changes. Show the full license notice when a hosted bible-api.com `web` response has an unexpected translation name.
- ed8cd5f: Keep the reference finder from turning Bible references inside `<interleaf-passage>` into links, including notes added after the page loads.
- 0fbaf36: Use a middle dot for short credits and a separate provider line below publisher notices in passages and cards. Underline translation names and provider links on hover or keyboard focus, and keep them underlined on touchscreens. YouVersion data and displays now return the publisher notice without an added brand credit.
- a93cd7d: Start the README with key-free JavaScript and HTML examples and put component options in expandable tables.
  
  Explain how to recover from passage loading errors without exposing provider diagnostics.

## 0.15.0

### Minor Changes

- 08e9896: Search passages with YouVersion or server-side API.Bible through `/data` and `/data/effect`. YouVersion also supports verse images, videos, topics and a grouped preview. Check `capabilities.search` before offering search.

## 0.14.2

### Patch Changes

- bf541d1: The translation picker now removes the previous provider's form value immediately, uses the incoming provider's default when reset during loading, and keeps unavailable translations invalid across reconnects.

## 0.14.1

### Patch Changes

- 98c8662: Importing only `findReferences` from `@faith-tools/bible-sdk` now lets bundlers omit the web components, Bible providers, and Effect runtime.

## 0.14.0

### Minor Changes

- 95bad8f: The AO Lab provider now calls AO Lab's API directly instead of through the `free-use-bible-api` SDK, which is no longer a dependency. Passages, displays, catalogs, books, chapters, attribution, caching, retries, deadlines, and cancellation behave as before, and the daily verse uses AO Lab's own selection, ported with its MIT notice. Malformed AO Lab responses now fail with the message "Bible provider returned invalid data." under the same `invalid_response` code.

  AO Lab, YouVersion, bible-api.com, and fetch.bible share a lightweight Effect-based `fetch` helper that keeps Effect's `HttpClient` out of the standalone script. It honors a provided `FetchHttpClient.Fetch` and `FetchHttpClient.RequestInit`, aborts the request on interruption or deadline even while the body streams, and records an `http.client GET` span per attempt.
- 98be05d: `createApiBibleProvider` accepts a server-only `apiKey` as an alternative to passing your own official SDK `client`. With `apiKey`, Bible SDK calls API.Bible directly through Effect's `HttpClient`: only `https://rest.api.bible/v1`, without following redirects, with the official client's 10 MiB body limit, and without trace headers. The key can be a string or an Effect `Redacted` value and stays out of logs, errors, and traces. Results, errors, retries, cancellation, caching, attribution, and FUMS reporting tokens match the `client` option. Construction now also throws `unsupported` inside web workers, not only where `window` exists. Never put the key in browser code or a client bundle.
- d0b3f32: The fetch.bible provider now requests files directly through the shared Effect-based `fetch` helper instead of the official `@gracious.tech/fetch-client`, which is no longer a dependency. Versions, books, passages, notes, attribution, licenses, and native HTML are unchanged. Interrupting a request now cancels its download. A file the fetch.bible CDN lacks now fails as `unavailable` instead of `invalid_response`.
- 6ce6ed2: The YouVersion provider now calls the REST API directly without `@youversion/platform-core`. Interrupting a request cancels its download. Bible SDK renders footnote buttons directly and remains MIT licensed. The standalone script is about 22 KB smaller gzipped, including the HTML transform's Apache-2.0 license.

  Requests identify Bible SDK with `X-YVP-Sdk: BibleSDK=<version>`. Each attempt reads the browser installation ID from local storage. Clearing or blocking storage takes effect without reloading. Server requests no longer inherit a process-wide ID.

  Server display needs the optional peer `jsdom`; without it, display fails as `unsupported`. Invalid hosts return `unavailable`. Malformed daily verses, mismatched version metadata and empty HTTP 200 responses return `invalid_response`. HTTP 204 still means an empty collection. Timeouts are no longer retried. Version metadata may omit `abbreviation`, `title`, `books`, or `youversion_deep_link`, but these fields are validated when present.

### Patch Changes

- 5ecb73c: API.Bible no longer retries failures the official client treats as final. A redirect, an HTML or empty successful response, or a response body over 10 MiB now fails once with `invalid_response` instead of being retried. Server errors, 429s, and network failures still retry.
- 9e392e4: The bible-api.com provider now uses the shared Effect-based `fetch` helper. Behavior is unchanged: the same routes, validation and error codes, no automatic retries, aborts on cancellation or timeout, the same 24-hour cache deadlines, and Promise and component results. Requests stay plain GETs without trace headers, so browsers send no CORS preflight.

## 0.13.1

### Patch Changes

- 0dfd90e: API.Bible passages and displays now set right-to-left or left-to-right direction from API.Bible's uppercase `RTL`/`LTR` values. API.Bible 403 errors for unknown or unlicensed Bibles now fail with `unavailable`, and exhausted quotas fail with `rate_limit` without immediate retries.
- 3a48d7e: The YouVersion provider now returns an empty list when YouVersion answers an empty collection with 204 No Content, instead of failing with `invalid_response`. It no longer retries rate-limited requests or fetches the browser rejected. YouVersion's 429 has no CORS headers, so browsers see it as a rejected fetch, and immediate retries only add load while the app key is limited. Other network and server errors still retry.

## 0.13.0

### Minor Changes

- 8897a70: Add experimental `Passage` and `PassageInput` bindings at `@faith-tools/bible-sdk/ui/effect`. Register the web components explicitly and use the input's typed `change` detail to update the displayed passage.
- 0ee5d2f: Show publisher footnotes in fetch.bible and API.Bible passages and Scripture cards. Request `includeNotes: true` to get the notes and their positions separately from Scripture text.

### Patch Changes

- 77092ef: Update the YouVersion adapter's upstream client to pick up the patched Zod dependency. Refresh Effect, Bible reference parsing, and HTML sanitization dependencies without changing the public SDK API.
- a185544: Update HTML sanitization for fetch.bible and API.Bible passages and refresh the YouVersion client and Effect runtime.
- 55ce47a: The YouVersion provider now saves an installation ID in readers' browsers. On the first YouVersion request in a browser, YouVersion's client (`@youversion/platform-core` 3.2.0 or later) creates a random ID, saves it in local storage under `x-yvp-installation-id`, and sends it to YouVersion's API in the `X-YVP-Installation-Id` header with every YouVersion request. The ID stays until the reader clears site data. When storage is unavailable or blocked, nothing is saved or sent. Bible SDK has no setting to turn this off, and YouVersion documents no opt-out. Pages that use only AO Lab, fetch.bible, or bible-api.com never load YouVersion's client. Script tag users get this change when they move their pinned URL to this version; a URL pinned to 0.12.1 keeps sending YouVersion's fixed placeholder and saves nothing. npm installs of this version require core 3.4.0, and fresh npm installs of 0.12.1 already resolve to a core version that saves the ID. Sites that use the YouVersion provider can describe this in their privacy policy.

## 0.12.1

### Patch Changes

- a34ac10: Separate bible-api.com source-format guidance from edition attribution. Keep limitations in structured instructions and documentation while preserving received Scripture, edition rights/source links and the specific Hebrew source warning. This does not recover material omitted upstream.

## 0.12.0

### Minor Changes

- af62a5c: Add publisher footnotes for AO Lab and YouVersion. Passages and reference cards now show an asterisk button after each noted word that opens the note in a popover; set `notes="hide"` (or `notes: false`) to turn them off. In data, `getPassage({ includeNotes: true })` returns `notes` with each note's position in `text`, and text without notes is unchanged.

## 0.11.0

### Minor Changes

- b7214a4: Add an optional bible-api.com provider for async and Effect data clients and Scripture components, with self-hosted base URLs, bounded caches, visible imported source/rights links and an explicit Hebrew source-text warning. Preserve received verse strings in a disclosed SDK verse-per-line layout, with visible and structured plain-text/content-loss guidance rather than claiming full publisher fidelity.

## 0.10.2

### Patch Changes

- 1b159db: Honor provider freshness and public cache clearing across data/browser facades and mounted passages. Release detached displays, preserve translation-license and rights-holder links, and clarify provider-specific licensing, AI, key, and reporting responsibilities without claiming legal clearance.

## 0.10.1

### Patch Changes

- ad32200: Update YouVersion Core to 3.0.0 and Effect to 4.1.4. YouVersion Core retains its API compatibility while adopting the canonical verse-of-the-day routes and validating those responses.

## 0.10.0

### Minor Changes

- a7736e6: Correct our rebrand typo: use `bible-sdk-*`, not `bible-sk-*`. The mistaken names and their `BIBLE_*_TAG` constants are deprecated but remain supported alongside `si-*`. New `BIBLE_SDK_*_TAG` constants return the corrected names; existing constants retain their values.

## 0.9.1

### Patch Changes

- 8fa971e: Render AO Lab Free Use Bible API passages the way AO Lab's own reader lays them out. Words no longer run together where the text splits around words of Jesus or footnotes ("him, “Most certainly"), and Chinese and Japanese text gets no added spaces. Poetry lines stay whole across footnotes, verse numbers hang in the poetry indent, headings come before Psalm titles, and paragraph breaks show a consistent gap. A Psalm title now appears only with the verse it introduces. Plain text from the data SDK follows the same lines and spacing.

## 0.9.0

### Minor Changes

- a5c8caf: Support API.Bible passage components through app-owned server endpoints, preserving sanitized native Scripture markup and loading the official Scripture Styles stylesheet. Carry actual-view reporting metadata and refresh deadlines through rendered events, reject expired cached displays, and document provider parity between the data SDK and components.
  
  Allow explicit `red-letter="on"` for API.Bible's marked words of Jesus while preserving its official muted styling when the attribute is omitted and the normal text color with `red-letter="off"`.

## 0.8.0

### Minor Changes

- ee995e8: Add verse of the day to the async and Effect data APIs, with native AO Lab and YouVersion calendars, native-support discovery, and an explicit AO Lab reference-calendar option for other text providers. Preserve passage attribution and licensing instructions, and document dates, provider support, and usage requirements.
  
  Make createAOLabProvider, aoLabProvider, /providers/ao-lab, and ao-lab provider/calendar inputs primary. Keep the HelloAO exports, import path, and inputs as deprecated aliases without changing returned provider IDs, tracing identifiers, or upstream URLs.

### Patch Changes

- fc5e203: Use AO Lab in documentation and Bible provider source credits, including passage data and browser components. Preserve translation notices, URLs, the `helloao` provider ID, existing exports, and import paths.

## 0.7.0

### Minor Changes

- 46c1717: Add an optional server-only API.Bible data provider using each application's own official SDK client. Preserve publisher notices, FUMS reporting tokens, and refresh deadlines, with provider-specific discovery cache expiry and application licensing/display guidance. AO Lab remains the default.

## 0.6.0

### Minor Changes

- 05e14ec: Rename Scripture Inline to Bible SDK, published as `@faith-tools/bible-sdk`. Add `bible-sk-passage`, `bible-sk-passage-input`, and `bible-sk-version-input` as the recommended component names while preserving all `si-*` names. Existing JavaScript exports, tag constants, attributes, events, CSS names, and data/provider subpaths remain compatible. The browser script is now `dist/bible-sdk.js`, with `dist/scripture-inline.js` retained as an identical compatibility copy. Existing pinned old-package embeds are unchanged; migrate by updating the package or script URL. Renaming component markup is optional; update matching selectors if you do.

## 0.5.0

### Minor Changes

- 9d82c1e: Add a DOM-free Bible data SDK with AO Lab by default, optional YouVersion, and fetch.bible. Use async/await through `/data` or native Effect programs through `/data/effect`, sharing one implementation. Async consumers do not need a direct Effect install or import; Effect remains a runtime dependency. Return Scripture text, discovery, attribution, license metadata, and structured display instructions. Keep custom display-only providers compatible and add fetch.bible support for passages, cards, and translation pickers through its provider factory.
  
  Use Effect v4 for data operations, typed Schema errors and validation, injectable BibleSource Layers, trace spans, retry/deadline policy, 256-entry discovery and provider payload caches, and interruptible component loading and scoped resources. Disable upstream response memoization. Preserve Psalm superscriptions and poetry boundaries, recover from malformed payloads, and identify documented fetch.bible trimming. Keep the released Promise-based display-provider interface as a compatibility boundary. Document instruction codes, provider-specific license metadata, and YouVersion commercial and AI-use requirements without claiming automatic legal compliance.
  
  Remove the passage spinner before revealing loaded Scripture. Match translation controls to the passage input's background and focus ring, and inset the language selector's decorative chevron without changing native selection behavior.
  
  Make the SDK and adapter declarations compatible with strict TypeScript NodeNext consumers, without leaking upstream fetch.bible implementation types. Check the built public entry points as part of CI.
  
  Keep footnote-split AO Lab poetry on its original line, and classify malformed YouVersion attribution metadata as a typed invalid-response failure.

## 0.4.0

### Minor Changes

- 7960f28: Use AO Lab's Free Use Bible API and BSB by default, without an API key. Add a shared BibleProvider contract and provider/version settings for cards and passages. Keep YouVersion available through explicit provider selection, with its existing public app key, version settings, and load-event fields. Existing YouVersion integrations must select the youversion provider explicitly.
  
  Add listBibleVersions() and a reusable si-version-input translation picker with language filtering, name/abbreviation search, keyboard selection, form submission, and catalog retry. Keep translation IDs scoped to their provider instead of guessing equivalent editions. Align poetry's first line with its verse number.
  
  Add a concise, linked Bible provider source credit after each built-in provider's translation attribution, in passages and cards. Link the AO Lab translation name to its license when no copyright notice is supplied. Custom providers can optionally supply safe attributionHtml, with plain text still supported.
  
  Keep attribution links understated: underline them only on hover, with a visible keyboard focus outline.

## 0.3.2

### Patch Changes

- a308916: Update grab-bcv to 0.1.8.

## 0.3.1

### Patch Changes

- 4b6b85d: `<si-passage-input>`: Tapping a suggestion on iPhone now picks it and keeps the keyboard open. Before, the tap closed the list and dismissed the keyboard. On touch screens, the field's text is now 16px, so iOS Safari no longer zooms the page when the field gets focus.

## 0.3.0

### Minor Changes

- fadec07: `<si-passage>` and `<si-passage-input>` now render in a shadow root, so page CSS, such as a global `*` reset, can't restyle verse numbers or other Bible text by accident. Typography still comes from the `--scripture-*` properties. To restyle a piece on purpose, use its CSS part, such as `si-passage::part(citation)` or `si-passage-input::part(input)`. Page rules that targeted the components' inner markup no longer apply.

## 0.2.0

### Minor Changes

- 58935c8: The reference finder now watches the page and links Bible references in content added later, such as pages that Turbo or Astro view transitions swap in. Cards keep working after `<body>` is replaced. Set `watch: false` to scan once, and mark content that React or another framework renders with `data-scripture-inline-ignore`.

## 0.1.1

### Patch Changes

- 6adb332: Update the README now that the package is on npm.
