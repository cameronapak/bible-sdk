# Experimental Bible SDK in Blood

This is a **DOM-free, data-only Bible SDK experiment in [Blood](https://github.com/anomalyco/blood) 0.0.30**. It is not published to npm, not part of the TypeScript package, and not production-ready. Blood is pre-alpha, and the TLS layer used for live CLI calls is explicitly unaudited.

The package ports the shared data-provider contract and the five providers on `main`: AO Lab's Free Use Bible API (provider ID `helloao`, default `BSB`), YouVersion (default `3034`), API.Bible (server-only key, caller-supplied default version), fetch.bible (default `eng_bsb`), and bible-api.com (default `web`). ESV is not included because its TypeScript provider was still in open PR #90 at the base revision.

## What is in scope

`BibleSource` in [provider.blood](provider.blood) exposes:

- `list_versions`, `list_books`, and `list_chapters`, including book introductions as `{ passageId: "BOOK.INTRO", kind: "intro" }`
- `get_passage` with the shared `ScripturePassage` shape: source, reference, plain text, publisher notes and offsets when requested, version, attribution and links, publisher notices, reporting token, cache deadline, licenses, numbering, source limitations, display metadata, and instructions
- book introductions (`BOOK.INTRO`) on YouVersion and API.Bible, including publisher notes where those providers supply them; AO Lab, fetch.bible, and bible-api.com reject introductions without making a request
- `supports_introductions` alongside the existing provider capability helpers
- `get_usage` with per-edition permission/caching/AI/offline/redistribution decisions, limits, notices, privacy, sources, and `reviewedAt`
- the native daily-verse reference for AO Lab and YouVersion, assembled into `VerseOfTheDay` by the shared helper
- `clear_cache`

Core modules own the shared contracts and helpers: [error.blood](error.blood), [types.blood](types.blood), [passage_id.blood](passage_id.blood), [json.blood](json.blood), [text.blood](text.blood), [usage.blood](usage.blood), and [instructions.blood](instructions.blood).

## What is deliberately out of scope

The TypeScript package's browser web components, DOM/HTML passage-display surface, audio, search, and UI-state integrations are not ported. This package is the Effect-like `BibleSource` service and its provider layers only. It also does not reproduce browser-only behavior such as YouVersion's localStorage installation ID; the live CLI sends `X-YVP-Sdk: BibleSDK=0.1.0` and no installation ID.

## Responsible Scripture use

The port keeps the TypeScript SDK's stewardship behavior:

- Every passage carries provider/edition credit, supplied links, and the shared display instructions. Provider-specific restrictions and notices are preserved verbatim.
- `get_usage` reports permission evidence instead of inferring permission from an accessible URL or API key. Missing metadata remains unknown.
- AO Lab's verified reading path fails with `requiredDeclaration: "noncommercial"` when the edition prohibits commercial use and the caller has not declared noncommercial use. `verify_passage` enables the strict catalog/identity/rights checks.
- API.Bible requires a private key and a caller-supplied default version; it returns `publisher.copyrightHtml`/`infoHtml` raw for host-side sanitization and a FUMS token for reporting. Blood does not send reports.
- bible-api.com preserves the returned license string, links the open-bibles source, keeps the Leningrad source warning, and consumes `verse_end` when present with the pinned TfTP table as fallback.
- YouVersion's Blood note path handles `.yv-n.fe` endnotes as well as `.yv-n.f` footnotes, including book introductions.
- API.Bible book introductions retain publisher copyright/info HTML, FUMS reporting, attribution, and intro-scoped notes.
- No real ESV text, real ESV API response, credential, snapshot, or log is used in this experiment or its tests.

## Try it

From this directory:

```sh
blood check
blood lint
blood test --release
blood build --release
./bible_sdk ao-lab capabilities
./bible_sdk ao-lab passage JHN.3.16
./bible_sdk ao-lab chapters JHN
./bible_sdk ao-lab usage
./bible_sdk bible-api passage JHN.3.16 web
./bible_sdk fetch-bible passage JHN.3.16 eng_bsb
```

API keys stay in environment variables, never arguments:

```sh
BIBLE_SDK_YVP_PUBLIC_APP_KEY=… ./bible_sdk youversion chapters JHN 3034
BIBLE_SDK_YVP_PUBLIC_APP_KEY=… ./bible_sdk youversion passage JHN.INTRO 3034 --notes
BIBLE_SDK_API_BIBLE_KEY=… ./bible_sdk api-bible passage PSA.INTRO <bible-id>
```

`./bible_sdk --help` prints all operations (`capabilities`, `versions`, `books`, `chapters`, `passage`, `usage`, `verse-of-day`) and flags (`--notes`, `--noncommercial`, `--verify`, `--commercial`). `capabilities` reports the selected provider ID, default version ID, and notes/cross-chapter/introduction support. The CLI uses Blood's unaudited TLS layer for live HTTPS requests. Do not use it in production.

The `--fixture FILE` mode replaces HTTP with Blood's `http.Client.Stub` from JSON routes and prints a JSON envelope containing the result, error, and recorded requests. The comparison harness uses it; it never makes a network request.

Use the library by providing one provider layer inside a Blood function:

```blood
provide { http.Client.Stub(.empty()), BibleSource.BibleApi(.None) } {
    let passage = get_passage("JHN.3.16")?
    // inspiration/rendering is the caller's responsibility
}
```

A real HTTP root provides `tls.Unaudited, http.Client.Host` as the CLI does. Provider layers take explicit configuration; Blood layers do not accept default parameter values:

- `BibleSource.AOLab(verify_passage: bool, base_url: Option<str>)`
- `BibleSource.YouVersion(api_key: str, api_host: Option<str>)`
- `BibleSource.APIBible(api_key: str, default_version_id: str)`
- `BibleSource.FetchBible(usage: FetchUsage, base_url: Option<str>)`
- `BibleSource.BibleApi(base_url: Option<str>)`

## Validation

- `blood check`, `blood lint`, and `blood test --release` pass across the core and all five provider modules (121 tests). Lint exits cleanly; only advisory-level suggestions remain.
- Each provider has synthetic-fixture tests mirroring the TypeScript adapter's important paths and matching `openapi/` routes, including introduction listing, reading, notes, canonical IDs, and unsupported-provider rejection.
- After `pnpm build` and `blood build --release`, `node experiments/blood-sdk/compare.mjs` runs the built TypeScript adapters and the Blood provider layers against the same synthetic fixtures, compares normalized data/usage output and requests, and verifies request paths stay within `openapi/`. It never calls a live provider. `--ts-only` checks the TypeScript side of the fixtures.
- The comparison covers the shared data contract (discovery, passages, notes, usage, daily verse where the provider has one, and YouVersion/API.Bible book introductions with notes) against the current `main` contract. HTML display, audio, search, components, and browser storage behavior are outside this comparison.
