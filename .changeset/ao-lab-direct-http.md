---
"@faith-tools/bible-sdk": minor
---

The AO Lab provider now calls AO Lab's API directly instead of through the `free-use-bible-api` SDK, which is no longer a dependency. Passages, displays, catalogs, books, chapters, attribution, caching, retries, deadlines, and cancellation behave as before, and the daily verse uses AO Lab's own selection, ported with its MIT notice. Malformed AO Lab responses now fail with the message "Bible provider returned invalid data." under the same `invalid_response` code.

Direct providers (AO Lab, bible-api.com, fetch.bible) now share a lighter `fetch`-based request helper instead of Effect's `HttpClient`, which keeps the script tag smaller than before. It still uses a provided `FetchHttpClient.Fetch` and `FetchHttpClient.RequestInit`, aborts the request on interruption or deadline even while the body streams, and records an `http.client GET` span per attempt.
