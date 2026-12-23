# BSB snapshot benchmarks

For an offline reader, build the index from the same structured Bible the reader opens. For a search-only widget, the prebuilt index opens much faster but cannot guarantee that a live passage still matches. A normalized scan avoids building posting lists, but retained about as much memory as the local index in this experiment.

## What ran

One Linux x86-64 orb, AO Lab BSB revision `1ea7df656ac8a768ab6a0d7ce55d915c434dd5f766028c36a8e4a4026997ca5b`, 31,086 verses. Each run checked the generated index against the prebuilt file and compared ordered passage IDs on 13 inputs, including misspellings, repeated words, missing verses and a common word. The scan keeps a vocabulary for corrections, normalizes each verse once and tests whole words without posting lists. Both structured modes keep the parsed source including notes and license. All use a map for verse lookup.

Median milliseconds, from decoded JSON string to usable engine (five opens), then per warm query (11 rotating batches after three warmups). Timings include ranking and sorting, exclude network, decompression, SDK schema/client overhead, result presentation and fetching passage text. These are engine comparisons, not app startup measurements.

| Runtime | Strategy | Open | love your enemies | love your enemeis | the |
| --- | --- | ---: | ---: | ---: | ---: |
| Chromium 159 | Prebuilt | 33 | 0.12 | 0.56 | 10.6 |
| | Local index | 245 | 0.12 | 0.57 | 10.6 |
| | Scan | 198 | 7.15 | 7.73 | 9.7 |
| | Prebuilt + Blood Wasm | 40 | 0.12 | 0.35 | 10.7 |
| Bun 1.5.0 | Prebuilt | 43 | 0.06 | 0.56 | 9.3 |
| | Local index | 377 | 0.06 | 0.51 | 7.6 |
| | Scan | 241 | 5.71 | 6.94 | 8.1 |
| | Prebuilt + Blood Wasm | 42 | 0.06 | 0.27 | 9.2 |
| Bun 1.5.0 AOT | Prebuilt | 24 | 0.05 | 0.63 | 10.0 |
| | Local index | 203 | 0.05 | 0.59 | 9.6 |
| | Scan | 122 | 4.05 | 4.88 | 7.0 |
| Node 26.15.1 | Prebuilt | 51 | 0.10 | 0.52 | 11.3 |
| | Local index | 321 | 0.10 | 0.52 | 11.1 |
| | Scan | 246 | 7.15 | 7.51 | 9.2 |
| | Prebuilt + Blood Wasm | 47 | 0.10 | 0.32 | 11.1 |

The common word `the` returned 23,594 rows. The typo returned four. Blood replaces only the dictionary scorer. In a separate paired Bun FFI run (31 alternating batches after five warmups), native Blood reduced `love your enemeis` from 0.42 to 0.25 ms and `jesys wept` from 0.33 to 0.21 ms. The standalone AOT harness includes Bun (73.2 MB); the 82,616-byte Blood shared library requires a host. They do different jobs. Wasm adds 19,323 bytes (6,849 gzip) and doesn't shrink the data.

| Mode | JSON bytes | Node gzip-9 bytes | Retained JS heap | Fresh open | Swap | Offline reopen |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Prebuilt | 2,255,111 | 755,309 | 8.1 MB | 44 ms | 66 ms | 54 ms |
| Local index | 7,606,296 | 1,670,152 | 20.2 MB | 257 ms | 309 ms | 370 ms |
| Scan | 7,606,296 | 1,670,152 | 20.3 MB | 188 ms | 312 ms | 277 ms |

Fresh open and approximate heap are medians of three fresh Chromium page loads per mode with input already resident, forced GC before and after. Heap excludes the input strings and isn't peak memory or process RSS. Storage numbers describe payloads, not IndexedDB disk usage. Swap and reopen are single observations including hashing, IndexedDB and engine preparation. No phone or low-memory device was measured.

## Update experiment

The test changes John 11:35 from “Jesus wept.” to “Jesus cried.” **only in a synthetic fixture**, keeping the upstream label identical. Each mode checks the exact asset digest against an expected value supplied by the harness. Old bytes, a truncated download and an aborted IndexedDB write must all leave the original searchable. One completed transaction replaces a single stored JSON resource. A previously opened reader keeps its snapshot. The new reader must lose the old hit and gain the new one. The structured modes also check the actual verse content. The prebuilt mode cannot check a live passage.

After reload, the harness module was loaded, Chromium networking disabled and a failed fetch confirmed before reopening all three snapshots from IndexedDB. This proves offline data recovery, not offline delivery of the app shell. No index is persisted separately for the structured modes. This experiment assumes a trusted expected digest; it doesn't implement manifest distribution, update scheduling, competing writers, or cross-tab invalidation. Never use the modified fixture as Scripture.

## Reproduce

From this directory, first build both Blood targets and download `.blood/bsb.json` using [the setup instructions](README.md). Use Bun 1.5.0 and Node 26. Run the measurements sequentially.

```sh
mkdir -p .blood/lab
cp .blood/bsb.json .blood/lab/full.json
cp .blood/search.wasm .blood/lab/
node ../../scripts/build-bsb-index.mjs .blood/lab/full.json .blood/lab/index.json
set -- .blood/lab/full.json .blood/lab/index.json
node bench.mjs "$@" .blood/search.wasm
bun bench.mjs "$@" .blood/search.wasm
bun native-rank.mjs "$2"
bun build bench.mjs --compile --aot --outfile=.blood/bench-aot
.blood/bench-aot "$@"
bun build browser-bench.mjs --target=browser --outfile=.blood/lab/browser.js
python3 -m http.server 5241 --bind 127.0.0.1 --directory .blood/lab
```

Open `http://localhost:5241` in a disposable Chromium profile. In the console:

```js
const lab = await import('/browser.js')
const inputs = await lab.load()
console.table(lab.run(inputs).times)
console.log(await lab.updates(inputs))
```

Reload, import `lab` again without loading inputs, switch DevTools to Offline, then run `await lab.reopen()`. For heap measurements launch Chromium with `--js-flags=--expose-gc --enable-precise-memory-info`. On a fresh page per mode, import `lab`, load `inputs` online and call `lab.memory('local', inputs)` (also `prebuilt`, `scan`).
