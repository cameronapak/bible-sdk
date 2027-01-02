<h1 align="center"><img src="https://raw.githubusercontent.com/cameronapak/bible-sdk/main/public/favicon.svg" width="36" height="36" align="top" alt=""> Bible SDK</h1>

<p align="center">
  <strong>Share Scripture with confidence while honoring the people behind each translation.</strong>
</p>

<p align="center">
  <a href="https://bible-sdk.com/docs/passage/">
    <picture>
      <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/cameronapak/bible-sdk/main/assets/embedded-passage.png">
      <img src="https://raw.githubusercontent.com/cameronapak/bible-sdk/main/assets/embedded-passage-dark.png" width="560" alt="Psalm 119:105 beneath a sunrise: Your word is a lamp to my feet and a light to my path. Berean Standard Bible · Free Use Bible API.">
    </picture>
  </a>
</p>

## Why Bible SDK exists

**Make responsible Scripture usage the easiest path.** Give credit even when it’s optional. Check permission separately for each translation, recording and intended use. Missing terms mean permission is unknown.

Finding a Bible translation online doesn’t tell you whether you can share a whole chapter or save it for offline reading. Bible SDK helps you [check the terms](#check-usage-rights) and give credit to the people who translated and published it.

Use one JavaScript API to list translations and fetch passages with attribution and display instructions. The optional web components show the credit below each passage automatically.

If another provider offers Scripture in your readers’ first language, you can [switch providers](https://bible-sdk.com/docs/switch-providers/) without rebuilding your reader.

[Read the story behind Bible SDK →](https://bible-sdk.com/why/)

## What are you building?

- [Build a reader](#let-readers-explore) with passage lookup and a translation picker.
- [Play an audio Bible](#play-an-audio-bible) starting with John 3, no API key required.
- [Work with Bible data](#build-with-bible-data) in your app or on your server.
- [Choose a translation and provider](https://bible-sdk.com/permissions/#donations) for an app that accepts donations, takes tips or charges for access.
- [Read from the terminal](#read-from-the-terminal) or check an edition’s terms without downloading Scripture.
- [Embed a passage](#add-scripture-to-your-website) or [tag Bible references](#tag-bible-references) with [custom Scripture cards](https://bible-sdk.com/customize/).

## Read from the terminal

Want to ask for Scripture in your own words? [Copy the setup instructions](https://bible-sdk.com/docs/cli/#cli-agent-setup) into an agent that can run terminal commands. You can save the reading rules separately for future chats.

The [Bible SDK CLI](https://bible-sdk.com/docs/cli/) uses AO Lab’s Free Use Bible API. You need Node.js 24+ and no API key. Try `npx @faith-tools/bible-sdk-cli usage BSB` without a global install, or install the CLI for regular use:

```sh
npm install --global @faith-tools/bible-sdk-cli
bible-sdk usage BSB
bible-sdk passage "John 3:16"
```

Review the terms before reading. Keep the credit and links with the passage. For [AI agents](https://bible-sdk.com/docs/cli/#cli-agents), check `bible-sdk usage BSB --use ai.prompt --json` first and require `--require ai.prompt` on the passage request. An ordinary reading doesn’t establish AI permission.

## Let readers explore

Combine a translation picker, a passage input and a passage. Each picker reports an ID in its `change` event, and the passage shows that ID’s text with its credit. [Check permission for a full Bible reader](https://bible-sdk.com/permissions/#publishers) before offering a translation.

```html
<label for="edition">Translation</label>
<bible-sdk-version-input id="edition" passage-input-id="reading" value="BSB"></bible-sdk-version-input>
<label for="reading">Passage</label>
<bible-sdk-passage-input id="reading" value="JHN.3.16"></bible-sdk-passage-input>
<bible-sdk-passage passage-id="JHN.3.16" bible-version-id="BSB"></bible-sdk-passage>

<script src="https://cdn.jsdelivr.net/npm/@faith-tools/bible-sdk@0.22.0/dist/bible-sdk.js"></script>
<script>
  const passage = document.querySelector("bible-sdk-passage");
  document.getElementById("edition").addEventListener("change", (event) => {
    passage.setAttribute("bible-version-id", event.detail.bibleVersionId);
  });
  document.getElementById("reading").addEventListener("change", (event) => {
    if (event.detail.passageId) passage.setAttribute("passage-id", event.detail.passageId);
  });
</script>
```

Replacing `John 3:16` with `Romans 8:28` and pressing Enter reports `passageId: "ROM.8.28"`. Choosing the World English Bible reports `bibleVersionId: "ENGWEBP"`.

In the [Bible reader demo](https://bible-sdk.com/docs/reader/), choose **Open reader with the Free Use Bible API**. In **Passage**, replace `John 3:16` with `Romans 8:28` and press Enter. Pick another translation to read the same verse, or choose **Reset** to return to John 3:16 in the BSB.

The [passage input](https://bible-sdk.com/docs/passage-input/) turns a reference into a passage ID. The [translation picker](https://bible-sdk.com/docs/version-input/) supplies the edition’s book names. [Copy the complete reader](https://bible-sdk.com/docs/reader/) to connect both fields to an embedded passage.

## Tag Bible references

Your sermon notes say “Read John 3:16 and Rom 8:28-30 together.” With one script, **both references become links**. Readers can open either passage, close it and pick up where they left off.

For links to route.bible without cards, import `linkReferences` from `@faith-tools/bible-sdk` and call `const finder = linkReferences({ root: document.body })`. It watches new content until you call `finder.stop()`. Bundlers can omit the card renderer and providers. `scriptureInline({ mode: "link" })` still works but includes card support because the same function can open cards synchronously.

<p align="center">
  <a href="https://bible-sdk.com/docs/references/">
    <picture>
      <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/cameronapak/bible-sdk/main/assets/reference-card-light.png">
      <img src="https://raw.githubusercontent.com/cameronapak/bible-sdk/main/assets/reference-card.png" width="560" alt="Try the Bible tagger: selecting John 3:16 in a sentence opens a Scripture card with the verse and translation credit.">
    </picture>
  </a>
</p>

### Try it in a minute

1. Open the [Bible tagger demo](https://bible-sdk.com/docs/references/) and select **John 3:16**. A Scripture card opens beside the reference.
2. Close the card and select **Rom 8:28-30** to read all three verses.
3. Using a mouse? Close the card, choose **Card on hover** and point to another reference.

### Match your website

Choose a starting style, then adjust the colors, typography, underline and translation in the [card customizer](https://bible-sdk.com/customize/). Select **Get embed code** for the script and CSS.

| [Paper](https://bible-sdk.com/customize/#preset=Paper) | [Night](https://bible-sdk.com/customize/#preset=Night) | [shadcn](https://bible-sdk.com/customize/#preset=Shadcn) |
| :---: | :---: | :---: |
| [![Paper: cream card with a serif typeface](https://raw.githubusercontent.com/cameronapak/bible-sdk/main/assets/card-paper.png)](https://bible-sdk.com/customize/#preset=Paper) | [![Night: navy card with light text](https://raw.githubusercontent.com/cameronapak/bible-sdk/main/assets/card-night.png)](https://bible-sdk.com/customize/#preset=Night) | [![shadcn: white card with a system typeface](https://raw.githubusercontent.com/cameronapak/bible-sdk/main/assets/card-shadcn.png)](https://bible-sdk.com/customize/#preset=Shadcn) |

### Use the default style

Try it on your site by pasting this just before `</body>`. **No API key required.** The examples use the Berean Standard Bible (BSB) from [Free Use Bible API](https://bible.helloao.org/docs/).

```html
<p>Read John 3:16 and Rom 8:28-30 together.</p>
<script src="https://cdn.jsdelivr.net/npm/@faith-tools/bible-sdk@0.22.0/dist/bible-sdk.js"></script>
```

Already have references on the page? Copy just the script, once. It also finds references in content you add later. Add `data-trigger="hover"` to the script for mouse hover, or `data-scripture-inline-ignore` to a section you want to skip.

[![Star Bible SDK on GitHub](https://bible-sdk.com/github-stars.svg)](https://github.com/cameronapak/bible-sdk)

## Add Scripture to your website

For a devotional, you might want everyone to see the verse right away. Put `<bible-sdk-passage>` where the text should appear. Skip the script if you already added it for the tagger.

```html
<bible-sdk-passage
  passage-id="PSA.119.105"
  reference="citation"
  verse-numbers="hide"
></bible-sdk-passage>
<script src="https://cdn.jsdelivr.net/npm/@faith-tools/bible-sdk@0.22.0/dist/bible-sdk.js"></script>
```

The component shows Psalm 119:105 with the citation and credit below it. The sunrise at the top of this README is artwork we added on [bible-sdk.com](https://bible-sdk.com/).

The script also tags references in page text. To **embed just the passage**, use the [JavaScript setup](https://bible-sdk.com/docs/javascript/).

## Build with Bible data

Building your own reader? Fetch Scripture, references and translation credits in Node, Bun or a browser app. The data API needs no DOM or framework.

```sh
npm install @faith-tools/bible-sdk
```

Save this as `passage.mjs` and run `node passage.mjs` to print John 3:16–18 and its credit:

```js
import { createScriptureClient } from "@faith-tools/bible-sdk/data";

const client = createScriptureClient();
const passage = await client.getPassage({ passageId: "JHN.3.16-18" });
console.log(passage.reference); // "John 3:16-18"
console.log(passage.text);      // "For God so loved the world that He gave …"
console.log(passage.attribution.text);
// "Berean Standard Bible. https://berean.bible/ · Translation website · Source: Free Use Bible API"
for (const url of new Set(passage.attribution.urls)) console.log(url);
```

`getPassage` returns plain text, the credit you must show with it in `attribution`, and the edition’s `instructions`.

Already using Effect? [Load two related passages together](https://bible-sdk.com/docs/native-effect/). The `/data/effect` client gives you the same operations as lazy Effects. The `/data` client runs them for you, so you can use async/await without installing or importing Effect yourself.

HTML and JavaScript share the same passage IDs. Try `JHN.3.16` for one verse, `JHN.3` for the whole chapter or `PSA.119.105` for the verse above. YouVersion and API.Bible also accept a book introduction such as `GEN.INTRO`; call `getPassage` with that ID or pass it directly to a passage component.

**Keep the credit with the text.** For a custom layout, use `textContent`, preserve line breaks and text direction, and put the [attribution and links](https://bible-sdk.com/docs/#attribution) below the passage. Read `passage.instructions` for edition-specific requirements. Scripture cards and embedded passages already display the credit.

<details>
<summary>Ranges across chapters and provider request limits</summary>

All five built-in providers accept `ISA.52.13-53.12` for Isaiah 52:13 through 53:12. Use `getPassage` or the passage component with the usual provider setup. Check `client.capabilities.crossChapter` for custom providers. One SDK call returns one attribution and the earliest applicable cache deadline.

Free Use Bible API and bible-api.com load each uncached chapter (`source.urls` lists them in order; `source.url` points to the first). YouVersion looks up the edition’s verse numbers and requests each chapter separately. For cross-chapter data, YouVersion and fetch.bible check the text against publisher HTML even when notes are off. API.Bible uses one native passage with one FUMS token and a 200-verse limit. It must return a matching `verseCount` for cross-chapter requests.

Missing chapters, missing endpoints, conflicting credits or detected truncation fail the whole request. The SDK rejects spans over 150 chapters with `unsupported` before loading data. The passage input still accepts only single-chapter references.

The hosted bible-api.com quota counts requests, not chapters. Each provider instance returns `rate_limit` before sending a 16th request in 30 seconds, including discovery and single chapters. Cache hits cost nothing. Other clients on the same IP may exhaust the quota sooner. This guard does not apply to self-hosted servers. Set `baseUrl` to the final server URL because the SDK rejects redirects on mirrors.

</details>

## Choose a Bible provider

Start with the Free Use Bible API unless you need a particular edition or [feature](https://bible-sdk.com/docs/capabilities/). Each client uses one provider and never switches sources to fill a gap.

| Provider | Choose it for | Setup | Default ID |
| --- | --- | --- | --- |
| [Free Use Bible API](https://bible.helloao.org/docs/) | Passages and a daily verse | None | `BSB` |
| [fetch.bible](https://fetch.bible/) | Publisher HTML and poetry | Set local license filters | `eng_bsb` |
| [bible-api.com](https://bible-api.com/) | Plain text or self-hosting | None | `web` |
| [YouVersion](https://platform.youversion.com/) | Passage, media and topic search | Approved public app key | `3034` |
| [API.Bible](https://api.bible/) | Server-side passage search and licensed editions | Private key on your server only | Choose an accessible edition |

Version IDs belong to the provider. When you [switch providers](https://bible-sdk.com/docs/switch-providers/), choose a version from the new catalog. **Never put an API.Bible key in a browser.** Use [your own backend](https://bible-sdk.com/docs/providers/#api-bible-components) for its components.

### Check usage rights

Bible SDK’s [MIT-0 license](#credits-and-license) covers its original code and documentation. It grants no rights to Scripture text. Before fetching Scripture, check the [provider’s terms and translation license](https://bible-sdk.com/docs/permissions/) for your intended use, including commercial use, redistribution, offline storage and AI.

<details>
<summary>Check a translation in JavaScript with getUsage</summary>

Both `/data` and `/data/effect` return the same `VersionUsage` guidance from catalog or edition metadata. To check the Free Use Bible API’s BSB:

```js
import { createScriptureClient, usageDecisions } from "@faith-tools/bible-sdk/data";

const client = createScriptureClient();
const usage = await client.getUsage({ versionId: "BSB" });
console.log(usageDecisions(usage).commercial);
```

`getUsage` reads metadata without retrieving Scripture. Keep the report for attribution, reporting, privacy, sources and review dates. Both data entries export `usageKeys` and `usageDecisions(usage)` to look up a use such as `commercial`, `offline`, `cache`, `ai.prompt`, `ai.training` or `redistribution` with its reason and supporting sources. The helper treats missing redistribution rights as unknown.

The optional `redistribution` decision covers sharing unchanged text with credit and notices. Missing means unknown. For a credited reading, `createAOLabProvider({ verifyPassage: true })` checks the catalog even on chapter cache hits, rejects redirects and verifies each chapter’s identity, terms and credit. Clear the client cache to refresh the catalog. Check other intended uses separately. Both data entry points export `findReferences` and `validatePassageId` for local reference parsing and USFM validation without a browser or network request.

For the hosted Free Use Bible API, Bible SDK checks [AO Lab’s terms](https://bible.helloao.org/docs/terms.html) and the [edition’s license fields](https://bible.helloao.org/docs/reference/translations/#licenses). One edition page can supply both credit and terms. Without a separate notice, the SDK credits the edition and provider and links the terms. Keep all supplied notices and links. Review the notes and territorial conditions before use. The SDK doesn’t interpret prose. Mirrors don’t inherit hosted permissions.

If the edition excludes commercial use, pass `noncommercial: true` to a verified `getPassage` only when your use qualifies under its terms. Keep the wording and credit intact. Never share adaptations under NoDerivatives. Follow ShareAlike when sharing adaptations and rename any altered translation. The [Bible SDK CLI](https://github.com/cameronapak/bible-sdk/tree/main/packages/cli) asks only when this declaration would permit the reading.

Read each decision’s `reason` alongside its `status`. Respect the scope of `allowed`, meet every `conditional` requirement and stop for `prohibited`. Both `unknown` and `conflicting` require review. Verify your account, edition and intended use against current terms. `reviewedAt` dates the SDK guidance. Neither technical capabilities nor `passage.cache.expiresAt` grant permission. Custom providers without `getUsage` return `unsupported`.

</details>

<details>
<summary>Before launch: reporting, privacy and source limitations</summary>

Direct browser requests reveal the reader’s IP address and request to the provider. Review [reader privacy](https://bible-sdk.com/docs/reader-privacy/) and [storage limits](https://bible-sdk.com/docs/offline/). For AI, review prompts separately from training. Keep restricted text out of prompts, logs and traces.

- Free Use Bible API supplies edition-specific licenses. For commercial use with fetch.bible, set `usage.commercial` to `true`. This filters licenses locally and grants no permission. Check the edition license and `sourceLimitations` for trimmed ranges and numbering differences.
- Free Use Bible API and fetch.bible cache catalogs, licenses and text until eviction or clearing. Schedule routine refreshes on servers and workers or between reading sessions in browsers. Act immediately on catalog or license changes. [Refresh long-lived caches](https://bible-sdk.com/docs/offline/#refresh-catalogs)
  - With ES modules, use the same SDK instance and provider object as your components (`aoLabProvider` by default). Run `await client.clearCache()`, then recheck `getUsage` for each edition. Once you confirm access, remove and reinsert passages and translation pickers.
  - The standalone script has a separate cache. An imported client can’t clear it. If access changes, hide affected content immediately and prevent it from reopening. Confirm permission independently, then reload the page before showing it again. The browser’s HTTP cache can still serve older data.
- bible-api.com may omit Psalm titles, poetry and notes. Its `leningrad` text has joined words and slash markers. `tftp` combined verses show their range, such as `6-8`, and a request inside one resolves to the whole range in `passageId`. When an edition skips other verse numbers, the verse before the gap gets no `data-scripture-passage-id` and a `bible-api-verse-gap` instruction names the missing numbers. Preserve source notices and links. The hosted service allows 15 requests per 30 seconds per IP and prohibits whole-Bible downloads. [Source limitations](https://github.com/cameronapak/bible-sdk/blob/main/docs/decisions/0001-bible-api-plain-text.md)

<!-- provider-guidance -->
- YouVersion Platform is free to use. Its public FAQ prohibits commercial use, including subscriptions, purchases, ads, sponsorships and indirect revenue. It lists no tip exception. Confirm your app’s eligibility and translation license with YouVersion. If YouVersion authorizes a paid app, you must clearly tell users that the YouVersion Bible App is free. That disclosure alone doesn’t grant permission. [Platform terms](https://platform.youversion.com/terms) · [FAQ](https://www.youversion.com/platform). Browser requests use a persistent installation ID when local storage works. Check [publisher, AI, reporting and public app key requirements](https://bible-sdk.com/docs/providers/#youversion-requirements).
- API.Bible: Starter is noncommercial even for public-domain editions. The exception for small, unobtrusive donation links can be withdrawn and does not cover in-app purchases or for-profit companies. With Pro Commercial, select and license eligible translations for commercial use. Noncommercial licenses don’t transfer automatically. Verify your app’s plan, territory and translation license. [Terms](https://api.bible/terms-and-conditions) · [Commercial licensing](https://care.api.bible/article/384-understanding-commercial-use).
- API.Bible: The Terms require refreshing metadata and content within 30 days. API.Bible recommends 14 days or less. Bible SDK uses 14 days for metadata. Refresh downstream copies by the original cache.expiresAt and honor earlier removal or revocation deadlines. API.Bible’s official SDK advises hosts to cache fewer than 500 consecutive verses per translation across responses. Each passage response is capped at 200 verses. [Terms](https://api.bible/terms-and-conditions) · [Caching](https://care.api.bible/article/401-caching-content) · [SDK cache guidance](https://github.com/americanbible/api-bible-sdks/blob/ts-v2.0.2/skills/api-bible/references/errors-and-quotas.md#caching).
- API.Bible: Your app must report every actual web or embedded web view to FUMS, including cache hits. Fetching is not a view. Fully native mobile apps without web views are exempt. [FUMS reporting](https://care.api.bible/article/417-understanding-fums). A fetch or `scripture-load` isn't a view. Sanitize publisher HTML and keep attribution and linked notices. Check [DRM, territory, messaging and AI restrictions](https://api.bible/terms-and-conditions).
<!-- /provider-guidance -->

</details>

<details>
<summary>Serve your own Free Use Bible API or fetch.bible collection</summary>

Pass the directory containing the Free Use Bible API’s `available_translations.json` or fetch.bible’s `manifest.json`. Omit `baseUrl` to keep the hosted defaults.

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

Use a trusted HTTP(S) URL without credentials, query or fragment. Serve the [original file layout](https://bible-sdk.com/docs/offline/) directly. For self-hosted collection data, the SDK rejects redirects and never switches hosts for missing files. Keep edition rights, usage filters and attribution intact.

For offline fetch.bible displays, bundle the SDK and serve `@gracious.tech/fetch-client@2.6.0/dist/client.css` locally. Set `stylesheetUrl` to its absolute HTTP(S) URL. Omitting it keeps jsDelivr even with a local `baseUrl`. Browsers follow stylesheet redirects, so serve CSS directly without redirects or external dependencies.

Data clients load no CSS. Free Use Bible API displays need no external stylesheet and use the configured collection for daily verses. With fetch.bible, opting into `calendarSource: "ao-lab"` contacts hosted Free Use Bible API.

</details>

## Documentation

- [Get your first passage](https://bible-sdk.com/docs/): list versions, books and chapters, then request a passage by ID.
- [Audio Bibles](https://bible-sdk.com/docs/audio/): play John 3 and check which providers offer recordings.
- [Show the verse of the day](https://bible-sdk.com/docs/verse-of-the-day/): choose a calendar and use the reader’s local date.
- [Search Scripture](https://bible-sdk.com/docs/search/): find references by keyword with YouVersion or API.Bible.
- [Try offline Bible search](https://bible-sdk.com/offline/): install one book or the full BSB, disconnect and search. [Whitepaper and testing guide](https://bible-sdk.com/docs/offline-search/)
- [Set up a provider](https://bible-sdk.com/docs/providers/): check credentials, publisher requirements and display options.

### Data reference

[Passages and notes](https://bible-sdk.com/docs/data-reference/) · [Errors and caching](https://bible-sdk.com/docs/data-reference/#request-policy) · [Use Effect](https://bible-sdk.com/docs/native-effect/) · [Custom providers](https://bible-sdk.com/docs/data-reference/#advanced-effect)

<details>
<summary>Provider capabilities: notes, introductions, calendars, search, ranges and audio</summary>

Read `client.capabilities` without a network request on either `/data` or `/data/effect`. This example checks the default Free Use Bible API client.

```js
import { createScriptureClient } from "@faith-tools/bible-sdk/data";

const client = createScriptureClient();
const { notes, introductions, verseOfTheDay, search } = client.capabilities;
console.log(notes); // true
console.log(introductions); // false
console.log(verseOfTheDay); // true
console.log(client.capabilities.crossChapter); // true
console.log(Boolean(search && search.passages)); // false
```

| Provider | Audio | Notes | Introductions | Native calendar | Search | Cross-chapter ranges | Display source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Free Use Bible API | MP3 | Yes | No | Yes | None | SDK-assembled | Structured data |
| fetch.bible | No | Yes | No | No | None | SDK-assembled | Native HTML |
| bible-api.com | No | No | No | No | None | SDK-assembled | Plain text |
| YouVersion | MP3 or HLS | Yes | Yes | Current year | All kinds | SDK-assembled | Native HTML |
| API.Bible | Server only | Yes | Yes | No | Passages if configured | Native (200 verses max) | Native HTML on your server |

- `notes` means the adapter can extract publisher footnotes. With `includeNotes: true`, `notes: []` can mean either no footnotes in this passage or no adapter support.
- `introductions` means `getPassage` accepts a book introduction such as `GEN.INTRO`. `listChapters` returns an introduction as `{ passageId, kind: "intro" }` when the provider reports one. The other providers reject introductions with `unsupported`.
- `verseOfTheDay` checks the provider’s own calendar. Opt into `calendarSource: "ao-lab"` to use the Free Use Bible API reference while keeping your chosen text provider and version.
- `search` is `false` or a [map of supported kinds](#search-the-selected-provider) with scope and paging limits. API.Bible supports passage search directly or through an injected client that implements search.
- `crossChapter` is true when one `getPassage` call can read a range within one book, such as `ISA.52.13-53.12`. The SDK either combines chapters or requests one native passage.
- `audio` supports recording discovery on AO Lab, YouVersion and API.Bible (direct or with an audio-capable client). It does not guarantee a recording for this chapter.

Display source describes how the SDK renders a passage. API.Bible display requires `copyrightUrl`. YouVersion needs a public app key. Browsers use `DOMParser`; servers load `parse5` for formatted YouVersion passages without installing `jsdom`.

All five adapters read verses, whole chapters and ranges within or across chapters of one book. YouVersion and API.Bible also read book introductions through `BOOK.INTRO`; YouVersion exposes an introduction from its book metadata and API.Bible maps its `intro` chapter. `listVersions()`, `listBooks({ versionId })` and `listChapters({ versionId, bookId })` can make requests. For example, fetch.bible loads the book’s text to list chapters. A listed chapter doesn’t guarantee a particular verse is available.

</details>

### Render a YouVersion passage without JavaScript

Run this in a request handler with a browser-approved public app key. Confirm [YouVersion usage and reporting requirements](https://bible-sdk.com/docs/providers/#youversion-requirements) for your app first. The hosted font URL exposes the public app key. Never use a private credential or persist the response.

```js
import { renderYouVersionPassage } from "@faith-tools/bible-sdk/server";

export async function readPassage(yvpPublicAppKey) {
  const { html, error } = await renderYouVersionPassage({ passageId: "JHN.3.16", versionId: "3034", yvpPublicAppKey });
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><title>John 3:16</title><body>${html}</body></html>`, {
    status: error ? 502 : 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" },
  });
}
```

Keep the whole fragment, including the stylesheet links, native notes and edition credit. Allow YouVersion’s CSS and hosted font, and keep publisher markup outside client template compilation. If formatting fails, the SDK labels independently verified text. If verification fails, it returns a reader message and, for valid single-chapter references, a translation-neutral route.bible link. The server interface uses English.

Optionally run `import { defineShare } from "@faith-tools/bible-sdk"; defineShare();` in your browser entry. It adds sharing for single-chapter passages without fetching Scripture again. Do not wrap the fragment in `<bible-sdk-passage>`.

### Play an audio Bible

To listen to John 3, use the [built-in player](https://bible-sdk.com/docs/audio-player/). The Node.js example below discovers a Berean Standard Bible (`BSB`) recording through the Free Use Bible API without a key. It doesn’t load or play media.

Install Bible SDK **0.19.0 or later** for playback checks:

```sh
npm install @faith-tools/bible-sdk
```

Save this example as `audio.mjs`. It calls `listRecordings` to find narrators, then passes the first `recordingId` to `getAudio`.

This example uses [public-domain BSB audio](https://berean.bible/terms.htm) from AO Lab. Before switching recordings, check streaming permission and update the source credit.

```js
import { createScriptureClient } from "@faith-tools/bible-sdk/data";

const client = createScriptureClient();
const ref = { versionId: "BSB", passageId: "JHN.3" };

const [first] = await client.listRecordings(ref);
if (first) {
  const audio = await client.getAudio({
    ...ref, recordingId: first.recordingId,
  });
  const { title, copyright, scope, usage } = audio;
  console.log(JSON.stringify({
    title, copyright: copyright ?? null, scope,
    canPlay: usage.canPlay, copyrightUrl: usage.copyrightUrl,
  }, null, 2));
} else {
  console.log("No recording available.");
}
```

Run `node audio.mjs`. Look for `JHN.3` in `scope.passageId`. For a [custom player](https://bible-sdk.com/docs/audio/#audio-player), load a stream only if `audio.usage.canPlay` is true on the **same result** as `audio.delivery`. Stop and unload it at `usage.expiresAt` (Unix milliseconds) or when `usage.withdrawal` aborts. A previous check doesn’t authorize a new request.

**Credit the recording and the translation.** Show the full `audio.copyright` beside the player and link `usage.copyrightUrl` when supplied. If the notice is missing (`null` here), identify the recording by title and name its source. Keep the translation attribution and links with the passage. Missing credit doesn’t grant permission.

[Compare setup, recording discovery and playback by provider](https://bible-sdk.com/docs/audio/#audio-providers). Check `client.capabilities.audio` before offering audio. YouVersion needs a public app key and permission for browser use. API.Bible needs licensed delivery and a private key on your server. The fetch.bible and bible-api.com adapters don’t support audio. Check recording rights separately, including streaming and offline use.

**A verse request can return a whole chapter.** Recordings and verse timings vary. Check `scope.kind` before you label the player. [Compare John 3:16 in two translations](https://bible-sdk.com/docs/audio/#audio-passage) or see the [audio API reference](https://bible-sdk.com/docs/data-reference/#audio-data).

<details>
<summary>Passage components, verse clips and server delivery</summary>

Both `/data` and `/data/effect` support chapters, verses and ranges within one chapter. After `scripture-load`, `passage.audio?.listRecordings()` and `passage.audio?.getAudio(recordingId)` use the displayed provider, version and passage. Read `audio` again after each load. It’s undefined for cross-chapter passages, providers without audio, or a display that returns a different edition than requested. Rendering text doesn't request or play audio.

For a Promise-only `BibleProvider`, supply `audio: { listRecordings, getAudio }` using the same options as the data client. The bridge receives a whole chapter ID and explicit version. Return matching recordings and a `BibleAudio` with your authorized HTTPS stream. Set `scope` to the requested chapter or the actual section it covers. If you also return `section`, it must match the section in `scope`. The SDK calculates clips locally. For API.Bible, enforce access on the server and keep acquisition details private. Follow the [custom provider requirements](https://bible-sdk.com/docs/audio-player/#audio-custom-provider) for `playback.status`, the publisher notice, HTTPS copyright link and FUMS reporting.

An empty list means no matching recording. A listed recording may lack this chapter. Handle `unavailable` and keep the text visible. A recording’s `hasTimings` is a hint. On resolved audio it means validated cues exist, even if they don’t cover the requested verse. Invalid timings fall back to chapter or section playback. For `scope.kind === "clip"`, seek to `scope.startMs` and stop at the exclusive `scope.endMs` (`null` means end of media). Divide by 1,000 for HTML audio. Use `timings` for highlighting. Otherwise offer the actual `chapter` or `section`, never label it as a verse.

- `stream`: select a supported `delivery.sources` entry. [YouVersion](https://developers.youversion.com/api/audio-bibles) requires a public app key for discovery and resolution. Use its MP3 or HLS URL unchanged without API headers. [AO Lab](https://bible.helloao.org/docs/reference/translations/standard.html) links readers by chapter and may supply verse starts.
- `server`: [API.Bible](https://docs.api.bible/guides/audio-bibles/) requires licensed server delivery. Never forward or directly stream `delivery.resourceUrl()`. Check `delivery.expiresAt` (Unix milliseconds) before acquisition. Confirm delivery and FUMS requirements with the provider and use `audio.reporting` for required reporting. Only the direct adapter requests timecodes. It falls back to chapter or section playback for `null` or malformed timecodes. The injected SDK 2.0.2 accepts omitted timecodes but rejects `null` or malformed entries before fallback, so `getAudio` can fail with `invalid_response`.

Show recording credit alongside translation attribution. Check recording rights separately before use. Text permissions do not grant recording, storage or offline rights. The data client never fetches media or submits FUMS reports.

</details>

<details>
<summary>Verse of the day: dates and calendar sources</summary>

```js
import { createScriptureClient } from "@faith-tools/bible-sdk/data";

const daily = await createScriptureClient().getVerseOfTheDay();
console.log(daily.date, daily.passage.reference); // "2026-12-25" "Isaiah 9:6"
console.log(daily.passage.text);                  // "For unto us a child is born, …"
console.log(daily.passage.attribution.text);
for (const url of daily.passage.attribution.urls) console.log(url);
```

The comments show what it returned for December 25, 2026. `daily.passage` holds the same fields as `getPassage`, including `attribution`.

The date defaults to the runtime's local date. On a server, pass the reader's `date` as `YYYY-MM-DD`. Free Use Bible API and YouVersion have native calendars; YouVersion supports the current year only. For any provider, `calendarSource: "ao-lab"` uses [Free Use Bible API's daily reference](https://bible-sdk.com/docs/verse-of-the-day/) while keeping your chosen translation.

</details>

### Search the selected provider

Use `getPassage` for a known reference. YouVersion and API.Bible offer native search. By default Free Use Bible API, fetch.bible and bible-api.com return `unsupported` without downloading Scripture to search it.

<details>
<summary>Experimental: search AO Lab’s Berean Standard Bible locally</summary>

Generate a reference index from the [structured AO Lab BSB edition](https://bible.helloao.org/api/BSB/complete.json). From a checkout of this repository with Node 24.2+:

```sh
curl -fsSL https://bible.helloao.org/api/BSB/complete.json -o bsb-source.json
node scripts/build-bsb-index.mjs bsb-source.json bsb-index.json
```

Copy only `bsb-index.json` into your app. The generator checks the BSB edition and its reviewed license metadata. Review [AO Lab’s terms](https://bible.helloao.org/docs/terms.html) and the edition license before distributing indexes. No index, verse text or WebAssembly ships with the package.

```js
import { createScriptureClient } from "@faith-tools/bible-sdk/data";
import { localSearch } from "@faith-tools/bible-sdk/search";

const client = createScriptureClient({
  search: localSearch({ index: () => import("./bsb-index.json") }),
});
const page = await client.search({ query: "love your enemeis" });
console.log(page.total, page.items[0]?.passageId); // 4, MAT.5.44
```

The example uses a bundler with JSON imports. For fully offline search, pass the imported JSON object directly as `index`. A loader runs on the first supported search, shares concurrent loads and retries on the next call after failure. `clearCache()` drops the plugin’s parsed index. It doesn’t clear your bundler or browser cache. Use a versioned filename and optionally pass `revision` with the AO Lab SHA-256 printed by the generator. This checks declared metadata, not file integrity. Keep your index and source in sync, especially on mirrors.

Both `/data` and `/data/effect` support this option. Queries stay local even on errors. Loading a remote file or calling `getPassage` for text can still make a request. Omitting the plugin preserves native provider behavior.

Search returns unpaged BSB references only. Use a verse like `John 3:16` or `JHN.3.16`, or search for all words in any order, up to 128 characters. English matching ignores case and punctuation. Unknown words of three or more letters allow one typo, favoring adjacent QWERTY keys. Set `fuzzy: false` for exact words. Known words stay exact. The API and index format are experimental.

</details>

<details>
<summary>Experimental: install BSB books for offline reading and search</summary>

From the same checkout and structured BSB source as above, run `node scripts/build-bsb-library.mjs bsb-source.json public/bsb`. Serve the generated catalog and gzip files together over HTTPS. Read the [snapshot format and rights assumptions](docs/decisions/0005-offline-snapshots.md) first.

```js
import { offlineBible } from "@faith-tools/bible-sdk/offline";
import { createScriptureClient } from "@faith-tools/bible-sdk/data";

const library = offlineBible({ catalog: "/bsb/catalog.json" });
// Only on an explicit download action. Use "all" for the entire edition.
await library.install(["JHN"]);

// On later launches, start here. No catalog request is needed.
const snapshot = await library.open();
const bible = createScriptureClient(snapshot);
const page = await bible.search({ query: "Jesus wept" });
const passage = await bible.getPassage({ passageId: "JHN.11.35", includeNotes: true });
console.log(snapshot.books, page.total, passage.text, passage.attribution.text);
for (const url of new Set(passage.attribution.urls)) console.log(url);
```

`open()` searches installed books only. It matches exact words by default. Pass `{ fuzzy: true }` for typo tolerance. Missing passages fail locally. `status()` returns the installed revision, generation and book IDs or `null`. `check()` downloads a fresh catalog. `update()` refreshes installed books. Adding a book also updates existing ones to the same revision. Pass `{ signal, onProgress(completed, total) {} }` to `install` or `update` to cancel or track verified books. `remove(["JHN"])` or `remove("all")` changes storage. Reopen and replace the client after any change. Existing clients retain their original data in memory.

The library exposes the same operations as lazy Effects under `library.effects`. Use the opened snapshot with either data client. The browser shares one unencrypted IndexedDB library per origin and can evict it. Downloads disclose IP and book selection. Keep the app shell available separately for offline reloads. The [experimental playground](experiments/concordance/studio/README.md) runs the work in a Web Worker and caches only its shell with a service worker.

</details>

<details>
<summary>Search by keyword with a YouVersion public app key</summary>

Confirm your [YouVersion account and Tool terms](https://bible-sdk.com/docs/providers/#youversion-requirements) before exposing a public app key in the browser.

```js
import { createScriptureClient } from "@faith-tools/bible-sdk/data";
import { createYouVersionProvider } from "@faith-tools/bible-sdk/providers/youversion";

const provider = createYouVersionProvider({ yvpPublicAppKey: "YOUR_PUBLIC_APP_KEY" });
const client = createScriptureClient({ provider });
const page = await client.search({ query: "hope", pageSize: 3 });
console.log(page.items);
// Example only: [{ sourceId: "ROM.15.13", passageId: "ROM.15.13" }, …]
console.log(page.feedback); // Optional, for example { resolvedIntent: "topical" }
```

The comment shows the shape of a page. Live results vary. `page` also has `versionId` and `nextCursor`. Search returns references, not Scripture text. For a hit with a `passageId`, call `client.getPassage({ versionId: page.versionId, passageId: hit.passageId })`. Each request counts toward the provider's quota.

</details>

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

YouVersion accepts up to 100 characters. Media results don't include downloads or playback. Keep `sourceId` when search omits `passageId`, including for results spanning chapters.

Paged searches default to 25. Call `client.search({ cursor: page.nextCursor })` with **only** the cursor until `nextCursor` is `null`, even after a short page. Hits can repeat. Cursors contain query data, not authorization. Recheck access on each request and inspect `page.kind` after passing cursors over HTTP.

With the same `provider`, the [native Effect client](https://bible-sdk.com/docs/native-effect/) returns a lazy program:

```ts
import { createScriptureClient as createEffectClient } from "@faith-tools/bible-sdk/data/effect";

const program = createEffectClient({ provider }).search({ query: "hope", kind: "images" });
```

</details>

### Browser components

[Reference cards](https://bible-sdk.com/docs/references/) · [Passage layouts](https://bible-sdk.com/docs/passage/) · [Passage picker](https://bible-sdk.com/docs/passage-input/) · [Translation picker](https://bible-sdk.com/docs/version-input/)

<details>
<summary>Interface language and custom messages</summary>

Use `lang` on a component or its container for English (`en`), Spanish (`es`), Arabic (`ar`) or Japanese (`ja`). Regional tags such as `es-MX` use the base catalog. Changing `lang` updates labels, counts, errors and credits in place. Scripture, publisher notices, book names and accepted reference syntax stay unchanged.

```html
<bible-sdk-version-input lang="es" language="he"></bible-sdk-version-input>
```

This shows Spanish controls with a Hebrew translation filter. The component's own `lang` wins, then the script's `data-locale`, then inherited `lang`, then browser preferences. Cards follow their reference link unless you supply `locale`. Unsupported or unavailable catalogs fall back to English. The standalone script includes all four languages. Bundlers load non-English catalogs on demand.

Short credits read “World English Bible · bible-api.com”. Longer notices keep the provider on a separate line. YouVersion passages show the edition notice without an added brand link. All passage credit links, including copyright notices, licenses and translation websites, underline on hover and keyboard focus. They stay underlined on touchscreens.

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

Use [the English catalog](https://github.com/cameronapak/bible-sdk/blob/main/src/locales/en.ts) for keys and placeholders. Keep each named slot once, in any order. Count messages use plural categories with a required `other` form and optional `{count}`. Messages render as text. The SDK owns the links. Custom providers can leave `attributionHtml` or `attribution` intact, or supply `credit` with safe `editionHtml`, `providerHtml`, optional plain `warning` and `inline: true` for a short credit. Sanitize all HTML before returning it.

</details>

<details>
<summary>Reference cards: script options</summary>

| Script tag / JavaScript | Default | Purpose |
| --- | --- | --- |
| `data-provider` / `provider` | `ao-lab` | `ao-lab` or `youversion`. JavaScript also accepts a `BibleProvider` object. `helloao` is a deprecated input alias. |
| `data-bible-version-id` / `bibleVersionId` | Provider default | `BSB` for the Free Use Bible API; `3034` for YouVersion. IDs are provider-specific. |
| `data-yvp-public-app-key` / `yvpPublicAppKey` | None | Your public app key. Required only for YouVersion. |
| `data-yvp-api-host` / `yvpApiHost` | YouVersion's API | Another YouVersion API host, for testing. |
| `data-mode` / `mode` | `card` | `card` opens a Scripture card. `link` links to route.bible. |
| `data-trigger` / `trigger` | `click` | `hover` also opens cards on mouse hover. |
| `data-theme` / `theme` | `auto` | `light` or `dark` fixes the card palette. `auto` follows the system. Standalone passages keep their own theme. |
| `data-locale` / `locale` | Inherited | Interface language. The script sets the page default. JavaScript sets it for this instance's cards. |
| `messages` | Built-in catalog | JavaScript only. Override individual card and passage messages. |
| `data-yvp-bible-version-id` / `yvpBibleVersionId` | `3034` | YouVersion-only alias. `bibleVersionId` takes precedence. |
| `data-reference` / `reference` | `heading` | The card's reference layout, as on `<bible-sdk-passage>`. |
| `data-reference-link` / `referenceLink` | `route.bible` | `none` disables the card's citation link and loading error alternative. The original page reference stays linked. |
| `data-share` / `share` | `true` | Set to `false` to hide the card's Share button. |
| `data-verse-links` / `verseLinks` | `false` | Set to `true` to link individual verse numbers in cards. |
| `data-notes` / `notes` | Shown | `hide` (or `false` in JavaScript) removes publisher footnotes from cards, as `notes="hide"` does on `<bible-sdk-passage>`. |
| `root` | Whole page | The element to look for references in. Leave it unset on sites that replace `<body>`. JavaScript only. |
| `watch` | `true` | Also links references in content added later, such as pages that Turbo swaps in. `false` scans once. JavaScript only. |

</details>

### Match reference links and cards to your site

CSS custom properties use `--bible-sdk-link-*`, `--bible-sdk-card-*`, `--bible-sdk-passage-*` and `--bible-sdk-audio-*`. Existing `--scripture-link-*`, `--scripture-card-*`, `--scripture-*` passage properties and `--scripture-audio-*` still work. When both names are set, the `--bible-sdk-*` value wins.

Use `data-theme="light"` with this fixed light background so red letters and notes stay readable even on a dark device. For a site with its own switch, call `finder.setTheme("dark")` on the result of `scriptureInline()` or `createScriptureCard()`. This changes open and future cards in place. `setTheme("auto")` follows the system again. CSS overrides stay active across theme changes, so switch fixed colors with the palette.

```css
:root {
  --bible-sdk-link-color: #276452;
  --bible-sdk-link-decoration-style: solid;
  --bible-sdk-link-decoration-color: #398571;
  --bible-sdk-link-decoration-thickness: 2px;
  --bible-sdk-link-underline-offset: 0.25em;
  --bible-sdk-card-background: #faf7f0;
  --bible-sdk-card-color: #342b24;
  --bible-sdk-card-muted-color: #655b50;
  --bible-sdk-card-border-color: #ded5c6;
  --bible-sdk-card-radius: 12px;
  --bible-sdk-card-shadow: 0 8px 32px #342b2414;
  --bible-sdk-card-width: 420px;
}
scripture-card {
  --bible-sdk-passage-font-size: 18px;
  --bible-sdk-passage-line-height: 1.7;
}
```

Reference links inherit text color and use a dotted underline that turns solid on hover. The underline follows the reference text, matches its color and defaults to 1.5px thick with a 0.2em offset. An explicit decoration style applies in both states, including in link mode. Scope link properties to an article if desired. Cards mount under `body`, so use `:root` or `scripture-card` for their styles. Cards default to 380px wide with 14px corners and keep 8px viewport margins. Set the four passage typography properties on `scripture-card` (defaults: 17px and 1.6 for size and line height). `--bible-sdk-passage-max-width` limits the reading column inside the card.

<details>
<summary>Passage: attributes, styling and events</summary>

```html
<bible-sdk-passage passage-id="JHN.3.16"></bible-sdk-passage>
```

| Attribute | Default | Purpose |
| --- | --- | --- |
| `provider` | The script's provider, or `ao-lab` | `ao-lab` or `youversion`. `helloao` is a deprecated input alias. |
| `bible-version-id` | The script's version, or provider default | `BSB` for the Free Use Bible API; `3034` for YouVersion. |
| `yvp-bible-version-id` | `3034` | YouVersion-only alias. `bible-version-id` takes precedence. |
| `passage-id` | None | A USFM passage such as `ROM.8.28-30`, or a whole chapter such as `ROM.8`. Required. |
| `reference` | `heading` | Where the reference shows: `heading`, `citation`, `quote`, or `none`. |
| `reference-link` | Errors only | `route.bible` links the visible reference in a new tab. Links and sharing require a passage within one chapter. Valid single-chapter passages that fail to load offer an alternative link by default. `none` disables both. |
| `share` | Off | Show the Share button. |
| `audio` | Off | Add the audio player above the text. Set its options directly on the passage. |
| `verse-links` | Off | Link identifiable verse numbers to route.bible. Hidden numbers stay hidden. |
| `lang` | Inherited | Interface language for controls, credits and errors. Does not select a Bible version. |
| `verse-numbers` | Shown | `hide` removes verse numbers. |
| `headings` | Shown | `hide` removes section headings. |
| `notes` | Shown | `hide` removes publisher footnotes. Each note is an asterisk button that opens the note in a popover. Copied text never includes notes. Free Use Bible API, YouVersion, fetch.bible, and API.Bible supply notes. |
| `red-letter` | Provider styling | `on` colors marked words of Jesus red; `off` uses the text color. Omitted: red for the Free Use Bible API, YouVersion, and fetch.bible; official muted styling for API.Bible. Requires source markers. |
| `theme` | `light` | `light`, `dark`, or `auto` to follow the system. |
| `direction` | From the passage | `ltr` or `rtl`. |
| `yvp-public-app-key` | The script tag's public app key | Overrides the page-wide public app key. |
| `yvp-api-host` | YouVersion's API | Another API host, for testing. |

Attributes choose what the passage shows. CSS properties choose how it looks, so one rule can style every passage on a page:

```css
bible-sdk-passage {
  --bible-sdk-passage-font-size: 18px;
  --bible-sdk-passage-max-width: 40rem;
}
```

| CSS property | Default | Purpose |
| --- | --- | --- |
| `--bible-sdk-passage-font-size` | `20px` | The Bible text size. The reference line scales with it. |
| `--bible-sdk-passage-line-height` | `1.625` | Line height of the Bible text. |
| `--bible-sdk-passage-font-family` | Georgia (Free Use Bible API), Untitled Serif (YouVersion) | Font of the Bible text. |
| `--bible-sdk-passage-max-width` | `32rem` | Line length of the text, reference, and copyright. |

The passage renders in a shadow root, so page CSS can't change it by accident. To restyle a piece on purpose, use its part, such as `bible-sdk-passage::part(citation) { font-style: italic; }`.

| Part | What it is |
| --- | --- |
| `text` | The Bible text. |
| `citation` | The reference and version. |
| `reference-link` | The link around the reference title, when enabled. |
| `share` | The sharing component. |
| `version` | The version abbreviation inside the citation. |
| `attribution` | The edition notice and any provider credit. |
| `quote` | The block quote in the `quote` layout. |
| `loader` | The spinner while the text loads. |
| `error` | The message when the text can't load. |
| `error-link` | The alternative link below a loading error. |

| Event | Detail | When |
| --- | --- | --- |
| `scripture-load` | `provider`, `passageId`, `bibleVersionId`, `bibleVersion`, optional `reference` | The passage has rendered, not necessarily become visible. `reference` is the edition’s display text. `bibleVersion` has `id`, `abbreviation`, and `title`. API.Bible also supplies `reporting` and `cache`. YouVersion includes the original `yvpBibleVersionId` and `yvpBibleVersion`. |
| `scripture-error` | The error | The passage could not load. |

Passages and cards use the reference returned by the selected Bible source. Custom display providers can return `PassageDisplay.reference` as plain text. Providers that omit it keep the original reference formatting.

**Addressing verses.** In `PassageDisplay.html`, Free Use Bible API and bible-api.com add an optional `data-scripture-passage-id` to each verse wrapper with Scripture text. In your own rendered passage, use `root.querySelectorAll('[data-scripture-passage-id="JHN.3.16"]')` and collect every matching fragment in document order. The ID follows the selected edition's numbering. Keep the provider and version ID with your app's annotations.

The marker locates a container, not a text offset. Skip `.scripture-verse-number`, `.scripture-heading`, `.scripture-subtitle` and `.scripture-note` when matching text. Other providers may omit markers. If a source joins verses without separate boundaries, only the whole bridge can be addressed, never its individual verses. Leave missing or ambiguous targets unmarked rather than guessing from labels or neighboring verses. Preserve the display's formatting, attribution and provider requirements.

</details>

<details>
<summary>Audio player: standalone or embedded</summary>

```html
<bible-sdk-audio passage-id="JHN.3" skip-buttons narrator-picker></bible-sdk-audio>
<bible-sdk-audio passage-id="JHN.3.16" bible-version-id="AAB" layout="inline"></bible-sdk-audio>
<bible-sdk-passage passage-id="JHN.3.16" bible-version-id="AAB" audio recording-id="david" show-narrator></bible-sdk-passage>
```

The browser script registers both elements. With a bundler, call `defineScripturePassage()` from `@faith-tools/bible-sdk` for both or `defineScriptureAudio()` for audio alone. The `audio` attribute leaves the `passage.audio` getter intact. [Try both players](https://bible-sdk.com/docs/audio-player/).

Playback starts only on request and pauses other players without losing their place. Time and seeking are relative to the clip. Without exact verse timings the player shows the available chapter or section above the requested reference. Tab to a narrator or speed menu, press Space or Enter to open it, then use the arrow keys and Enter to choose or Escape to cancel.

[Customize the player](https://bible-sdk.com/docs/audio-player/#audio-customizer) and copy the HTML and CSS. Set `--bible-sdk-audio-accent` on either element to color the play button, progress ring, seek bar and focus outline. For finer control, use the same `--bible-sdk-audio-` prefix with `background`, `color`, `muted`, `stroke`, `track`, `face`, `glyph`, `radius`, `padding`, `font-family` or `button-size`. Set `stroke` to `transparent` for a borderless player. The older `--scripture-audio-*` names still work when the corresponding `--bible-sdk-audio-*` property is unset.

```css
bible-sdk-audio, bible-sdk-passage[audio] {
  --bible-sdk-audio-accent: #245ac5;
  --bible-sdk-audio-radius: 10px;
}
bible-sdk-audio::part(title), bible-sdk-passage::part(title) { font-weight: 700; }
```

Both elements expose `player`, `toggle`, `progress`, `title`, `badge`, `narrator`, `voice`, `backward`, `forward`, `speed`, `timeline`, `seek` and `audio-credit`. Inside a paragraph the credits move outside the players. Give the surrounding article a class such as `reading` and use `.reading > [part="audio-credit"]` instead of `::part(audio-credit)`.

**Configure the provider once.** Both players check the recording before loading media. AO Lab’s hosted BSB readings by `david`, `hays` and `souer` work for BSB and AAB. With your public app key, [YouVersion’s official API](https://developers.youversion.com/api/audio-bibles) identifies playable recordings for your app and supplies the chapter. No separate declaration is needed. Your licenses still apply. If access ends, playback stops and the passage stays readable.

**Verse timings guide playback.** A busy browser can stop late. If you have permission for John 3:16 alone, use an authorized stream containing only that verse. Set `scope` to `{ kind: "section", id: "john-3-16", firstVerseId: "JHN.3.16", lastVerseId: "JHN.3.16" }` with your provider’s section ID. If no such stream is available, leave playback disabled. Never mark the chapter stream as `allowed` based on a verse license.

For diagnostics, listen for `scripture-audio-blocked` and read `event.detail.reason`. For your own player, use `usage.canPlay` from the same `getAudio()` result as the stream and enforce expiry and withdrawal. `client.checkUsage({ use: "stream", versionId: "BSB", passageId: "JHN.3.16", recordingId: "david" })` inspects access without returning a media URL.

**Custom provider authors:** enforce app, territory and license limits in `audio.getAudio()` for the actual recording and entire chapter or section. Return `playback.status` with the delivery: `allowed`, `prohibited`, `conflicting` or `unknown`. Missing authorization never permits playback. Include `playback.expiresAt` (Unix milliseconds), `playback.withdrawal` (local AbortSignal), `playback.recordingTitle` and `playback.copyrightUrl` when applicable. API.Bible needs a licensed server bridge, the publisher notice, HTTPS copyright link, FUMS context and `playback.reportingHandled: true` only after implementing reporting. Keep private keys and acquisition URLs on the server. Assign the configured instance to `bibleProvider` and omit the `provider` attribute. A conflicting name disables playback.

Both players show the selected recording’s `copyright` when supplied. Otherwise they credit the recording by title and identify the source for AO Lab and YouVersion. Read the original notice from `event.detail.copyright` on `scripture-audio-load`. A custom provider can return it in `getAudio()`. Neither a notice nor the translation’s `getUsage()` result grants recording rights.

The John 3 examples use [public-domain BSB audio](https://berean.bible/terms.htm) via [AO Lab](https://bible.helloao.org/docs/terms.html), including the timed AAB example. A null [YouVersion recording notice](https://developers.youversion.com/api/audio-bibles) does not waive [third-party rights](https://platform.youversion.com/terms). [API.Bible audio](https://docs.api.bible/guides/audio-bibles/) needs special licensing. For protected content, your app must identify the edition, link to the full copyright information and meet [Section 7](https://api.bible/terms-and-conditions) and your license terms. The player alone cannot fulfill those obligations.

AO Lab dedicates the [AAB text and footnotes](https://github.com/HelloAOLab/bibles/tree/main/translations/AAB) to the public domain under [CC0](https://github.com/HelloAOLab/bibles/blob/main/translations/AAB/LICENSE). The [audio catalog](https://github.com/HelloAOLab/bible-api/blob/main/packages/helloao-tools/generation/audio-translations.ts) pairs AAB with BSB recordings. Credit the two separately.

An inline player inside a `<p>` places its notice immediately after that paragraph. Set `--bible-sdk-audio-muted` on the paragraph’s parent to style the notice there. Elsewhere, an inline player shows the notice beside the controls when it fits. A standalone block player keeps it below the timeline.

`<bible-sdk-passage audio>` separates the recording notice from the text credit below the passage in both layouts. Both players show the full notice, with the recording title above multi-paragraph notices. If you display text alongside a standalone player, [reuse the text credit](https://bible-sdk.com/docs/audio-player/#audio-credits) with `renderAttribution(container, passage.attribution)`. Use the passage from your text provider, even when the recording comes from another source.

| Attribute | Default | Purpose |
| --- | --- | --- |
| `passage-id` | Required | Chapter, verse or range within one chapter. |
| `provider`, `bible-version-id` | Page defaults | Same as the passage, including `yvp-public-app-key` and `yvp-bible-version-id`. Embedded players follow the loaded edition. |
| `layout` | `block` | Use `inline` for a play button and reference without the timeline or speed controls. |
| `skip-buttons` | Off | Add 15-second jumps to the block player. |
| `recording-id` | First recording | Fix a voice or set the picker’s initial choice. |
| `narrator-picker` | Off | Show a headphones menu beside the passage name. Changing voices stops playback. |
| `show-narrator`, `narrator-name` | Off | Without a picker, show the recording title or supply an exact name. Capitalization is preserved. |
| `theme` | Inherited | `light`, `dark` or `auto`. Embedded players use the passage theme. |

AO Lab needs no key. Recording availability and native MP3/HLS support vary. Check recording permissions separately. Keep API.Bible acquisition on the server. For authorized streams, listen for `scripture-audio-load` on either element to read the resolved recording and handle required reporting from `event.detail.reporting`. The SDK doesn’t send reports.

</details>

<details>
<summary>Share a passage: links and QR codes</summary>

```html
<bible-sdk-passage-input id="pick" value="ROM.8.28-30"></bible-sdk-passage-input>
<bible-sdk-share passage-input-id="pick"></bible-sdk-share>
```

With a bundler, call `definePassageInput()` and `defineShare()` from `@faith-tools/bible-sdk`. The browser script registers both. For a fixed reference use `<bible-sdk-share passage-id="JHN.3.16"></bible-sdk-share>`.

Readers can copy the link or reference, download an SVG QR code or use the system share sheet where available. The SDK makes links and QR codes locally without a Bible provider or key. Opening [the link](https://route.bible/rom.8.28-30) sends the passage reference to route.bible. Links omit Scripture text, credentials and provider-specific translation IDs so readers can choose their translation.

| Attribute | Default | Purpose |
| --- | --- | --- |
| `passage-id` | None | A verse, a range within one chapter or a whole chapter ID. |
| `passage-input-id` | None | Follow a passage input in the same document or shadow root. |
| `compact` | Off | Show only the share icon. |
| `lang` | Inherited | Language of the sharing controls. |
| `theme` | Page colors | `light`, `dark` or `auto` to follow the system. |

</details>

<details>
<summary>Passage picker: attributes and selection</summary>

```html
<form>
  <label for="passage">Passage</label>
  <bible-sdk-passage-input id="passage" name="passage" placeholder="Romans 8 or John 3:16"></bible-sdk-passage-input>
  <button type="submit">Submit passage</button>
</form>
```

Focus the empty field to browse every book. Type `Romans 8:28` and press Enter to select it without submitting. The element fires `change` with `{ passageId: "ROM.8.28", label: "Romans 8:28" }`. Select **Submit passage** to send `passage=ROM.8.28`. Clearing the field fires `change` with an empty `passageId`.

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

To show the picked passage, set a passage’s `passage-id` to `event.detail.passageId`, as in the [reader example](https://bible-sdk.com/docs/reader/).

</details>

<details>
<summary>Translation picker: attributes and selection</summary>

```html
<form>
  <label for="translation">Translation</label>
  <bible-sdk-version-input id="translation" name="translation" value="BSB"></bible-sdk-version-input>
  <button type="submit">Submit translation</button>
</form>
```

Choose the World English Bible. The element fires `change` with `{ provider: "helloao", bibleVersionId: "ENGWEBP", bibleVersion: { id: "ENGWEBP", abbreviation: "WEB", title: "World English Bible", … } }`. Select **Submit translation** to send `translation=ENGWEBP`.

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

The `value` property reads or sets the selected ID. `bibleVersion` has `id`, `abbreviation`, `title`, and optional `language` and `languageName`. An ID unavailable from the selected provider clears the field and marks it invalid. IDs are unique within a provider, not across providers. Free Use Bible API's `BSB` and YouVersion's `3034` both name the Berean Standard Bible, but matching names or abbreviations do not guarantee identical editions.

To show the chosen translation, set a passage’s `bible-version-id` to `event.detail.bibleVersionId` with the same provider, as in the [reader example](https://bible-sdk.com/docs/reader/).

The field uses the same page style tokens as the passage input. Its parts are `language`, `input`, `listbox`, `option`, `status`, and `retry`.

</details>

### Effect UI (experimental)

The Web Components use Effect UI internally. You don't need to import Effect to use them in HTML or JavaScript. If you're building an Effect UI app, install `effect@^4.2.1` alongside `@faith-tools/bible-sdk` and enable `strict` and `exactOptionalPropertyTypes` in TypeScript. Register the elements once before mounting into `<div id="app"></div>`:

```ts
import { Effect, Layer, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";
import { definePassageInput, defineScripturePassage } from "@faith-tools/bible-sdk";
import { Audio, Passage, PassageInput } from "@faith-tools/bible-sdk/ui/effect";

definePassageInput();
defineScripturePassage();

const Message = UiSchema.TaggedEnum({ Selected: { passageId: Schema.String } });
const Reader = Html.component({ name: "Reader", model: Schema.String, message: Message }).make({
  init: () => "JHN.3.16",
  update: { Selected: (_, { passageId }) => passageId },
  view: (h, passageId) => h.section(
    PassageInput(h).attr("aria-label", "Bible passage").attr("value", passageId)
      .on("change", ({ passageId }) => Message.Selected({ passageId })),
    passageId ? Audio(h).attr("passage-id", passageId).attr("bible-version-id", "BSB") : null,
    passageId ? Passage(h).attr("passage-id", passageId).attr("bible-version-id", "BSB") : null,
  ),
});

BrowserHost.mount(Reader, {}, document.getElementById("app")!).pipe(Layer.launch, Effect.runFork);
```

Type `Romans 8:28` and press Enter. The `change` handler receives the decoded detail `{ passageId: "ROM.8.28", label: "Romans 8:28" }` and updates both elements. Clearing the field commits two empty strings. The player checks streaming access, shows the recording credit and labels whole-chapter playback when verse timings are missing. Playback starts only when the reader presses Play.

`defineScripturePassage()` registers both the passage and the player. For audio alone, call `defineScriptureAudio()` instead. To embed the player with the text, omit `Audio(h)` and add `.attr("audio", "")` to `Passage(h)`. Use `.attr()` for the other attributes in the component tables above.

## For developers

Clone the [repository](https://github.com/cameronapak/bible-sdk), then run `pnpm install` and `pnpm dev` to open the docs and demos locally. Free Use Bible API needs no API key. Run `pnpm check` before opening a pull request. If you change the published package, include a [changeset](https://github.com/changesets/changesets).

<details>
<summary>Migrating from Scripture Inline</summary>

Replace `@faith-tools/scripture-inline` with `@faith-tools/bible-sdk` in dependencies and imports. Keep existing subpaths. For HTML, update the pinned URL and load only `dist/bible-sdk.js`. The new package still includes `dist/scripture-inline.js` as an identical copy.

Use `bible-sdk-*` tags and `BIBLE_SDK_*_TAG` constants for new work. Existing `si-*` and deprecated `bible-sk-*` tags, exports, events and CSS still work. Update selectors if you rename tags. Use 0.10.2 or later for corrected tags, cache expiry, cleanup and attribution safeguards.

</details>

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

Changing the website? [DESIGN.md](https://github.com/cameronapak/bible-sdk/blob/main/DESIGN.md) links working examples and shared styles, and shows how to check that preview settings leave the site controls unchanged.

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

## Credits and license

Bible SDK is an independent community project in preview. It isn't affiliated with YouVersion or Life.Church. The API may change before 1.0.

- From [Cam Pak](https://cameronpak.com), part of [Faith Tools Software Solutions, LLC](https://faith.tools).
- Default Bible text from AO Lab’s [Free Use Bible API](https://bible.helloao.org/docs/), with optional [YouVersion Platform](https://developers.youversion.com/), [fetch.bible](https://fetch.bible/), [bible-api.com](https://bible-api.com/), and server-only [API.Bible](https://api.bible/) support.
- References parsed by [grab-bcv](https://github.com/dpshde/grab-bcv), and links open [route.bible](https://route.bible), both by [Dylan Shade](https://github.com/dpshde).
- Website styled with [Sensible UI](https://sensibleui.com).

<p>
  <a href="https://freely.giving/"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/cameronapak/bible-sdk/main/assets/freely-given-dark.svg">
    <img src="https://raw.githubusercontent.com/cameronapak/bible-sdk/main/assets/freely-given.svg" width="108" height="20" align="middle" alt="Freely given, no conditions · freely.giving"></picture></a>
  &nbsp;
  <a href="https://bible.helloao.org"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://bible.helloao.org/docs/badges/free-use-ecosystem-readme-white.svg">
    <img src="https://bible.helloao.org/docs/badges/free-use-ecosystem-readme-black.svg" alt="Part of the Free Use Ecosystem" width="146" height="20" align="middle"></picture></a>
</p>

You can use, modify, share and sell Bible SDK’s original code and accompanying documentation without giving us credit under the [MIT No Attribution License (MIT-0)](https://github.com/cameronapak/bible-sdk/blob/main/LICENSE.md). We hope you’ll freely share what you build, too.

When redistributing the browser script, keep its embedded [third-party notices](https://github.com/cameronapak/bible-sdk/blob/main/THIRD_PARTY_NOTICES.md). If you build your own bundle, preserve the notices required by the code and assets you include. Bible translations and provider services have [separate usage terms](#check-usage-rights).

By contributing, you agree to license your original contributions under MIT-0. Only submit work you have the right to share, and identify any third-party material and its license.
