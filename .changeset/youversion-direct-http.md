---
"@faith-tools/bible-sdk": minor
---

The YouVersion provider now calls YouVersion's REST API directly instead of `@youversion/platform-core`, which is no longer a dependency. Versions, books, passages, notes, attribution, native HTML, stylesheets, `yvpBibleVersion`, and the browser installation ID are unchanged. Requests now identify Bible SDK with `X-YVP-Sdk: BibleSDK=<version>`, interrupting a request cancels its download, and the script tag is about 25 KB smaller gzipped including the HTML transform's Apache-2.0 license. Bible SDK remains MIT licensed.

Server-side YouVersion display still needs `jsdom` installed; without it, display now fails as `unsupported` instead of a retried `network` error. A malformed verse-of-the-day response now fails as `invalid_response` instead of `network`, a timeout is no longer retried, and version responses no longer need `abbreviation`, `title`, `books`, or `youversion_deep_link`.
