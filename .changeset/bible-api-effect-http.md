---
"@faith-tools/bible-sdk": patch
---

The bible-api.com provider now requests data through Effect's `HttpClient` instead of calling `fetch` directly. Behavior is unchanged: the same routes, validation and error codes, no automatic retries, aborts on cancellation or timeout, the same 24-hour cache deadlines, and Promise and component results. Requests stay plain GETs without trace headers, so browsers send no CORS preflight.
