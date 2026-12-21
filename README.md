# Bible SDK

Read Bible passages in JavaScript or add them to a web page with HTML. Both examples use the Berean Standard Bible from [AO Lab](https://bible.helloao.org/docs/). **No API key required.**

[Documentation](https://bible-sdk.com/docs/) · [Compare providers](#choose-a-bible-provider) · [Try search](https://bible-sdk.com/docs/#search)

## Read a passage in JavaScript

Use this in a browser, Node, or Bun. You don't need a DOM or a framework.

```sh
npm install @faith-tools/bible-sdk
```

```js
import { createScriptureClient } from "@faith-tools/bible-sdk/data";

const client = createScriptureClient();
const passage = await client.getPassage({ passageId: "JHN.3.16-18" });
console.log(passage.reference, passage.text);
console.log(passage.attribution.text);
```

`JHN.3.16-18` means John 3:16–18. Use `JHN.3.16` for one verse or `JHN.3` for the whole chapter. To discover what's available, start with `client.listVersions()`, then `listBooks({ versionId })` and `listChapters({ versionId, bookId })`.

When displaying `passage.text`, use `textContent`, preserve line breaks and direction, and show the attribution and links below it. Check `passage.instructions` for edition-specific requirements. For publisher formatting, use the passage component.

## Show a passage in HTML

Paste this into your page. The script also turns references like “John 3:16” in page text into links that open Scripture cards.

```html
<script src="https://cdn.jsdelivr.net/npm/@faith-tools/bible-sdk@0.15.0/dist/bible-sdk.js"></script>
<bible-sdk-passage passage-id="JHN.3.16-18"></bible-sdk-passage>
```

<img src="https://raw.githubusercontent.com/cameronapak/bible-sdk/main/assets/banner.png" alt="A passage picker, a Scripture card opened from John 3:16, and an embedded passage">

Mark sections to skip with `data-scripture-inline-ignore`. To register only the components you need, use the [JavaScript setup](https://bible-sdk.com/docs/#javascript).

## Choose a Bible provider

Start with AO Lab unless you need a particular edition or feature. Each client uses one provider. It never switches sources to fill a gap.

| Provider | Choose it for | Setup | Default ID |
| --- | --- | --- | --- |
| [AO Lab](https://bible.helloao.org/docs/) | Passages and a daily verse | None | `BSB` |
| [fetch.bible](https://fetch.bible/) | Publisher HTML and poetry | Declare intended usage | `eng_bsb` |
| [bible-api.com](https://bible-api.com/) | Plain text or self-hosting | None | `web` |
| [YouVersion](https://platform.youversion.com/) | Passage, media and topic search | Approved public app key | `3034` |
| [API.Bible](https://api.bible/) | Server-side passage search and licensed editions | Private key on your server only | Choose an accessible edition |

Version IDs belong to the provider. **Never put an API.Bible key in a browser.** Use [your own backend](https://bible-sdk.com/docs/#api-bible-components) for its components.

[Switch providers](https://bible-sdk.com/docs/#switch-providers) · [Check usage rights](https://bible-sdk.com/docs/#permissions) · [Protect reader privacy](https://bible-sdk.com/docs/#reader-privacy) · [Storage and offline use](https://bible-sdk.com/docs/#offline)

<details>
<summary>Before launch: translation rights, reporting and source limitations</summary>

Check the provider's terms and the publisher's license for the exact edition **before** retrieving text for commercial use, redistribution, offline storage or AI. Review runtime prompts separately from training. Keep restricted text out of prompts, logs and traces. Neither API access nor this SDK's MIT license grants Scripture rights.

- AO Lab supplies edition-specific licenses. For fetch.bible, choose an applicable license and check `sourceLimitations` for trimmed ranges and numbering differences.
- bible-api.com may omit Psalm titles, poetry and notes. Its `leningrad` text has joined words and slash markers. Preserve source notices and links. The hosted service allows 15 requests per 30 seconds per IP and prohibits whole-Bible downloads. [Source limitations](https://github.com/cameronapak/bible-sdk/blob/main/docs/decisions/0001-bible-api-plain-text.md)
- YouVersion's FAQ excludes commercial use. A paid-app disclosure alone doesn't grant permission. Confirm publisher, AI, reporting and public app key terms. Browser requests use a persistent installation ID when local storage works. [YouVersion requirements](https://bible-sdk.com/docs/#youversion-requirements)
- API.Bible requires attribution, linked publisher notices and [FUMS reporting](https://care.api.bible/article/417-understanding-fums) for actual web views, including cached views. A fetch or `scripture-load` isn't a view. Sanitize publisher HTML. Refresh by `cache.expiresAt` and within 30 days, honoring earlier removals. Check [plan, DRM, territory, messaging and AI restrictions](https://api.bible/terms-and-conditions).

</details>

### Serve your own collection

Pass the directory containing AO Lab’s `available_translations.json` or fetch.bible’s `manifest.json`. Omit `baseUrl` to keep the hosted defaults.

```js
import { createScriptureClient } from "@faith-tools/bible-sdk/data";
import { createAOLabProvider } from "@faith-tools/bible-sdk/providers/ao-lab";
import { createFetchBibleProvider } from "@faith-tools/bible-sdk/providers/fetch-bible";

const ao = createAOLabProvider({ baseUrl: "https://example.org/ao/api" });
const collection = createFetchBibleProvider({
  baseUrl: "https://example.org/fetch/",
  stylesheetUrl: "https://example.org/assets/client.css",
  usage: { commercial: false }, // Set this to your actual use.
});
const scripture = createScriptureClient({ provider: ao }); // Or use collection.
```

Use a trusted HTTP(S) URL without credentials, query or fragment. Serve the [original file layout](https://bible-sdk.com/docs/#offline) directly. For self-hosted collection data, the SDK rejects redirects and never switches hosts for missing files. Keep edition rights, usage filters and attribution intact.

For offline fetch.bible displays, bundle the SDK and serve `@gracious.tech/fetch-client@2.6.0/dist/client.css` locally. Set `stylesheetUrl` to its absolute HTTP(S) URL. Omitting it keeps jsDelivr even with a local `baseUrl`. Browsers follow stylesheet redirects, so serve CSS directly without redirects or external dependencies.

Data clients load no CSS. AO Lab displays need no external stylesheet and use the configured collection for daily verses. With fetch.bible, opting into `calendarSource: "ao-lab"` contacts hosted AO Lab.

## Verse of the day

```js
import { createScriptureClient } from "@faith-tools/bible-sdk/data";

const daily = await createScriptureClient().getVerseOfTheDay();
console.log(daily.date, daily.passage.reference, daily.passage.text);
console.log(daily.passage.attribution.text);
```

The date defaults to the runtime's local date. On a server, pass the reader's `date` as `YYYY-MM-DD`. AO Lab and YouVersion have native calendars; YouVersion supports the current year only. For any provider, `calendarSource: "ao-lab"` uses [AO Lab's daily reference](https://bible-sdk.com/docs/#verse-of-the-day) while keeping your chosen translation.

## Search the selected provider

Use `getPassage` for a known reference. To find words like “hope”, use YouVersion or API.Bible. AO Lab, fetch.bible and bible-api.com return `unsupported` without downloading Scripture to search it.

```js
import { createScriptureClient } from "@faith-tools/bible-sdk/data";
import { createYouVersionProvider } from "@faith-tools/bible-sdk/providers/youversion";

const provider = createYouVersionProvider({ yvpPublicAppKey: "YOUR_PUBLIC_APP_KEY" });
const client = createScriptureClient({ provider });
const page = await client.search({ query: "hope", pageSize: 10 });
console.log(page.items);
```

Search returns references, not Scripture text. For a hit with a `passageId`, call `client.getPassage({ versionId: page.versionId, passageId: hit.passageId })`. Each request counts toward the provider's quota.

<details>
<summary>Search kinds, filters, pagination and Effect</summary>

For a provider chosen at runtime, check `client.capabilities.search`. It's `false` or a map of supported kinds with `scope` and, for paged results, `maxPageSize`. An empty page means no visible matches. A missing kind means unsupported.

| Provider and `kind` | Results and options | Maximum page size |
| --- | --- | --- |
| YouVersion `passages` (default) | References and optional `feedback.didYouMean`. Set `youversion.intent` to `text`, `topical`, `reference` or `unknown`. | 99 |
| YouVersion `images` | Image IDs and passage IDs for a version | 99 |
| YouVersion `videos` | IDs, titles and optional passage IDs. Supply `language` instead of `versionId`. | 99 |
| YouVersion `topics` | Topic text and subtopics. Supply `language` instead of `versionId`. | No paging |
| YouVersion `all` | Grouped `passages`, `images`, `videos` (IDs only) and `topics` instead of `items`. Match `language` to the version. Accepts `youversion.intent`. | No paging |
| API.Bible `passages` | Keyword matches with `total`, or passages for a recognized reference. Example filter: `apiBible: { range: "ROM", sort: "canonical", fuzziness: "0" }`. | 200 for keywords only |

YouVersion accepts up to 100 characters. Media results don't include downloads or playback. Keep `sourceId` when the SDK can't represent a hit as a `passageId`, such as a cross-chapter range.

Paged searches default to 25. Call `client.search({ cursor: page.nextCursor })` with **only** the cursor until `nextCursor` is `null`, even after a short page. Hits can repeat. Cursors contain query data, not authorization. Recheck access on each request and inspect `page.kind` after passing cursors over HTTP.

With the same `provider`, the [native Effect client](https://bible-sdk.com/docs/#native-effect) returns a lazy program:

```ts
import { createScriptureClient as createEffectClient } from "@faith-tools/bible-sdk/data/effect";

const program = createEffectClient({ provider }).search({ query: "hope", kind: "images" });
```

</details>

## Data reference

- [Passage fields and notes](https://bible-sdk.com/docs/#data-reference): request `includeNotes: true` for footnotes when `client.capabilities.notes` is true.
- [Errors and caching](https://bible-sdk.com/docs/#request-policy): handle `ScriptureError.code` without exposing `cause`. `client.clearCache()` clears shared SDK caches for that provider object, not your own storage.
- [Native Effect](https://bible-sdk.com/docs/#native-effect): install `effect@^4` for `/data/effect`. The Promise API needs no separate install.
- [Custom providers and request policies](https://bible-sdk.com/docs/#advanced-effect): implement `BibleDataProvider` for data or `BibleProvider` for components. Sanitize all display HTML before returning it.

## Browser components

[Reference cards](https://bible-sdk.com/docs/#references) · [Passage layouts](https://bible-sdk.com/docs/#passage) · [Passage picker](https://bible-sdk.com/docs/#passage-input) · [Translation picker](https://bible-sdk.com/docs/#version-input)

### Interface language

Use `lang` on a component or its container for English (`en`), Spanish (`es`), Arabic (`ar`) or Japanese (`ja`). Regional tags such as `es-MX` use the base catalog. Changing `lang` updates labels, counts, errors and credits in place. Scripture, publisher notices, book names and accepted reference syntax stay unchanged.

```html
<bible-sdk-version-input lang="es" language="he"></bible-sdk-version-input>
```

This shows Spanish controls with a Hebrew translation filter. The component's own `lang` wins, then the script's `data-locale`, then inherited `lang`, then browser preferences. Cards follow their reference link unless you supply `locale`. Unsupported or unavailable catalogs fall back to English. The standalone script includes all four languages. Bundlers load non-English catalogs on demand.

Short credits read “World English Bible · bible-api.com”. Longer notices keep the provider on a separate line. YouVersion passages show the edition notice without an added brand link. Translation names and provider links underline on hover and keyboard focus, and stay underlined on touchscreens. License and copyright notices stay underlined when linked.

Use your application's own strings with `scriptureInline({ locale, messages })` or assign a `Partial<Messages>` to a registered element's `messages` property. Replace the object when changing translations. Explicit labels and placeholders still win.

```js
scriptureInline({
  locale: "es",
  messages: {
    "card.close": "Cerrar pasaje",
    "attribution.via": "{translation} a través de {provider}",
    "attribution.provider": "Fuente: {provider}",
  },
});
```

Use [the English catalog](src/locales/en.ts) for keys and placeholders. Keep each named slot once, in any order. Count messages use plural categories with a required `other` form and optional `{count}`. Messages render as text. The SDK owns the links. Custom providers can leave `attributionHtml` or `attribution` intact, or supply `credit` with safe `editionHtml`, `providerHtml`, optional plain `warning` and `inline: true` for a short credit. Sanitize all HTML before returning it.

<details>
<summary>Reference cards: script options</summary>

| Script tag / JavaScript | Default | Purpose |
| --- | --- | --- |
| `data-provider` / `provider` | `ao-lab` | `ao-lab` or `youversion`. JavaScript also accepts a `BibleProvider` object. `helloao` is a deprecated input alias. |
| `data-bible-version-id` / `bibleVersionId` | Provider default | `BSB` for AO Lab; `3034` for YouVersion. IDs are provider-specific. |
| `data-yvp-public-app-key` / `yvpPublicAppKey` | None | Your public app key. Required only for YouVersion. |
| `data-yvp-api-host` / `yvpApiHost` | YouVersion's API | Another YouVersion API host, for testing. |
| `data-mode` / `mode` | `card` | `card` opens a Scripture card. `link` links to route.bible. |
| `data-trigger` / `trigger` | `click` | `hover` also opens cards on mouse hover. |
| `data-locale` / `locale` | Inherited | Interface language. The script sets the page default. JavaScript sets it for this instance's cards. |
| `messages` | Built-in catalog | JavaScript only. Override individual card and passage messages. |
| `data-yvp-bible-version-id` / `yvpBibleVersionId` | `3034` | YouVersion-only alias. `bibleVersionId` takes precedence. |
| `data-reference` / `reference` | `heading` | The card's reference layout, as on `<bible-sdk-passage>`. |
| `data-notes` / `notes` | Shown | `hide` (or `false` in JavaScript) removes publisher footnotes from cards, as `notes="hide"` does on `<bible-sdk-passage>`. |
| `root` | Whole page | The element to look for references in. Leave it unset on sites that replace `<body>`. JavaScript only. |
| `watch` | `true` | Also links references in content added later, such as pages that Turbo swaps in. `false` scans once. JavaScript only. |

</details>

<details>
<summary>Passage: attributes, styling and events</summary>

```html
<bible-sdk-passage passage-id="JHN.3.16"></bible-sdk-passage>
```

| Attribute | Default | Purpose |
| --- | --- | --- |
| `provider` | The script's provider, or `ao-lab` | `ao-lab` or `youversion`. `helloao` is a deprecated input alias. |
| `bible-version-id` | The script's version, or provider default | `BSB` for AO Lab; `3034` for YouVersion. |
| `yvp-bible-version-id` | `3034` | YouVersion-only alias. `bible-version-id` takes precedence. |
| `passage-id` | None | A USFM passage such as `ROM.8.28-30`, or a whole chapter such as `ROM.8`. Required. |
| `reference` | `heading` | Where the reference shows: `heading`, `citation`, `quote`, or `none`. |
| `lang` | Inherited | Interface language for controls, credits and errors. Does not select a Bible version. |
| `verse-numbers` | Shown | `hide` removes verse numbers. |
| `headings` | Shown | `hide` removes section headings. |
| `notes` | Shown | `hide` removes publisher footnotes. Each note is an asterisk button that opens the note in a popover. Copied text never includes notes. AO Lab, YouVersion, fetch.bible, and API.Bible supply notes. |
| `red-letter` | Provider styling | `on` colors marked words of Jesus red; `off` uses the text color. Omitted: red for AO Lab, YouVersion, and fetch.bible; official muted styling for API.Bible. Requires source markers. |
| `theme` | `light` | `light`, `dark`, or `auto` to follow the system. |
| `direction` | From the passage | `ltr` or `rtl`. |
| `yvp-public-app-key` | The script tag's public app key | Overrides the page-wide public app key. |
| `yvp-api-host` | YouVersion's API | Another API host, for testing. |

Attributes choose what the passage shows. CSS properties choose how it looks, so one rule can style every passage on a page:

```css
bible-sdk-passage {
  --scripture-font-size: 18px;
  --scripture-max-width: 40rem;
}
```

| CSS property | Default | Purpose |
| --- | --- | --- |
| `--scripture-font-size` | `20px` | The Bible text size. The reference line scales with it. |
| `--scripture-line-height` | `1.625` | Line height of the Bible text. |
| `--scripture-font-family` | Georgia (AO Lab), Untitled Serif (YouVersion) | Font of the Bible text. |
| `--scripture-max-width` | `32rem` | Line length of the text, reference, and copyright. |

The passage renders in a shadow root, so page CSS can't change it by accident. To restyle a piece on purpose, use its part, such as `bible-sdk-passage::part(citation) { font-style: italic; }`.

| Part | What it is |
| --- | --- |
| `text` | The Bible text. |
| `citation` | The reference and version. |
| `version` | The version abbreviation inside the citation. |
| `attribution` | The edition notice and any provider credit. |
| `quote` | The block quote in the `quote` layout. |
| `loader` | The spinner while the text loads. |
| `error` | The message when the text can't load. |

| Event | Detail | When |
| --- | --- | --- |
| `scripture-load` | `provider`, `passageId`, `bibleVersionId`, `bibleVersion`, optional `reference` | The passage has rendered, not necessarily become visible. `reference` is the edition’s display text. `bibleVersion` has `id`, `abbreviation`, and `title`. API.Bible also supplies `reporting` and `cache`. YouVersion includes the original `yvpBibleVersionId` and `yvpBibleVersion`. |
| `scripture-error` | The error | The passage could not load. |

</details>

<details>
<summary>Passage picker: attributes and selection</summary>

```html
<form>
  <label for="passage">Passage</label>
  <bible-sdk-passage-input id="passage" name="passage" placeholder="Romans 8 or John 3:16"></bible-sdk-passage-input>
</form>
```

Use the field to choose a book, chapter, verse, or range. Focus the empty field to browse every book. Type "Roman 8" to find Romans 8. The field stores a USFM ID such as `ROM.8` or `ROM.8.1`.

Passages and cards use the reference returned by the selected Bible source. Custom display providers can return `PassageDisplay.reference` as plain text. Providers that omit it keep the original reference formatting.

Link the translation picker to a passage input by ID. The picker loads the selected edition’s book names on startup, selection changes and form reset. The passage ID stays the same.

```html
<bible-sdk-version-input passage-input-id="reading" value="spa_r09"></bible-sdk-version-input>
<bible-sdk-passage-input id="reading" value="JHN.3.16"></bible-sdk-passage-input>
```

The standalone input uses the English parser by default. If your app manages the edition itself, assign its book list after registration and again when the edition changes:

```js
import { createScriptureClient } from "@faith-tools/bible-sdk/data";

const client = createScriptureClient();
const input = document.querySelector("bible-sdk-passage-input");
input.books = await client.listBooks({ versionId: "spa_r09" });
```

Type `Juan 3:16` or choose it from the suggestions. The form still submits `JHN.3.16`. The list supplies names for books the parser supports. Chapter and verse counts still follow the parser, so check availability with the provider. Changing `lang` does not translate titles or change the reference finder.

| Attribute | Default | Purpose |
| --- | --- | --- |
| `value` | Empty | The starting passage, as a USFM ID such as `JHN.3.16`. |
| `name` | None | The form field name. The form submits the passage ID. |
| `placeholder` | None | Hint text in the empty field. |
| `book-order` | `canonical` | Keep the book list’s order or use `alphabetical` to sort titles. |
| `books` | English parser | JavaScript property only. Assign the selected edition’s `listBooks` result. |
| `lang` | Inherited | Interface language for counts and feedback. The edition supplies book names. |
| `disabled` | Off | Turns the field off. |

| Event | Detail | When |
| --- | --- | --- |
| `change` | `passageId`, `label` | The reader picks a passage or clears the field. `passageId` is empty when cleared. |

The field renders in a shadow root. It reads the page's `--input`, `--ring`, `--radius`, `--popover`, `--accent`, and `--font-sans` tokens when they exist. To restyle it further, use its parts: `input`, `listbox`, `option`, and `count`, such as `bible-sdk-passage-input::part(input) { height: 2.5rem; }`.

To show the picked passage:

```js
const input = document.querySelector("bible-sdk-passage-input");
const passage = document.querySelector("bible-sdk-passage");
input.addEventListener("change", (event) => {
  if (event.detail.passageId) passage.setAttribute("passage-id", event.detail.passageId);
});
```

</details>

<details>
<summary>Translation picker: attributes and selection</summary>

```html
<label for="translation">Translation</label>
<bible-sdk-version-input id="translation" name="translation" value="BSB"></bible-sdk-version-input>
```

Search translations by name or abbreviation and filter by language. The field starts with the selected translation's language, or the browser's language. Typing does not change the selection until you choose a translation.

Use the arrow keys and Enter to choose a translation, or Escape to close the list. Form reset restores the initial selection. If the catalog fails to load, select **Retry**.

| Attribute | Default | Purpose |
| --- | --- | --- |
| `value` | The script's version, or provider default | The selected provider's translation ID, such as `BSB`. |
| `name` | None | The form field name. The form submits the translation ID. |
| `passage-input-id` | None | ID of a passage input in the same document or shadow root. The linked field shows book IDs until the provider supplies titles. If discovery fails, the field emits `scripture-error`. Select the edition again or reset the form to retry. |
| `language` | Selected translation or browser language | A language tag such as `en`, or `all`. Filters choices, not the selected passage. |
| `lang` | Inherited | Interface language, independent of the `language` filter. |
| `placeholder` | Localized `Search translations` | Hint text in the search field. |
| `disabled` | Off | Turns the field off. |
| `provider` | The script's provider, or `ao-lab` | `ao-lab` or `youversion`. `helloao` is a deprecated input alias. |
| `yvp-public-app-key` | The script tag's key | Your public app key. Required only for YouVersion. |
| `yvp-api-host` | YouVersion's API | Another YouVersion API host, for testing. |

| Event | Detail | When |
| --- | --- | --- |
| `change` | `provider`, `bibleVersionId`, `bibleVersion` | The reader picks a different translation. |
| `scripture-versions-load` | `provider`, `versions` | The provider's catalog loads. |
| `scripture-error` | The error | The catalog could not load. |

The `value` property reads or sets the selected ID. `bibleVersion` has `id`, `abbreviation`, `title`, and optional `language` and `languageName`. An ID unavailable from the selected provider clears the field and marks it invalid. IDs are unique within a provider, not across providers. AO Lab's `BSB` and YouVersion's `3034` both name the Berean Standard Bible, but matching names or abbreviations do not guarantee identical editions.

To connect the picker to a passage using the same provider:

```js
document.querySelector("bible-sdk-version-input").addEventListener("change", (event) => {
  document.querySelector("bible-sdk-passage").setAttribute("bible-version-id", event.detail.bibleVersionId);
});
```

The field uses the same page style tokens as the passage input. Its parts are `language`, `input`, `listbox`, `option`, `status`, and `retry`.

</details>

<details>
<summary>Effect UI (experimental)</summary>

In a browser app, install `effect@^4.2.1` alongside `@faith-tools/bible-sdk` and enable `strict` and `exactOptionalPropertyTypes` in TypeScript. Effect UI is in preview. Only the `/ui/effect` entry imports it. Register the elements once before mounting into `<div id="app"></div>`:

```ts
import { Effect, Layer, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";
import { definePassageInput, defineScripturePassage } from "@faith-tools/bible-sdk";
import { Passage, PassageInput } from "@faith-tools/bible-sdk/ui/effect";

definePassageInput();
defineScripturePassage();

const Message = UiSchema.TaggedEnum({ Selected: { passageId: Schema.String } });
const Reader = Html.component({ name: "Reader", model: Schema.String, message: Message }).make({
  init: () => "JHN.3.16",
  update: { Selected: (_, { passageId }) => passageId },
  view: (h, passageId) => h.section(
    PassageInput(h).attr("aria-label", "Bible passage").attr("value", passageId)
      .on("change", ({ passageId }) => Message.Selected({ passageId })),
    passageId ? Passage(h).attr("passage-id", passageId).attr("bible-version-id", "BSB") : null,
  ),
});

BrowserHost.mount(Reader, {}, document.getElementById("app")!).pipe(Layer.launch, Effect.runFork);
```

Type `Romans 8:28` and press Enter. The `change` handler receives the decoded detail `{ passageId: "ROM.8.28", label: "Romans 8:28" }` directly. Clearing the field commits two empty strings. Use `.attr()` for the attributes in the component tables above. The web components still handle autocomplete, loading, errors and attribution.

</details>

## Migrating from Scripture Inline

Replace `@faith-tools/scripture-inline` with `@faith-tools/bible-sdk` in dependencies and imports. Keep existing subpaths. For HTML, update the pinned URL and load only `dist/bible-sdk.js`. The new package still includes `dist/scripture-inline.js` as an identical copy.

Use `bible-sdk-*` tags and `BIBLE_SDK_*_TAG` constants for new work. Existing `si-*` and deprecated `bible-sk-*` tags, exports, events and CSS still work. Update selectors if you rename tags. Use 0.10.2 or later for corrected tags, cache expiry, cleanup and attribution safeguards.

## Development

Run `pnpm install`, then `pnpm dev`. Run `pnpm check` before opening a pull request.

<details>
<summary>Build, architecture, deployment and releases</summary>

| Command | What it does |
| --- | --- |
| `pnpm install` | Installs dependencies. |
| `pnpm dev` | Serves the docs and demo page at `http://localhost:5173`. |
| `pnpm typecheck` | Checks types. |
| `pnpm test` | Runs the tests. |
| `pnpm build` | Builds the browser script, the ES module, and the type declarations into `dist`. |
| `pnpm build:site` | Builds the docs and demo page into `dist-site`. |
| `pnpm check` | Runs the typecheck, tests, and both builds, as CI does. |

### Architecture

One Effect implementation powers the async functions, the native Effect API, and the web components. [OpenAPI contracts](https://github.com/cameronapak/bible-sdk/tree/main/openapi) describe the HTTP operations each adapter uses. We aim to call those APIs directly wherever the provider permits it and we can preserve the official SDK's behavior and obligations.

Providers can supply HTML without offering JSON. Display adapters return the same `PassageDisplay` whether they process publisher HTML or generate markup from structured data or plain text. Components use that display to preserve the provider's formatting, notes and attribution.

[ADR 0002](https://github.com/cameronapak/bible-sdk/blob/main/docs/decisions/0002-effect-native-architecture.md) distinguishes today's transports and rendering paths from our dependency and bundle-size goals. [CONTEXT.md](https://github.com/cameronapak/bible-sdk/blob/main/CONTEXT.md) defines the project's terms.

### Deploying the website to Cloudflare Workers

Connect this repository to your Worker. In **Settings > Build**, use:

| Setting | Value |
| --- | --- |
| Build command | `pnpm build:site` |
| Deploy command | `npx wrangler deploy --assets ./dist-site` |
| Preview command | `npx wrangler preview` |

The repository's `wrangler.jsonc` points both production and preview deployments at `dist-site` and enables Cloudflare Previews.

Under **Build variables and secrets**, set `NODE_VERSION` to `24` to match CI. No Bible API key is required.

The website build is separate from `pnpm build`, which still produces the npm package in `dist`.

### Releasing

Releases use [Changesets](https://github.com/changesets/changesets). Run `pnpm changeset` in a PR to describe the change and pick a version bump. When the PR merges, a "Version Packages" PR opens. Merging that PR publishes the new version to npm.

</details>

## Credits

Bible SDK is an independent community project in preview. It isn't affiliated with YouVersion or Life.Church. The API may change before 1.0.

- From [Cameron Pak](https://cameronpak.com), part of [Faith Tools Software Solutions, LLC](https://faith.tools).
- Default Bible text from [AO Lab's Free Use Bible API](https://bible.helloao.org/docs/), with optional [YouVersion Platform](https://developers.youversion.com/), [fetch.bible](https://fetch.bible/), [bible-api.com](https://bible-api.com/), and server-only [API.Bible](https://api.bible/) support.
- References parsed by [grab-bcv](https://github.com/dpshde/grab-bcv), and links open [route.bible](https://route.bible), both by [Dylan Shade](https://github.com/dpshde).
- Docs styled with [Sensible UI](https://sensibleui.com).

## License

[MIT](LICENSE.md)
