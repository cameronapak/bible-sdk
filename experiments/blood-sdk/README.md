# Experimental Bible SDK in Blood

Build the source here to try the five Bible data providers **offline**. The local `bible_sdk` executable runs synthetic responses through the actual Blood provider layers. It never opens a live connection or reads API keys. We distribute neither a binary nor a package. This experiment does not change `@faith-tools/bible-sdk`.

## Run a credited example

Install [Blood 0.0.30](https://github.com/anomalyco/blood/releases/tag/v0.0.30) and a compatible Clang (the [orb setup](../../.agents/setup) uses Clang 19). From the repository root:

```sh
cd experiments/blood-sdk
blood pkg fetch
blood build --release
./bible_sdk ao-lab capabilities
./bible_sdk --fixture example.json ao-lab usage syn --use offline
./bible_sdk --fixture example.json ao-lab passage JHN.3.16 syn --verify --require offline
```

The last command checks the synthetic edition’s offline grant and verifies its identity and rights against the catalog. It returns `Synthetic example.` with credit for Synthetic Bible, its license link and the Free Use Bible API source. The `requests` array records simulated HTTP calls. Remove the catalog grant and the command stops before requesting the chapter. [compare.mjs](compare.mjs) tests both outcomes.

`--help` lists operations and flags. Only `capabilities` works without a fixture. Use `--notes` for publisher notes. `usage --use` exits 3 unless the selected use is allowed. `--require` checks every comma-separated use before a passage or daily read. A rejected operation exits 1. Missing fixtures and command parsing errors exit 2. Use only synthetic routes like [example.json](example.json), never real keys or captured responses.

## Use the library inside this package

Blood functions declare `needs { BibleSource }`. The caller supplies a provider layer and its dependencies. To try discovery, save this as `example_tests.blood` here and run `blood test --release`:

```blood
namespace bible_sdk

test "discover a synthetic edition" {
    provide { http.Client.Stub(.empty()), std.sys.Clock.Fixed, BibleSource.BibleApi(.None) } {
        http.ClientStubCtrl.on_get("/data", 200, r#"{"translations":[{"identifier":"syn","name":"Synthetic Bible","language":"English","language_code":"eng","license":"Synthetic terms"}]}"#)
        let versions = list_versions()?
        assert versions.len() == 1u64
        assert versions[0].id == "syn"
    }
}
```

[BibleSource](provider.blood) provides version, book and chapter discovery, `get_usage`, `get_passage`, provider calendars and cache clearing. Use provider-specific version IDs. [Passages](types.blood) include text, credit, links, instructions and applicable notices, limits and reporting data. Note offsets count UTF-16 units, like JavaScript, not Blood byte positions.

| Provider and contract | Layer | Specific behavior |
| --- | --- | --- |
| [AO Lab](../../openapi/ao-lab/) | `BibleSource.AOLab(true, .None)` | `helloao`, default `BSB`. Verify catalog and chapter evidence. Declare noncommercial use only when true. Supports daily readings. |
| [YouVersion](../../openapi/youversion/) | `BibleSource.YouVersion(public_app_key, .None)` | Default `3034`. Supports `BOOK.INTRO`, footnotes, endnotes and current-year daily readings. Returned stylesheet URLs may contain the public app key. |
| [API.Bible](../../openapi/api-bible/) | `BibleSource.APIBible(api_key, default_version_id)` | Server only. Supports `BOOK.INTRO`. The host must sanitize publisher HTML and handle required FUMS reporting. |
| [fetch.bible](../../openapi/fetch-bible/) | `BibleSource.FetchBible(usage, .None)` | Default `eng_bsb`. Set `FetchUsage` to describe the actual use. Honor edition restrictions. |
| [bible-api.com](../../openapi/bible-api/) | `BibleSource.BibleApi(.None)` | Default `web`. Plain text only. Preserves `verse_end` ranges and the Leningrad source warning. |

## What the app must do

Discovery, a successful request and a copyright notice do not grant permission. The library’s `get_passage` does not know your purpose. Call `get_usage` first and check the exact edition, use, sources and conditions. Stop if the evidence is missing or contradictory. Ask the provider or publisher named in the sources to resolve uncertainty. Missing optional credit alone does not revoke a grant. [Report guidance errors](https://github.com/cameronapak/bible-sdk/issues/new) without including keys or restricted content.

Keep wording, formatting, notes, attribution and links together. Honor reporting, expiry and earlier revocation, including copies outside the SDK. Clear the provider cache before rechecking changed rights. See [Scripture stewardship](../../docs/decisions/0006-scripture-stewardship.md). Never include real ESV text, responses, credentials, snapshots or logs in AI workflows.

## Verify the experiment

From this directory, run `blood check --frozen`, `blood lint --dead`, `blood test --release` and `blood build --release`. From the repository root, run `pnpm build` then `node experiments/blood-sdk/compare.mjs`. `--ts-only` exercises just the TypeScript fixtures.

The comparison checks normalized responses and requests against the TypeScript adapters and checks paths against OpenAPI. It normalizes expiry times, credential values, SDK version and request ordering. It does not establish full schema or live-service parity.

**Before production:** Blood is pre-alpha. A live host needs a reviewed TLS backend, credential handling, real provider verification, reporting and expiry enforcement. Retry, redirect and concurrent-request behavior differ from TypeScript, and language names cover only a subset of locales. This is a data experiment. It omits browser storage and installation IDs, HTML rendering, web components, audio, search and sharing. ESV is outside this revision’s five-provider baseline.
