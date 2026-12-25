# Native BSB search

The offline Linux x86-64 trial kit includes the search executable, one BSB ZIP and two Q3 model files. Extract it, then run these commands from the extracted directory. Debian 13 runtime packages include `libzip5`, `libssl3t64`, `zlib1g` and `libstdc++6`. No Node, Python, Blood compiler, server or API key is needed to search.

```sh
./bsb-search . 'I feel alone' 'love your enemies' 'forgivness' 'John 5:3–5'
```

Pass one quoted argument per query, up to 256 bytes each. Quotes protect spaces, not privacy: shell history and local process listings can contain arguments. Use synthetic examples on shared computers. The CLI prints up to eight passages per query on stdout. On stderr, `open` is milliseconds from inside main to ready. `query` gives ranking time and then elapsed time including extraction and output. The second number includes the first.

## Two readers share the same Scripture

Blood 0.0.19 compiles to native static libraries. `search.blood` filters the rarest term's candidate list, scores verses with BM25, prefers exact phrases and merges overlapping topic links. `lib.blood` pools WordPiece vectors and scores 3,144 titles. The existing concordance kernel ranks QWERTY edits. The C++20 CLI verifies the three pinned files, indexes word positions by verse, tokenizes, handles score thresholds and formats Scripture. The application is not pure Blood. A separate Blood reading CLI can still return the original chapter JSON.

The model suggests topics, never text. A weak or ambiguous match can print topic names without passages. The CLI supports English book names followed by chapter:verse and same-chapter ranges, not all of the browser parser's aliases or cross-chapter syntax. It prints only the leading spelling correction. There is no interactive browsing, installation manager or automatic updater. Rebuild from a trusted preview to pin another release. The digest verifies bytes, not the publisher.

## Reproduce from source

First build the Q3 preview described in the parent README. From `experiments/tiny-search`, with Blood and Clang on PATH, install `g++`, `jq`, `libssl-dev`, `libzip-dev`, `rapidjson-dev` and `zlib1g-dev`. Use a trusted, locally generated preview, since the builder embeds its manifest digests.

The extracted kit already has the data. To rebuild just the binary there, run `sh topics/native/build.sh ../..` from `src/tiny-search`. Use the builder shipped with that kit. The current builder requires a preview with both `stream.hash` and `stream.reader`, and checks the workbook, weights and vocabulary before compiling. Rebuild older previews from source to get those pins. The full comparison below needs the repository and its generated preview.

```sh
preview=../../dist/berean-preview
blood check && blood lint && blood test --release
sh topics/native/build.sh "$preview"
node topics/check-stream.mjs "$preview" dist/bsb-search
dist/bsb-search "$preview" 'I feel alone'
```

The comparison checks 100 first pages against the browser retrieval implementation, including ordering, selected topics, top correction, verse numbers and Scripture text. A separate full-edition run compared all 31,086 verses using 1,189 chapter ranges. Both passed. These are parity checks, not assessments of the relevance of the source material.

## Memory and speed on one Linux x86-64 VM

Both engines searched the same local files with half a CPU core and swap disabled. Ten runs each at 256 MiB used two passes over “I feel alone”, “John 3:16”, “For God so loved”, “forgivness”, “love your enemies” and “John 5:3–5”. Browser timings below use the offline reopen phase. Medians include the first query. The search timings cover the first page, not just scoring.

| 256 MiB limit | Ready | First AI result page | All queries median / p95 |
| --- | ---: | ---: | ---: |
| Native CLI | 92 ms | 1.37 ms | 0.73 / 2.12 ms |
| Chrome Headless Shell 159 | 582 ms | 138 ms | 11.95 / 120.7 ms |

Native starts with the files present and measures verification, decompression and indexing from inside the process. The driver advises Linux to evict the input files, but shared libraries can remain cached. The browser starts timing at navigation in a running process after dropping OS page caches. It includes the service worker, application and worker initialization. Browser searches run from input to DOM update, excluding paint. Native writes to a pipe. These numbers compare applications, not language speeds.

For the native sweep, use a disposable Linux cgroup v2 VM with GNU time, Python, sudo, and CPU and memory controllers available. The following intentionally probes limits where the kernel can kill the child. The driver compares every output byte with an unrestricted run.

```sh
python3 topics/native/bench.py dist/bsb-search "$preview" 256:10 64:1 32:1 24:10 18:10 17:10 16:1
```

Native passed ten launches at 17 MiB. Linux killed it at 16, 14 and 12 MiB. Peak process RSS was about 22.9 MiB even under the 17 MiB limit. Shared file pages can count in RSS while charged elsewhere. A cgroup is not an entire device. Allow at least 32 MiB for the CLI in further experiments, plus the OS and UI.

The browser trial used **Chrome Headless Shell** 159.0.8154.112, not Chrome's full application or a physical phone. It emulated 412 × 915 at 2.625×. Low-end mode, one renderer, no spare renderer, disabled extensions/GPU and V8 `--optimize-for-size` were launch settings, not features a website can request. The browser ran in an isolated test VM; do not disable browser sandboxing on a reader's device.

All ten fresh profiles installed, closed, reopened with the server stopped and returned the expected first references. No OOM kills, crashes or process losses were observed at 100 ms sampling. The slowest offline reopen was 689 ms and slowest first offline AI query was 255.3 ms. Sampled anonymous + kernel + shared memory peaked at 128.3 MiB during fresh runs and 117.1 MiB on reopen. This still exceeds the proposed 40 MiB growth budget over a blank shell. The smaller browser runtime made the largest difference. Full Chrome and an actual mobile device need separate qualification.

At 224, 192 and 160 MiB, one Shell cycle each completed. At 160 MiB reopening took 1.405 seconds and the first offline AI query took 599 ms. At 128 and 112 MiB, the fresh tests timed out at 90 seconds. These are probes, not stability runs. Full Chrome 159 with the new reader completed one 256 MiB cycle, but it took 4.693 seconds to reopen and 1.117 seconds for the first offline AI result. Two transient renderer IDs disappeared during fresh setup. That misses the test gate even without an OOM kill.

## Sources and licenses

Berean Standard Bible, public domain, via AO Lab's Free Use Bible API. Topic links come from the Berean Bible Index. The modified Potion base-8M model uses an English subset and 3-bit quantization. See the parent README for the wordfreq and BERT vocabulary inputs and licensing considerations before redistribution. The trial kit contains the Blood, RapidJSON and Potion notices. The SDK code uses MIT-0.
