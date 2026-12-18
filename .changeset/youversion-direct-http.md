---
"@faith-tools/bible-sdk": minor
---

The YouVersion provider now calls the REST API directly without `@youversion/platform-core`. Interrupting a request cancels its download. Bible SDK renders footnote buttons directly and remains MIT licensed. The standalone script is about 22 KB smaller gzipped, including the HTML transform's Apache-2.0 license.

Requests identify Bible SDK with `X-YVP-Sdk: BibleSDK=<version>`. Each attempt reads the browser installation ID from local storage. Clearing or blocking storage takes effect without reloading. Server requests no longer inherit a process-wide ID.

Server display needs the optional peer `jsdom`; without it, display fails as `unsupported`. Invalid hosts return `unavailable`. Malformed daily verses, mismatched version metadata and empty HTTP 200 responses return `invalid_response`. HTTP 204 still means an empty collection. Timeouts are no longer retried. Version metadata may omit `abbreviation`, `title`, `books`, or `youversion_deep_link`, but these fields are validated when present.
