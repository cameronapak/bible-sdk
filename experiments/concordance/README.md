# Offline concordance

Search AO Lab's Berean Standard Bible (BSB) without sending queries to a server. This demo and the experimental SDK plugin share the generator and lookup logic. Blood ranks typos here. The SDK uses TypeScript and has no dependency on Blood or Wasm.

See [snapshot benchmarks](snapshots.md) for three search strategies, Bun 1.5 AOT, native Blood, Chromium and interrupted translation updates.

## Run on Linux x86-64

Use [Blood 0.0.19](https://github.com/anomalyco/blood/releases/tag/v0.0.19), Clang and LLD 19, Python 3, Node 26 and the repository's installed dependencies. Put `blood`, `clang` and `wasm-ld` on PATH, or set `BLOOD_WASM_LD` to the absolute path of `wasm-ld-19`.

```sh
cd experiments/concordance
blood check && blood lint && blood test --release
blood build concordance --release --emit cdylib --emit-header .blood/search.h -o .blood/search.so
blood build concordance --release --target wasm32-unknown-unknown --emit cdylib -o .blood/search.wasm
curl -fsSL https://bible.helloao.org/api/BSB/complete.json -o .blood/bsb.json
node build.mjs .blood/bsb.json
node fuzzy.mjs
# Optional: native smoke test and the original World English Bible benchmark
curl -fsSL https://api.getbible.net/v2/web.json -o .blood/web.json
python3 native.py .blood/web.json
node compare.ts .blood/web.json
```

Open `.blood/reader.html` offline. Compare `jesys wept` with the checkbox on and off. Try `love your enemeis`, `john 3:16` and `JHN.3.16`. The browser loads the file into memory once. The WebAssembly module has no host imports.

`fuzzy.mjs` compares every score across 14,183 words and 11 inputs. It times eight typo queries over 31 alternating batches after five warmups. One Linux run took 0.30 ms per term in TypeScript and 0.19 ms in Blood Wasm. The difference covers ranking alone, not parsing the file or combining results.

## How the index works

The build generates two gzip JSON files from AO Lab's public-domain BSB. Both record the edition, AO Lab revision, attribution, book names, USFM verse IDs, word counts and an inverted index. Each word points to a list of gaps between zero-based verse positions, starting at zero. For example `[2,3,1]` means rows 2, 5 and 6. Only `BSB.offline.json.gz` includes parallel plain verse text. It omits notes, headings and styling. The native test opens this same file and scores words through the C interface.

The English tokenizer lowercases ASCII words and digits. Every distinct query word must match in the same verse, in any order. Known words stay exact. For unknown alphabetic words of at least three letters, Blood scores each dictionary word within one edit: adjacent QWERTY keys first, then transpositions, insertions/deletions and other substitutions. The host sums the best score per term, then prefers shorter verses and finally Bible order. A real-word typo like `went` for `wept` stays `went`. This is not phrase, prefix or multilingual search.

## A static option for [AO Lab #180](https://github.com/HelloAOLab/bible-api/issues/180)

An app could generate and host the 755,309-byte `BSB.index.json.gz` today. Load on first search, cache by translation revision and fetch chapter JSON only when a reader opens a hit. `love your enemeis` produced four references across three chapters. The chapter endpoints returned the matching revision and all four hits. The 1,967,145-byte offline variant trades a larger download for no subsequent requests. These are compressed file sizes, not RAM use.

This avoids server-side query execution but still costs builds, storage and bandwidth. For 10,000 cold downloads the index alone transfers about 7.55 GB. A hosted endpoint could be cheaper for occasional searches. Measure repeat usage and cache misses before choosing. Index generation needs language-specific tokenization and redistribution rights for each edition. No change to AO Lab's API is required.

## Original literal scan benchmark

The separate World English Bible benchmark uses 31,095 rows from GetBible and a reusable byte per verse. It measures case-sensitive substring scans without the BSB index or fuzzy matching.

Both hosts check nine queries against independent substring searches, comparing every flag and count. The native test also sends `love` through 1,013 verse-aligned chunks of at most 4 KiB and compares every flag to the full scan. Python holds the full dataset for verification. This tests the calling convention for a small reader, not a microcontroller's total RAM usage.

The benchmark times six queries per batch, discards five warmups and reports the median of 31 batch averages. Node rotates engine order. The TypeScript baseline uses `String.includes` and the Effect variant wraps one whole scan with `Effect.sync` and `runSync`. Timings include the host call but exclude downloading, parsing, initial copying, rendering and startup. This measures a search loop, not the SDK or the overall cost of Effect.

| Engine | ms per query, one Linux run |
| --- | ---: |
| Blood native via Python | 1.87 |
| Blood WebAssembly via Node | 2.71 |
| TypeScript via Node | 2.80 |
| TypeScript with Effect 4.2.1 | 2.83 |

With both exports the module is 19,323 bytes (6,849 gzipped) and reserves 5,177,344 bytes of linear memory in this scan benchmark. Memory stayed the same size over 225 calls. That excludes the host's copy of the verses and does not prove zero allocations. The native shared library is 82,616 bytes, excluding the host and system libraries.

Keep TypeScript and Effect for browser features, data providers, retries and resource management. The small timing difference here doesn't justify another compiler for a browser alone. Blood becomes interesting when a native app and a browser need the same search semantics without embedding a JavaScript engine in the native app. Blood is pre-alpha. Mobile linking, real flash storage, bare-metal targets and battery use remain untested.
