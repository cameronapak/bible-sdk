# Seekable Scripture with ordinary ZIP

Use 16 chapters per entry for the next offline BSB trial. This costs 146,989 bytes over one gzip file. Each random lookup inflates at most 170,674 bytes in this edition. Four chapters is a better candidate for a smaller buffer. Neither setting is a universal requirement.

## Existing formats answer different questions

- [Scripture Burrito](https://docs.burrito.bible/en/latest/flavors/scripture_text_flavor.html) describes editions, scope, USFM, USX or USJ text ingredients and optional resources such as versification data. Keep that interchange model and the original files where available. AO Lab chapter JSON is not USJ. This experiment does not claim Burrito compatibility.
- [CrossWire SWORD](https://crosswire.org/sword/develop/swordmodule/) already indexes compressed blocks by book, chapter or verse. That tradeoff motivated these tests. An actual SWORD module would need compatible markup, indexes and versification. No SWORD reader can be assumed to open this archive.
- [SQLite Bible downloads](https://www.biblesupersearch.com/bible-downloads) and [existing converters](https://github.com/schierlm/BibleMultiConverter) are options for apps with a database engine. ZIP lets browsers use a local File and native DEFLATE without adding a database runtime. We measured ZIP layouts, not a head-to-head comparison with SQLite or SWORD.

## The ZIP directory is the index

The writer takes a trusted, validated rich reading export. It streams one book at a time in fixed chapter groups, never crossing a book. A standard ZIP entry named `16/REV.2` holds Revelation chapters 17–22. The group is `ceil(chapter / width)`; 9999 means one book. Each entry repeats the source, revision, language, direction, rights and book name, then the original chapter objects. Scope `fragment` and local counts distinguish the block from a complete edition. No assumed book order, custom binary offsets or numeric cross-edition joins.

TypeScript uses zip.js with native decompression on a file-backed Blob. Blood calculates the entry name and reads the result through a small C adapter to libzip. Both validate and scan only that entry after opening the ZIP directory. A query returns a whole chapter, not a rendered verse. This requires seekable storage, not a one-way pipe. It does not demonstrate HTTP range delivery. Remote range requests could reveal reading activity.

## Measurements on one Linux x86-64 orb

| Group | BSB ZIP bytes | Median compressed entry¹ | Largest inflated entry | Blood ms/chapter | Node ms/chapter | Offline Chromium median / p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 2,664,871 | 2,066 | 28,535 | 0.080 | 2.681 | 2.1 / 3.2 |
| 4 | 2,032,089 | 6,528 | 56,519 | 0.186 | 3.055 | 2.3 / 2.9 |
| 16 | 1,788,298 | 20,518 | 170,674 | 0.538 | 5.032 | 3.7 / 5.9 |
| Book | 1,727,185 | 50,199 | 516,313 | 1.376 | 10.269 | 6.7 / 14.8 |

¹ Weighted by chapter, excluding directory and ZIP headers. Each CLI number is the median time of five fresh 128-request batches divided by 128, including startup and JSON output to `/dev/null`. Same shuffled chapter sequence, no decompressed block cache. Chromium measured 128 individual lookups after opening each local file and reading Revelation 22 with networking disabled, excluding UI. A second 16-chapter run measured 3.9 / 6.4 ms. The first requested 80,705 bytes via Blob slices to open and read Revelation 22, then averaged 19,806 bytes per lookup. Slice lengths are not physical disk reads.

| Fresh process to Revelation 22 | Median ms | Median peak RSS MiB |
| --- | ---: | ---: |
| Sequential gzip, Blood via Python | 98.35 | 26.77 |
| ZIP 16, native Blood | 3.65 | 4.41 |
| Sequential gzip, Node | 309.74 | 98.88 |
| ZIP 16, Node | 121.58 | 80.94 |

Seven launches each, OS caches not flushed. GNU time reports process peak, not aggregate memory of simultaneous children. The native gzip path also starts Python; the ZIP path uses libzip directly. The Node CLI loads TypeScript and zip.js. Blood forwards nested chapter JSON after checking it, while TypeScript materializes the object and reserializes it. These are application measurements, not language speed ratios or microcontroller requirements. File sizes exclude the engines, AI and full-text indexes.

## Reproduce

Follow [the setup](README.md) to generate `.blood/bsb.pchapter.gz` and optionally `.blood/joel.pchapter.gz`. From this directory with GNU time installed:

```sh
npm install --prefix .. --no-save --package-lock=false --ignore-scripts @zip.js/zip.js@2.28.0
python3 -Bu bench.py
node seek.ts .blood/bsb.16.zip GEN.1 PSA.119 REV.22
.blood/portable --zip .blood/bsb.16.zip GEN.1 PSA.119 REV.22
```

The benchmark checks all 1,189 BSB chapters against the sequential source for each layout and compares the two outputs byte for byte. It also checks Hebrew Joel when supplied. Corrupting a Genesis entry must fail for Genesis but leave Revelation readable. This tests isolation, not authenticity. A missing entry can still look like an absent chapter. Before accepting untrusted files, require separately trusted edition metadata, coverage, bounded decompression and per-block verification. The ZIP directory, CRC and self-reported credits cannot establish those properties.
