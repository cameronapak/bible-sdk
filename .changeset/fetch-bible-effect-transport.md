---
"@faith-tools/bible-sdk": minor
---

The fetch.bible provider now requests fetch.bible's files directly through Effect's HTTP client instead of the official `@gracious.tech/fetch-client`, which is no longer a dependency. Versions, books, passages, notes, attribution, licenses, and native HTML are unchanged. Interrupting a request now cancels its download. A file the fetch.bible CDN lacks now fails as `unavailable` instead of `invalid_response`.
