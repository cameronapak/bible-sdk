# Open Scripture topic index

The Q3 preview opens a [seekable ZIP](readers/streaming.md) with search data. Q4 and direct imports use `berean-preview-1`. These experiments test tradeoffs for the [Portable Bible draft](portable-bible.md). Neither file picker implements that draft.

`pnpm build:site` builds both experiments without fetching Scripture or training a model. Serve `dist-site` over HTTPS or localhost. Start at `/docs/portable-search/`. The portable reader lives at `/portable-search/` and the independent keyword reader at `/offline/`. Install both, disconnect and reload each URL to check their separate service worker scopes.

`site-data` pins the Q3 ZIP, two compressed model files, Wasm, notices and metadata from the build below. When refreshing it, copy the complete `stream` entry from `releases.json` together with the corresponding ZIP and matching model files. Check the full generated preview with `check-stream.mjs` before replacing the set. Recheck the paper’s sizes and examples on every revision.

## Berean preview with local AI

Choose **Load Bible and topics → Install offline**. Wait for confirmation, disconnect, close the browser and reopen the same URL in the same profile. Try **John 5:3–5**, **For God so loved**, **forgivness** and **I feel alone** in the same field. Lookups preserve the edition’s numbering. Exact phrases take priority. A single unfamiliar word can trigger a labeled spelling correction. For other searches the worker checks that every word occurs before ranking the best ten verse matches. If nothing qualifies, try one of the individual words. Open **Related topics** under a passage to see which indexed ranges overlap it. These are editorial associations, not assertions about the reader.

Open **Try the blind comparison** before testing the sample searches to avoid recognizing the lists. Each round randomly assigns A and B to the first topic’s first three passages and the combined top three. The six editable prompts were chosen because the lists differ. Identical or incomplete pairs cannot be scored. Rate relevance and willingness to share separately. The reveal and optional JSON download include your prompts. Nothing is submitted or persisted by the app. This tests list preference, not how often the model finds an appropriate topic. Try fresh prompts too and record misses separately.

