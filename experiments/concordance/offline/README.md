# Offline reader lab

From `experiments/concordance`, follow the [Blood build instructions](../README.md) to build `.blood/search.wasm` and download the structured `.blood/bsb.json`. Then run:

```sh
node offline/build.mjs .blood/bsb.json
bun build offline/worker.mjs --target browser --outfile .blood/offline/worker.js
python3 -m http.server 5280 --bind 127.0.0.1 --directory .blood/offline
```

Use a dedicated localhost origin or HTTPS site. Serve `.gz` files as raw bytes without Content-Encoding. The service worker caches the shell including Wasm and the catalog, not Scripture. Use a fresh origin or clear the test site's data after rebuilding: this prototype pins the shell and does not check for new releases.

Download John, wait for “Ready offline”, disable networking, reload and try `jesys wept`. Open the result to read John 11:35. Reconnect, choose Full Bible in Offline library and replace the download. Try `love your enemeis` offline. Switching engines rebuilds the index from the stored resource. The default on reload is TypeScript.

The catalog follows the source's book order and chapter numbers. The lab accepts only public-domain English BSB and stores one selected resource in IndexedDB. The resource hash identifies the exact compressed file; the upstream translation label is shared across subsets. The reader presents verse text, headings and chapter notes, not a reproduction of publisher typography. Browser storage can be evicted.

The build compares every delta list in every book and the complete Bible. For John and the full Bible it compares ranked results and reports median preparation time for 11 alternating pairs after two warmups. Timings start with parsed data and compiled Wasm, and end with searchable references. They include shared JS parsing of verse content, normalization and rebuilding JS posting lists from Blood output. Blood handles dictionary collisions, duplicate words, verse deltas and typo ranking. The 32,768-slot table is sized for the tested BSB vocabulary. This is an experiment outside the published SDK.
