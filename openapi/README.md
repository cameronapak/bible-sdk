# Bible provider HTTP contracts

**Start with bible-api.com for contract tests.** The [data API](../src/data-effect.ts) already runs on Effect. [ADR 0002](../docs/decisions/0002-effect-native-architecture.md) explains when to replace an upstream SDK with direct HTTP. Generated clients can catch response changes, but each adapter still has to turn those responses into safe passages.

Checked against `origin/main` at `1b02ea7` on 2026-12-17; the bible-api.com notes were updated when its adapter moved to `httpGetJson`. Each row links to the evidence and the HTTP operations used by the adapter. The deprecated HelloAO name identifies AO Lab, not a sixth provider. None of these files ship in the npm package.

| Provider and evidence | HTTP coverage | Recommendation |
| --- | --- | --- |
| [Crossway ESV](esv/README.md) | [3 GETs](esv/openapi.json), independent text, HTML and search subset. Synthetic tests only. | Server only. Each app registers separately. Keep ESV text out of AI, logs and fixtures. |
| [bible-api.com](bible-api/README.md) | [4 GETs](bible-api/openapi.json), independent. Live catalog, books, chapters, chapter text and two 404s matched. | Start here. No key or SDK to displace. The hosted limit is 15 requests per 30 seconds per IP. Use offline examples by default. |
| [AO Lab](ao-lab/README.md) | [5 GETs](ao-lab/openapi.json), including reader timings, official subset with [MIT notice](ao-lab/LICENSE-AO-Lab.txt). All 10 sampled responses failed strict validation because of extra fields. | Keep the upstream snapshot unchanged for comparison. Tolerate extra fields in the adapter and keep the SDK's local daily verse selection. |
| [fetch.bible](fetch-bible/README.md) | [4 static GETs](fetch-bible/openapi.json), independent. Three documented paths plus `extra.json` confirmed in the official client and on the CDN. All 16 samples matched. | Replaced: the adapter calls the files directly and ports the client's usage filtering, manifest repair, and passage extraction. A missing file returns HTML with status 200, which the adapter reports as `unavailable`. |
| [API.Bible](api-bible/README.md) | [9 GETs](api-bible/openapi.json), including audio discovery and chapter acquisition. Independent description. No redistribution grant found for the official spec. | Direct Effect transport from a server-only `apiKey`, or each application's own official client. Keep the private key and audio acquisition URLs on the server. Hosts report actual web views through FUMS, including cache hits. |
| [YouVersion](youversion/README.md) | [14 JSON routes and a font stylesheet](youversion/openapi.json), including audio discovery and chapter playback. Independent MIT-0 description. Examples, mocks, unauthenticated 401 and live search. No reusable official spec found. | Direct. Reports `X-YVP-Sdk: BibleSDK=<version>` and the installation ID on Cam's confirmation; ports YouVersion's Apache-2.0 HTML transform. Retain the source credit. Check browser policy for the public app key and disclose installation ID storage and transmission. |

## Native search across providers

YouVersion, API.Bible and Crossway ESV accept remote Scripture search queries. The contracts above describe the routes the SDK calls. Lookups by known ID stay separate from keyword search on every provider.

- [AO Lab's full OpenAPI](https://bible.helloao.org/openapi.json) lists 31 paths, including chapter word files and datasets by ID, with no query endpoint. HelloAO is the same adapter.
- [fetch.bible's client](https://www.npmjs.com/package/@gracious.tech/fetch-client/v/2.6.0) downloads `search/{id}/{format}.json` in `fetch_search`. `SearchWords.search` scans the testament locally for Strong's codes or original words. It is not a remote search API.
- [bible-api.com routes](https://github.com/seven1m/bible_api/blob/master/app.rb) parse `/:ref` as a Bible reference. Its random routes select verses without matching a query.
- [API.Bible](https://rest.api.bible/v1/swagger.json) has one Bible-scoped search route. Only keyword responses carry offsets. Reference responses can cover several chapters.
- [YouVersion](youversion/README.md) separates Bible-scoped passages and images from language-scoped videos and topics. Unified previews take both inputs. Suggested queries are a separate upstream operation, outside result search.

## What generated clients proved

Swagger Parser 13.1.0 validated all five documents. Ajv 8.20.0 checked the 13 inline JSON success examples. `@effect/openapi-generator` 4.2.1 generated `httpclient` output for all five that passed strict TypeScript 7.0.2 against the locked Effect 4.2.1. These checks establish compatibility with the toolchain, not live service parity. The generator and its `@effect/platform-node` peer stayed in a scratch project.

With an injected mock `FetchHttpClient`, the generated bible-api.com client preserved a self-hosted path prefix, encoded a slash, decoded all four examples, returned a typed 404 and rejected verse zero. **It accepted chapter 4 in response to a chapter 3 request.** The [adapter](../src/providers/bible-api.ts) rejects that mismatch. The generated catalog also requires `url`, which the adapter does not need. The adapter now runs on the shared Effect `httpGetJson` helper in `src/runtime.ts` but keeps its own schemas, because the generated ones would add 309 lines and narrow which self-hosted responses work without catching anything the adapter misses. One test serves this spec's examples and fails on any request outside its paths.

For a pilot, run the draft and the existing adapter against the same synthetic fixtures. Include mismatched IDs, verse gaps, missing optional metadata and status errors. Keep generated output disposable. Adopt it only if it catches drift that adapter tests miss without narrowing supported inputs. Preserve cancellation, `ScriptureError`, no automatic retries here, original 24-hour cache deadlines, edition notices and the Leningrad warning.

## How to check drift

On an adapter or SDK change, compare its calls with the operation table in the corresponding provider notes. Check upstream revisions, hashes where available, and terms separately. Recheck required fields, nulls, auth, status codes and content types with permitted fixtures before updating a snapshot. Keep additive upstream fields visible in comparisons without rejecting otherwise usable data. Never save credentials, user identifiers, reporting tokens or restricted Bible text in fixtures or logs.

To repeat the generation check, set `repo` to the absolute checkout path and run in an empty scratch directory with Node and npm:

```sh
set -eu
npm init -y
npm install --ignore-scripts --no-audit @apidevtools/swagger-parser@13.1.0 @effect/openapi-generator@4.2.1 @effect/platform-node@4.2.1 effect@4.2.1 typescript@7.0.2
for spec in "$repo"/openapi/*/openapi.json; do
  node -e 'require("@apidevtools/swagger-parser").validate(process.argv[1]).catch(e => { console.error(e); process.exitCode = 1 })' "$spec"
  ./node_modules/.bin/openapigen -f httpclient -s "$spec" -n Client > "$(basename "$(dirname "$spec")").ts"
done
./node_modules/.bin/tsc --ignoreConfig --strict --noEmit --skipLibCheck --module esnext --moduleResolution bundler --target es2022 --isolatedModules ./*.ts
```

Keep credentials and base URLs in the host transport. Generated `httpclient` methods use relative URLs and do not implement OpenAPI security schemes. The provider and host still own cache invalidation, privacy, reporting, HTML sanitization, attribution and publisher-specific display rules. A license for an interface description grants no rights to Scripture or service access.
