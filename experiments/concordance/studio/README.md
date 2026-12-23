# Offline playground

From the repository root with dependencies installed and Node 26, use a dedicated local origin. The service worker controls `/` on that origin.

```sh
mkdir -p experiments/concordance/.blood
curl -fsSL https://bible.helloao.org/api/BSB/complete.json -o experiments/concordance/.blood/bsb.json
node experiments/concordance/studio/build.mjs experiments/concordance/.blood/bsb.json
python3 -m http.server 5290 --bind 127.0.0.1 --directory experiments/concordance/.blood/studio
```

Open `http://localhost:5290/`. Choose **Install full Bible**, wait for **Ready offline**, disconnect and reload. Type `love your enemies` without pressing Enter. Change `enemies` to `enemeis` and switch on **Allow typos**. Open Matthew 5:44. Try John 5:4, where the BSB skips a verse number, and John 3:16 for a note. The Proposal pane explains the architecture, [measurements](../snapshots.md) and an optional AO Lab pilot. The Code pane shows how to use the experimental package built from this checkout.

Choose **Passage** to browse the BSB catalog with the SDK passage input. Type `Rom`, pick Romans, then choose a chapter or type `8:28–30`. Choosing a passage opens it immediately. Uninstalled books prompt for a download. In **Search**, enter a reference such as `Jn 3:16` to preview the verse and jump to it, or keep typing keywords for live search.

Open Genesis 1, hover over or tap **beginning**, then choose **Search “beginning”**. With a keyboard, tab into the passage, move between words with ← and →, then press Enter. Results count verses containing that English word across installed books, regardless of case.

For **Compare with Blood**, [compile the Wasm module](../README.md) and pass its path as the second argument after the JSON file to `build.mjs`. To reproduce the smaller module, use `wasmshake shake search.wasm -o reader.wasm --exports=memory,__wasm_call_ctors,blood_alloc,index_words,rank_words --opt` and pass `reader.wasm` instead. The comparison needs the optional file online. It checks the complete posting lists for equality before reporting a single build per engine. It includes shared parsing, tokenization and the Wasm boundary. It is not a statistical benchmark.

To test updates, run `node scripts/build-bsb-library.mjs NEW-SOURCE.json experiments/concordance/.blood/studio` with a reviewed newer complete edition. Choose **Check for updates**, then **Update installed**. Inspect network requests for the catalog and changed books. See [snapshot format 1](../../../docs/decisions/0005-offline-snapshots.md) for hosting, consistency and permission limits.
