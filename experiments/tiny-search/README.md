# Tiny search lab

This is an isolated benchmark, outside the SDK build. All seven rankings search the same 31,086 verses of the public-domain Berean Standard Bible from AO Lab. The text comes from the checked-in structured snapshot, revision `1ea7df656ac8a768ab6a0d7ce55d915c434dd5f766028c36a8e4a4026997ca5b`. No generated text or network inference.

## A small vocabulary helped the first result

| Ranking | First | Top 3 | Top 10 | Median ms | p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| JavaScript BM25 | 19 | 24 | 26 | 0.8 | 1.3 |
| MiniLM | 22 | 26 | 29 | 21.4 | 23.2 |
| BM25 + MiniLM | 22 | 26 | 30 | 36.2 | 42.4 |
| Blood BM25 | 19 | 24 | 26 | 0.4 | 0.5 |
| Blood BM25 + concepts | 22 | 24 | 26 | 0.3 | 0.4 |
| Blood Potion Q4 | 12 | 15 | 19 | 2.6 | 3.3 |
| Concepts + Potion Q4 | 15 | 21 | 26 | 17.0 | 20.7 |

Each column counts queries with a target in the first k results. [Cases](cases.mjs) lists six familiar phrases, twelve paraphrases and 24 prompts from the blind test. The first 18 use one target verse each. The others accept any verse in the listed passages. These are handpicked proxies, not independent reader ratings. The association groups were written with knowledge of the prompts. Other verses may be relevant, and a hit doesn't establish that the result is helpful in context.

Concepts moved three already-retrieved targets into first place. It didn't find additional targets in the top ten. The larger fusion found four more in total. All seven missed the specified targets for “How do I help without showing off?” Evaluate new prompts before adding more associations.

Chromium 159, Linux x86-64, offline after initialization. One warmup per engine, then three passes in rotating order (126 timings per engine). Includes tokenization, scoring and selection, excludes download, setup and rendering. Sub-millisecond differences are noisy. The JavaScript baseline traverses Maps; Blood uses packed postings and precomputed penalties. This measures implementations, not a language speedup. All 42 Blood BM25 top tens matched JavaScript. All 126 baseline top fives matched the original blind test. An independent NumPy and Hugging Face tokenizer check reproduced all 42 Potion top tens.

## What ships to the browser in the experiment

`tiny.mjs` builds postings, expands single words in 20 English groups at 35% weight, tokenizes, normalizes and selects results. `lib.blood` accumulates BM25 scores, unpacks and sums 64-dimensional token vectors, computes int8 dot products and combines complete rankings with reciprocal rank fusion (constant 60). Missing lexical matches receive no credit. Pass only `api, text` to `prepare` for model-free search. Use a fresh Wasm instance per snapshot, then discard it as a unit.

