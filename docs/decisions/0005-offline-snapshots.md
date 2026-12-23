# 0005. Read and search one installed Bible snapshot

Status: experimental. This is a Bible SDK proposal, not an AO Lab API or an agreement with a publisher.

A corrected word can disappear between searching yesterday’s index and opening today’s passage. For offline reading, derive an inverted index from the exact structured books the reader installed. A **snapshot** pins one translation revision and a selection of books. A **generation** identifies one local commit, even if only the selection changed. Give the reader no download fallback. Replace it after a successful change and discard old results. An existing reader keeps its original generation until the application releases it.

## Snapshot format 1

An independent producer can serve two kinds of static files. No search endpoint or specific implementation language is required.

1. `catalog.json` is UTF-8 JSON with integer `format: 1`, `revision` equal to the upstream translation’s `sha256`, the original `translation` object and an ordered `books` array. Copy `id`, `name`, `order`, `numberOfChapters` and `totalNumberOfVerses` from each book. Add `bytes` (compressed length) and `hash` (lowercase hex SHA-256 of the exact compressed file). IDs and hashes must be unique. Order increases but need not be consecutive. Counts must match the edition. The catalog defines membership, including books outside a 66-book list.
2. Each sibling `<hash>.gz` is one gzip stream containing the UTF-8 JSON of that book from [AO Lab’s structured complete edition](https://bible.helloao.org/api/BSB/complete.json), including chapter content, style runs, footnotes and numbering gaps. Serve as binary without HTTP `Content-Encoding: gzip`. Publish new files before replacing the catalog. Retain older files while clients might still use older catalogs. A different compressor may change bytes and cause a fresh download.

The [generator](../../scripts/build-bsb-library.mjs) and [validators](../../src/offline-library.ts) define the executable profile. Trust the catalog publisher over HTTPS. File hashes detect corruption relative to that catalog. Neither the upstream revision label nor the hashes authenticate the publisher or prevent rollback.

## One commit protects the previous library

Fetch the latest catalog on explicit check, install or update. Combine requested and installed IDs, reuse matching compressed files by ID and hash, then verify and decode the selected books in order. Reject changed permissions, missing installed IDs, invalid counts, broken notes, or failed downloads. Compare the stored generation before replacing the entire compressed record in one IndexedDB transaction. A competing commit invalidates a stale writer. Cancellation before commit preserves the previous generation. A removal needs no network. To recover corrupt storage, explicitly remove all and reinstall.

This saves transfer bytes, not local writes. A full update can hold both generations in memory and rewrite the whole record. Revalidate stored bytes and rebuild the index in a worker when opening. Do not cache a second persistent index. The [measurements](../../experiments/concordance/snapshots.md) compare startup, heap and query costs with a scan and a separate search-only index. The latter remains useful when opening live text is acceptable. Blood Wasm is an optional comparison in the playground. Both use the same word boundaries, verse IDs and structured source.

## Rights and privacy bound the experiment

Only the reviewed English [Berean Standard Bible](https://berean.bible/terms.htm) public-domain profile is accepted. Preserve the translation and [Free Use Bible API](https://bible.helloao.org/docs/terms.html) credit. Check the source and permissions again before distributing files. Changing an ID or public-domain flag is not a rights review. Another edition needs its own review of download, storage, indexing, redistribution, attribution, updates and revocation, plus tests for tokenization and versification.

The host sees downloads, checks and IP addresses. IndexedDB is readable by same-origin scripts. It can be cleared or evicted. Local reads and searches make no network requests. This does not control analytics, external links, or explicitly opting into a remote calendar with `calendarSource: 'ao-lab'`. Do not log searches or references. Cache the host app separately. An offline device cannot know a newer revision exists.