The build reads only the `Top` collection in the [Berean Bible Index](https://bereanbible.com/) ([terms](https://berean.bible/terms.htm)). It maps printed references to the matching AO Lab BSB snapshot. Spreadsheet row numbers are unreliable across editions. Format 2 keeps workbook order as `[title, [[firstID, lastID], ...]]` without scores. It joins consecutive verses within a cell, keeps gaps separate and reports missing endpoints in `excluded.json`. No OpenBible.info score file is used in this build.

The tested workbook has 3,146 titles and 24,026 passage links. Two pairs of title spellings collapse to 3,144 searchable topics. The plain Bible and links take 1,418,527 bytes. The rich ZIP takes 3,274,068 bytes including its 327-byte source credit, added after the timing trials. Add 240,122 bytes for the Q3 model and vocabulary. These sizes exclude the app shell and Blood runtime. They do not predict RAM usage.

Blood Wasm uses Potion to compare a query to titles only. At most three suggestions appear, with approximate cosine above 0.70 and a leading match of at least 0.78. Without word results, a lead score of 0.86 and margin of 0.05 opens combined passages automatically. Common English negations block automatic opening. These are experimental cutoffs, not probabilities. The model can miss context, suggest the opposite meaning or suppress helpful topics.

Each topic contributes at most one vote per candidate passage: its strongest overlapping link, discounted by title rank and position in the workbook. Sum the votes, keep the highest scoring original ranges and skip overlaps. Repetition across related titles is not independent evidence of pastoral fit. Select an individual topic to inspect its original order.

## Search without loading all the Scripture text

The Q3 build validates links against the snapshot and embeds the sorted titles once. It stores topic ranges, the dictionary and verse IDs in `search.json`, 64 signed bytes per title in `titles.i8` and little-endian word IDs in `tokens.u16` (zero ends a verse). The search worker builds typed posting lists in two passes. It checks phrases and all-word matches before returning the top ten. Exact multiword matches bypass AI. The first topic query initializes the Blood scorer against the stored vectors.

The browser downloads the complete ZIP once. It inflates four-chapter blocks locally as results need them, parses only the requested chapter and caches up to eight chapters. The archive retains AO Lab chapter objects, including headings and notes. Search results show numbered plain text. The [native Blood search experiment](native/README.md) uses the same ZIP and model without JavaScript.

In `releases.json`, `stream.hash` is the lowercase hex SHA-256 of the concatenated binary SHA-256 digests of consecutive 256 KiB ZIP slices, including the last short slice. Serve `<digest>.zip`. `stream.reader` is the SHA-256 of the comma-separated workbook, weights and vocabulary hashes, in that order. Older readers expect a bare string and reject this update rather than install incompatible vectors. This checks every byte before opening, even on restart. It does not do network range requests or verify publisher signatures. The index and Scripture activate together in one cache entry. Only the experimental reader persists this index. ADR 0005 still applies to the published SDK.

## Full Chromium baseline before the native comparison

Chromium 159 on Linux x86-64, mobile emulation at 412 × 915 CSS pixels, half a CPU core, no swap. The memory limit covers the entire browser. Each cycle started with a new profile, searched six queries twice, installed the Bible, closed Chromium, stopped the server, reopened the same profile and repeated the searches. Both starts used cold OS page caches. No forced garbage collection or screen capture. Each search had to return its expected first reference.

| Limit | Pixel ratio | Completed cycles | Offline search ready | First offline “I feel alone” |
| --- | ---: | ---: | ---: | ---: |
| 256 MiB | 2.625 | 2/3 | 0.70–5.05 s | 89–1,680 ms |
| 256 MiB | 1 | 3/3 | 4.70–5.42 s | 1,491–1,648 ms |
| 320 MiB | 2.625 | 2/2 | 1.40–1.71 s | 142–191 ms |

One high-density 256 MiB renderer died after four searches. The earlier full-text Q3 build died before search was ready in the baseline run. These small samples show feasibility, not a minimum hardware spec. At 1×, sampled anonymous, kernel and shared memory together peaked at 221–225 MiB on reopen, about 82–86 MiB above the initial blank tab. This exceeds the proposed 40 MiB growth budget. The kernel did not expose memory pressure telemetry. Some fresh starts lost transient process IDs, and the initial high-density runs lack complete PID traces. Do not count UI completion as a clean process-level pass.

Before claiming support, require ten consecutive cold cycles with no kills, crashes or unexplained process exits, a five-second reopen and a one-second first topic query. Test actual phones and updates separately. The search parity check compares 31,086 verses, 3,144 topic vectors and 94 queries against the previous implementation. It measures equivalence, not pastoral relevance.

## File compatibility and updates

Under **Manage offline Bible**, download the ZIP and use **Open Bible file** in the Q3 preview. The ZIP alone cannot identify the vocabulary. Full local builds also recognize their own `.json.gz` releases, including the exact earlier serialization without topic credit. For Q3/Q4 comparisons use builds with matching sources. Legacy JSON contains plain BSB text, references, credits, revision and ordered topic links. Downloads add the topic adaptation and license notice to older files without overwriting the installed copy.

An installed reader can import a recognized file offline, including its saved release while previewing another file. Opening a file previews it until you choose **Replace offline copy**. If the workbook or model changes, the installed ZIP keeps its compatible reader. After the new service worker activates, open `?upgrade=1` online to preview the latest reader, load its Bible, then choose **Replace offline copy**. Return to the original URL without replacing to keep reading the old edition. Browser eviction or clearing site data can remove the installation.

Use that same upgrade link for installations made before reader IDs. Their original reader stays in place even if the ZIP is unchanged. Saving requires Web Locks and a complete cached reader, including its scripts and notices. If another tab replaces the installation first, reload before trying again.

Use **Check for updates** online, then **Install update** to accept a different release. The reader fetches `releases.json` from its own host, never the reader’s query or a passage. The catalog maps `ao` and `berean` to separate SHA-256 digests of the uncompressed JSON. Publish each `<digest>.json.gz` before the catalog. Rebuild the reader to recognize the new files for offline imports. Only the current trusted hashes and saved copy are supported, not arbitrary historical files. This trusts the host, does not authenticate the publisher and cannot distinguish a rollback from a newer release. No automatic polling or incremental patches.

The browser bounds decompression, verifies the entire file, resolves links and prepares a new worker before replacing a single Cache Storage entry. Its headers hold the trusted hash and source. The service worker caches the shell and model separately. Use a dedicated HTTPS origin at `/` or localhost. A failed update leaves the previous snapshot available. To test, stage a changed file and catalog on a disposable origin, serve a truncated copy first, then restore the real bytes. Verify the installed release and topic count after an offline reload in each case.

## The compact model saves 72% of model bytes

| Measurement | Potion base-2M Q4 | Potion base-8M Q3 |
| --- | ---: | ---: |
| Model + vocabulary, gzip bytes | 869,791 | 240,122 |
| Vocabulary entries | 27,558 | 9,442 |
| 62 paraphrases, title hit at 1 / 3 / 10 | 12 / 14 / 20 | 12 / 14 / 23 |
| 25 held-out prompts, title hit at 1 / 3 / 10 | 18 / 20 / 20 | 19 / 20 / 20 |
| Chromium median / p95, ms | 7.1 / 13.9 | 7.0 / 13.2 |
| Bun 1.5 median / p95, ms | 6.83 / 11.69 | 6.38 / 10.71 |

One warmup pass and three measured passes over 87 prompts per model on Linux x86-64. Bun measures unified retrieval. Chromium 159 measures input handler through DOM update offline, excluding paint. Small timing differences are noisy. Title scores compare raw top tens to handpicked acceptable titles before the UI threshold.

After filtering, Q3 suggested topics for 8 of 62 paraphrases and 8 of 25 held-out prompts. Respectively 6 and 8 included a listed target. With the current thresholds each model automatically opened topics eight times. Two openings for Q4 and one for Q3 lacked a listed target. The compact model missed the target for “what happens when we die”. These are neither reader votes nor pastoral judgments. The compact vocabulary can silently ignore terms such as “coworker” or “paycheck”.

## Reproduce both builds

**Build from source files** uses byte-identical local mirrors of [Berean’s downloads](https://berean.bible/downloads.htm). Neither file returned a cross-origin permission header when tested. A separate worker verifies both hashes, skips 16 empty verse slots in the text, extracts the workbook’s general topics and recompiles every link against the text. It checks the resulting links against the compact build’s digest without downloading that index. The importer is specific to these two file revisions. It does not accept arbitrary spreadsheets. Revalidate the format and update the pinned hashes when the publisher changes either file. The book name mapping and pretrained model are still supplied. The source text has its own revision and credit because it differs from AO Lab’s rendered plain text.

From the repository root, use Node 26 and Python 3. Follow the [lab build](../README.md#reproduce-locally) through WasmShake and the Potion packing step only. Put the upstream MIT notice for the Potion model in `experiments/tiny-search/dist/POTION.txt`. Supply the official workbook locally. Use a separate output directory for each preview.

```sh
lab=experiments/tiny-search
node --test "$lab/topics/check.mjs"
curl -fsSLo "$lab/dist/bsb.txt" https://bereanbible.com/bsb.txt
curl -fsSLo "$lab/dist/bsb_topical_index.xlsx" https://bereanbible.com/bsb_topical_index.xlsx
# Omit the final argument to build only the compact mode.
node "$lab/topics/build.mjs" "$lab/dist/bsb_topical_index.xlsx" "$lab/dist/tiny.wasm" dist/berean-baseline "$lab/dist" "$lab/dist/bsb.txt"
python -m pip install wordfreq==3.1.1
src="$lab/dist/models/potion8"
mkdir -p "$src"
for f in model.safetensors tokenizer.json; do
  curl -fsSL "https://huggingface.co/minishlab/potion-base-8M/resolve/bf8b056651a2c21b8d2565580b8569da283cab23/$f" -o "$src/$f"
done
curl -fsSL https://huggingface.co/google-bert/bert-base-cased/resolve/main/vocab.txt -o "$src/vocab.txt"
python -B "$lab/topics/pack.py" "$src" "$lab/dist/bsb_topical_index.xlsx" "$lab/dist/q3"
cp "$lab/topics/site-data/POTION.txt" "$lab/dist/q3/"
node "$lab/topics/build.mjs" "$lab/dist/bsb_topical_index.xlsx" "$lab/dist/tiny.wasm" dist/berean-preview "$lab/dist/q3" "$lab/dist/bsb.txt"
node "$lab/topics/check-stream.mjs" dist/berean-preview
node "$lab/topics/bench.mjs" dist/berean-baseline dist/berean-preview
python -m http.server 8080 --bind 127.0.0.1 --directory dist/berean-preview
```

The packer uses [wordfreq](https://github.com/rspeer/wordfreq) for English frequency ordering and [BERT base cased](https://huggingface.co/google-bert/bert-base-cased) for capitalization hints during the build. It keeps 8,500 common words and available title tokens, projects the English embedding table to 64 dimensions and packs each row with a scale and 3-bit values. The browser expands those values into the existing Blood layout.

Keep the [model and data notices](site-data/POTION.txt) with the Q3 files. The original Potion model uses MIT. The adapted vocabulary and row selection use CC BY-SA 4.0. Attribute changes and keep adaptations of that selection under the same terms. No BERT files or wordfreq code ship. [Berean’s terms](https://berean.bible/terms.htm) cover the BSB and the index downloaded from BereanBible.com. [AO Lab permits redistribution](https://bible.helloao.org/docs/terms.html) subject to individual resource notices. Other editions and study aids need their own review.

## OpenBible.info preview without AI

Try **alone → Browse topics → feeling alone**. Open a chapter to check the context. Compare word results for **love your enemies** with the suggested topic, then go back. The same word results should return in the same order. Disconnect after loading to try both paths without a network. This experiment keeps data in the tab only. Reloading requires a connection.

The English topic directory matches words and prefixes in existing titles. It cannot interpret arbitrary questions. The same field searches verse words using Blood Wasm BM25. A short allowlist of whole searches can offer a button, never an automatic rerank. Neither path generates Bible text. This is a research preview, separate from the published SDK.

## Data and attribution

Topic labels, passage references and scores: [OpenBible.info Topical Bible](https://www.openbible.info/topics/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We converted OSIS endpoints to BSB IDs, removed links with missing endpoints and grouped by book. Retain the credit, license link and modification notice when sharing. No ESV text is included. Community votes reflect reader opinions. Some labels are sensitive, and the connections have not been individually reviewed.

The preview reads the public-domain [Berean Standard Bible](https://berean.bible/terms.htm) via [AO Lab Free Use Bible API](https://bible.helloao.org/docs/). The separate Scripture file is plain verse text for search and context, without the reader’s formatting or notes. The topic files contain no Scripture text.

The December 21, 2026 export produced 6,714 source titles and 71,425 links. Two ranges ended at absent BSB IDs (Luke 17:36 and 3 John 1:15). The directory combines punctuation variants such as “self-control” and “self control” into 6,702 choices. It sorts by descending score, then Scripture order and longest range for equal starts, skipping overlaps with already selected passages. These are presentation decisions. The files preserve the original titles and all accepted links.

## Read or update a snapshot

`topics.json` identifies the source date, SHA-256 of the unzipped export, format, BSB revision, attribution, and compressed file sizes and hashes. Fetch `all` (530,712 bytes) **or** selected `books` entries (John: 28,408 bytes). Each file is named `<hash>.gz`. Verify its compressed bytes against the trusted manifest, decompress gzip and parse UTF-8 JSON. Each entry is `[title, [[firstID, lastID, score], ...]]`. IDs are inclusive, for example `JHN.3.16`. A title can occur in several books. A single verse repeats the same endpoint. Scores range from 0 to 100.

Pass the manifest, a matching `{ revision, refs }` in Scripture order and the concatenated entries to `openTopics` in `topics.mjs`. Resolve the returned zero-based positions against that exact edition. Never reuse row positions across editions. The preview loads `all` and a separate `scripture` file (1,282,064 bytes). A topic-only distribution can omit that file if the consumer already has the matching text.

Rebuild on either source change. Inspect `excluded.json`, verify the new files, then publish the manifest last. Reuse unchanged files by hash. Keep the previous matching set until the new one is complete. The weekly URL changes; archive the original input to reproduce a particular release.

## Build from the repository root

Use Node 26 with repository dependencies installed. Only the preview requires the [Blood kernel](../README.md#reproduce-locally). Stop after the WasmShake command there. No embeddings, training data or Python model dependencies are required.

```sh
set -eu
mkdir -p dist/topic-input
curl -fsSL https://a.openbible.info/data/topic-scores.zip -o dist/topic-input/source.zip
unzip -p dist/topic-input/source.zip > dist/topic-input/scores.txt
node --test experiments/tiny-search/topics/check.mjs
node experiments/tiny-search/topics/generate.mjs dist/topic-input/scores.txt dist/topic-data
# Optional: generate the data again alongside the browser preview.
node experiments/tiny-search/topics/build.mjs dist/topic-input/scores.txt experiments/tiny-search/dist/tiny.wasm dist/topic-preview
python -m http.server 8080 --bind 127.0.0.1 --directory dist/topic-preview
```

Serve the preview at the origin root over HTTPS or localhost. Serve `.gz` as raw files without an HTTP `Content-Encoding: gzip` header. Hash checks detect mismatches, not an untrusted manifest. The page fetches static assets only; keep analytics, third-party scripts and query logging out of any host integration.
