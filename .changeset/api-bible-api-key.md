---
"@faith-tools/bible-sdk": minor
---

`createApiBibleProvider` accepts a server-only `apiKey` as an alternative to passing your own official SDK `client`. With `apiKey`, Bible SDK calls API.Bible directly through Effect's `HttpClient`: only `https://rest.api.bible/v1`, without following redirects, with the official client's 10 MiB body limit, and without trace headers. The key can be a string or an Effect `Redacted` value and stays out of logs, errors, and traces. Results, errors, retries, cancellation, caching, attribution, and FUMS reporting tokens match the `client` option. Construction now also throws `unsupported` inside web workers, not only where `window` exists. Never put the key in browser code or a client bundle.
