# Offline playground

[Open the reader](https://bible-sdk.com/offline/) · [Whitepaper and tester walkthrough](https://bible-sdk.com/docs/offline-search/) · [Benchmark method](../snapshots.md)

From the repository root with dependencies installed and Node 24 or newer:

```sh
pnpm build:site
python3 -m http.server 5290 --bind 127.0.0.1 --directory dist-site
```

Open `http://localhost:5290/offline/`. The service worker controls only `/offline/`. Use HTTPS outside localhost and serve `.gz` files as raw bytes without `Content-Encoding`. After installing, wait for **Ready offline**, disconnect and reload. Try John 5:3–5 for a skipped verse number and John 3:16 for a note. Tab into the passage, use ← and → to choose a word and press Enter to search it.

## Reproduce the inputs

The site build uses a pinned public-domain [BSB](https://berean.bible/terms.htm) from [AO Lab](https://bible.helloao.org/api/BSB/complete.json), compressed with `gzip -9nc complete.json > experiments/concordance/studio/bsb.json.gz`. Check the [catalog](https://bible-sdk.com/offline/catalog.json) revision against the [benchmark](../snapshots.md) before comparing results. The upstream URL can change. Review rights, counts, sample text and measurements before replacing the snapshot.

To simulate an update locally, run `node scripts/build-bsb-library.mjs NEW-SOURCE.json dist-site/offline` with a reviewed newer complete edition. Choose **Inspect → Downloads → Check for updates**, then **Update installed**. Only changed books should transfer. See [snapshot format 1](../../../docs/decisions/0005-offline-snapshots.md).

To regenerate the optional comparison module, [compile Blood](../README.md) and run `wasmshake shake .blood/search.wasm -o studio/reader.wasm --exports=memory,__wasm_call_ctors,blood_alloc,index_words --opt` with WasmShake 0.10.2 from `experiments/concordance`. Keep the [Blood license](BLOOD-LICENSE.txt) with the binary. **Compare with Blood** checks all posting lists after one build per engine. It includes shared parsing, tokenization and the Wasm boundary, excluding download and compilation. Neither the module nor Scripture ships in the npm package.