Gzip: 2,300 bytes Blood Wasm + 2,335 bytes JS, including the groups. The optional [Potion](https://huggingface.co/minishlab/potion-base-2M) table adds 794,701 bytes plus 74,854 bytes for 27,558 WordPiece entries. This is a modified English-only model with a per-token scale and two weights per byte. It builds verse vectors locally. Combined preparation took 429 ms in this run, so use a worker for interactive applications. These are download sizes, not RAM. Plain verse text and references add 1,296,027 bytes. The full [MiniLM](https://huggingface.co/Xenova/all-MiniLM-L6-v2) baseline instead loads about 28 MB of model, runtime, tokenizer and precomputed verse vectors beyond the text.

## Reproduce locally

From this directory with repository dependencies installed, Node 26, Blood 0.0.19, wasm-ld 19 and a Python virtual environment. Keep downloaded weights and runtime assets local. Review the upstream licenses and include notices before redistribution (Potion MIT, MiniLM Apache 2.0).

```sh
set -eu
mkdir -p dist/models/potion
blood check && blood test
BLOOD_WASM_LD=wasm-ld-19 blood build tiny --release --target wasm32-unknown-unknown --emit cdylib -o dist/full.wasm
npm install --prefix dist --no-save wasmshake@0.10.2 onnxruntime-web@1.31.1 @huggingface/tokenizers@0.3.0
dist/node_modules/.bin/wasmshake shake dist/full.wasm -o dist/tiny.wasm --exports=memory,blood_alloc,__wasm_call_ctors,accumulate,pool,dot,fuse --opt
cp dist/node_modules/onnxruntime-web/dist/ort.wasm.min.mjs dist/node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.{mjs,wasm} dist/
cp dist/node_modules/@huggingface/tokenizers/dist/tokenizers.min.mjs bench.mjs cases.mjs tiny.mjs dist/
node corpus.mjs dist/verses.json
python -m pip install numpy==2.5.5 tokenizers==0.22.2 onnxruntime==1.32.0 safetensors
for f in model.safetensors tokenizer.json; do
  curl -fsSL "https://huggingface.co/minishlab/potion-base-2M/resolve/389b9f64be5aa4ae7a6bc6fe95ef20ce485ae5da/$f" -o "dist/models/potion/$f"
done
python pack.py dist/models/potion dist
for f in onnx/model_quantized.onnx tokenizer.json tokenizer_config.json; do
  curl -fsSL "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/751bff37182d3f1213fa05d7196b954e230abad9/$f" -o "dist/${f##*/}"
done
python encode.py dist
python -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Open the server root in Chromium. Run `const lab = await import('./bench.mjs')` in DevTools, switch the network to offline, then run `const result = await lab.bench(); console.table(result.summary)`. Inspect `result.rows` for top tens and one-based target ranks (zero means absent). Rebuild vectors whenever the snapshot changes.

## Training a Scripture-specific reranker

After building `dist/tiny.wasm` and packing Potion, run `node train.mjs dist`. No MiniLM files, GPU or reader data are needed. `weights.json` contains the snapshot revision, feature names and two sets of coefficients. `evaluation.json` records target ranks (zero means missing), book split and gate decisions. Use the same snapshot, concept groups and Potion table when applying the weights.

The trainer takes an editorial heading as a query. A verse under it, up to the next heading or chapter end, is a presumed match. A retrieved verse outside the section is a presumed negative. These labels are noisy, especially for parallel passages. We exclude every fifth book starting at Genesis from both training queries and training candidates. At evaluation we search all 31,086 verses, skipping test headings whose lowercase titles also occurred in training. The holdout applies to our rankers; we don't know what Potion saw in pretraining.

Of 2,388 training headings, 1,310 supplied both kinds of examples for the lexical model (16,135 pairs), and 1,477 for the vector model (37,318 pairs). The trainer fits regularized pairwise logistic weights, starting at zero. The three-feature model uses the Concepts score relative to the best hit, the mean relative score of up to four nearby verses in the chapter and an exact phrase indicator. The five-feature model adds the frozen Potion similarities of the verse and its neighbors. These are small scoring models, not new word embeddings. Only the top ten Concepts and optionally top ten Potion candidates can reach the ranker.

| Ranking | 560 held-out headings: first / top 10 | 42 familiar prompts | 24 new prompts |
| --- | ---: | ---: | ---: |
| Concepts | 160 / 331 | 22 / 26 | 11 / 14 |
| Learned context | 170 / 331 | 18 / 26 | 9 / 14 |
| Learned with Potion | 170 / 347 | 21 / 27 | 10 / 16 |
| Preserve full phrase | 171 / 347 | 21 / 27 | 10 / 16 |
| Preserve all words | 174 / 343 | 21 / 27 | 10 / 16 |

Both gates preserve the whole Concepts list when the leading result qualifies. The first requires a contiguous phrase of two or more tokens. The second requires all distinct query words, with at least two. We added the latter after seeing the first results, so the heading scores for that variant are exploratory. Neither rule improved the first-hit count on the new prompts. Those prompts were written before evaluating either rule on them, with targets only in held-out books. They are still author-selected proxies, not reader votes. Six of eight new conversational questions missed their targets even in the top ten. A reranker cannot recover a passage neither source retrieved.
