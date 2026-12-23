# Two readers, one file

The TypeScript and native Blood command-line readers independently decode the same files. They return data for an application to display. They do not call a Bible API or each other. This is a trusted-fixture experiment, separate from the SDK and the installed browser preview.

## Try the offline kit

From the extracted `readers` directory, use Node 26 or the Linux x86-64 Blood executable with libzip.so.5 (Debian `libzip5`). Python 3 is only needed for the older native gzip path. The `.blood` directory holds the samples. No npm install is needed for the kit's bundled `seek.mjs`.

Jump straight to the last chapter, then read Hebrew Joel 4. Both commands in each pair print the same records. See [streaming measurements and format choices](streaming.md).

```sh
node seek.mjs .blood/bsb.16.zip REV.22
.blood/portable --zip .blood/bsb.16.zip REV.22
node seek.mjs .blood/joel.16.zip JOL.4
.blood/portable --zip .blood/joel.16.zip JOL.4
```

For the original sequential files:

```sh
node read.ts JHN.3.16 < .blood/bsb.pbible.gz
python3 native.py JHN.3.16 < .blood/bsb.pbible.gz
node read.ts GEN.1 < .blood/bsb.pchapter.gz
python3 native.py JOL.4 < .blood/joel.pchapter.gz
```

Omit the ID to scan the entire file. Output is JSON lines: header, rights, then each matching book and its `[firstID, lastVerse, text]` or `[chapterID, 0, chapterObject]` records. Zero here marks chapter output, never verse zero. Exit 1 means unavailable (try `JHN.5.4`), 2 means rejected input. Keep the credit and changes with displayed Scripture. Never interpret text as markup.

To compare every output byte on Linux with Bash:

```sh
for file in .blood/*.gz; do
  node read.ts < "$file" > ts.out || exit 1
  python3 native.py < "$file" > blood.out || exit 1
  cmp ts.out blood.out && echo "Matched $file" || exit 1
done
```

The executable also accepts raw bytes directly: `.blood/portable TOB.1.7 < example.pbible` in the kit. The synthetic Arabic example resolves a whole 6–7 bridge. Python only checks and removes gzip framing. Blood handles UTF-8, record parsing, book boundaries, counts, ordering, bridge resolution and chapter selection. TypeScript uses Web Streams, `DecompressionStream`, `TextDecoder` and `JSON.parse` with source context.

## Keep the chapter together

The [plain draft](../portable-bible.md) is a compact verse export. For the second experiment, replace the header tag with `pchapter`, count chapters instead of verses and use `["chapter", number, chapterObject]` in increasing order. The nested object is the original AO Lab `chapter`, including `number`, ordered `content` and `footnotes`. This separate format permits nested objects. Each line still has to fit in 64 KiB. A larger chapter needs another design, never truncation. No audio, navigation metadata, AI, topic index or search software is included in the data sizes.

| AO Lab source | gzip bytes | Compared to source |
| --- | ---: | --- |
| Berean Standard Bible, plain | 1,346,134 | 31,086 SDK plain-text verses |
| Berean Standard Bible, structured | 1,641,309 | All 1,189 chapter objects |
| Westminster Leningrad Codex, Joel | 6,201 | All 4 Hebrew chapter objects |

The BSB chapter objects retain 4,854 footnotes, 3,090 block headings, 13,639 block breaks, five Hebrew subtitles, poetry indentation, inline breaks, descriptive runs and words-of-Jesus markers. This proves preservation of the supplied data, not visual equivalence to a printed Bible or fidelity to material missing upstream. A reader should derive searchable text from this one source rather than install two copies.

Joel has 73 verses in both editions. The BSB groups them as 20/32/21; the Hebrew groups them as 20/27/5/21. Compare BSB 2:28 with Hebrew 3:1, then BSB 3:1 with Hebrew 4:1. A lookup for chapter 4 succeeds only in Hebrew. Keep references scoped to the specific file. The synthetic `1a`/`1b` fixture preserves alternate labels inside the chapter; neither reader computes mappings or indexes those labels. Use reviewed mappings for cross-edition discovery.

## Rebuild and check against the source

In the repository, install the usual project dependencies. From `experiments/tiny-search/topics/readers` with Blood 0.0.19, Clang 19 on PATH as `clang`, libzip development headers, Node 26 and Python 3:

```sh
blood check && blood lint && blood test --release
blood build --release -o .blood/portable
node check.mjs
# Optional: download the four public-domain Hebrew chapters, then repeat offline.
for n in 1 2 3 4; do
  curl -fsSL --compressed "https://bible.helloao.org/api/heb_wlc/JOL/$n.json" -o ".blood/joel-$n.json"
done
node check.mjs .blood
```

The repository test generates the files from the SDK's structured BSB fixture and optionally the four responses. It compares decoded output to the source and exercises missing verses, RTL, escaped characters, malformed records and corrupt gzip. It also checks that a bad later record suppresses an earlier match. The kit contains the generated samples; only the repository test needs the SDK.

Both programs buffer the sequential file or the selected ZIP block. Neither is a full conformance validator, installer or untrusted-file importer. They assume producer-generated metadata, do not authenticate artifact IDs or check URI and language syntax, and do not fully validate nested content, note links, duplicate JSON keys or every permitted whitespace variation. Blood checks for the presence of the chapter fields and passes their nested JSON through. TypeScript also checks the array types. No `.ptopics` attachment or cross-edition inference. Use the original publishing sources for archival work.
