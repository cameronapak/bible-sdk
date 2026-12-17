---
"@faith-tools/bible-sdk": patch
---

API.Bible no longer retries failures the official client treats as final. A redirect, an HTML or empty successful response, or a response body over 10 MiB now fails once with `invalid_response` instead of being retried. Server errors, 429s, and network failures still retry.
