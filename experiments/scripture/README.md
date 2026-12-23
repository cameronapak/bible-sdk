# Bible SDK in Blood

Both editions start with “Jesus wept.” Read the next verse to hear the difference. This standalone native CLI uses two offline samples, with no TypeScript, network access or app key. It isn't part of the npm package.

## Try it

Install [Blood 0.0.19](https://github.com/anomalyco/blood/releases/tag/v0.0.19) and its [platform prerequisites](https://github.com/anomalyco/blood/tree/v0.0.19#get-started). From the repository root:

```sh
cd experiments/scripture
blood check && blood lint && blood test --release
blood build --release
./scripture
./scripture asv JHN.11.35-36
./scripture web JHN.11.36
./scripture web JHN.11.37
```

The last command deliberately exits 1. Only `JHN.11.35`, `JHN.11.36` and `JHN.11.35-36` are in scope. Any other ID means “unavailable in this sample,” not that the verse doesn't exist. Unknown edition names exit 2. The CLI defaults to `web` and the two-verse passage.

The public-domain text and edition names come from bible-api.com: [World English Bible](https://bible-api.com/john%2011:35-36?translation=web) and [American Standard Version (1901)](https://bible-api.com/john%2011:35-36?translation=asv).

## What Blood checks

In [main.blood](main.blood), `passage` declares `needs { BibleSource }` and `fails { MissingVerse }`. Each CLI branch supplies a different [layer](https://github.com/anomalyco/blood/blob/v0.0.19/docs/guide/effects.md). Remove the `provide` around one `read(id)` call and `blood check` rejects it with `service_wiring`. The compiler checks that a source exists. The tests check the words and credit.

The last test wraps the ASV layer in `IncompleteDownload`. Verse 35 still works, but the range fails with the exact missing ID, `JHN.11.36`. No partial text or substitute translation escapes. This simulates a gap in a download, not a real download.

A future offline reader could give the download step network access and the reading step only a local edition. The same passage tests could then exercise a real edition file with a missing page. This experiment doesn't implement storage, HTTP, a general passage parser or a browser build.

Tested on Linux x86-64 with Clang 19 and LLD 19. Before LLD was installed, GNU ld rejected even Blood's starter in development mode with `__blood_heap_allocs: TLS definition ... mismatches non-TLS reference`. Release mode worked throughout. Blood is pre-alpha and its authors warn against production use of its unaudited TLS implementation.
