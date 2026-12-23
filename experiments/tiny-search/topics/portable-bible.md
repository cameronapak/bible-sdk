# Portable Bible 0.1 · Experimental reading export

A ministry can hand someone one file containing a translation or selected whole books. A reader can open it without a network, account, model, canon registry or Bible SDK. An optional companion file carries editorial topics. A broken topic link must never make Scripture unreadable.

This is an open design draft under [MIT-0](../../../LICENSE.md), not an established standard. That license covers the specification and synthetic examples, not Bible text or study material. No media type is registered. The [current preview](README.md) reads its original `berean-preview-1` object, **not this draft**. Never rename one to the other or silently migrate installations.

## When this profile fits

Target: a reader that can scan lines from a file on local storage but has no publishing stack. Test the design against a real partner's device before recommending another format. Keep [Scripture Burrito](https://github.com/bible-technology/scripture-burrito) and [Scripture markup](https://docs.usfm.bible/usfm/3.1/) for interchange, publishing and preservation. Use [SDK snapshot format 1](../../../docs/decisions/0005-offline-snapshots.md) for rich AO Lab books and per-book updates.

This profile is deliberately lossy. It supports horizontal text, numeric verses and same-chapter verse bridges. It cannot carry lettered subverses, verse zero, cross-chapter bridges, notes, independent superscriptions or rich layout. Do not split, renumber, omit or silently fold unsupported Scripture units into neighbors. If the source cannot be faithfully represented as approved plain reading text, decline export. A plain-text edition may already merge headings into verses. Disclose that loss.

## File requirements

The two file types share framing. Accept raw `.pbible` and `.ptopics`, or the corresponding `.gz` files. Filenames are hints. Serve as `application/octet-stream` without HTTP content encoding. The integer `1` identifies this experimental wire revision, unrelated to SDK snapshot format 1. An incompatible revision needs another number.

- If the first two bytes are `1f 8b`, require one RFC 1952 gzip member. Ignore optional filename and comment. Validate header and trailer, including checksum and length. Reject truncation, a second member (even empty), or trailing bytes. Otherwise read the raw payload.
- Each payload contains strictly decoded UTF-8 without BOM. Every record is one RFC 8259 JSON array followed by byte `0A`, including the final record. Only ASCII space and tab may pad tokens. Reject raw CR, blank lines, additional fields, unknown tags, unsupported versions, wrong types or order, and additional records. Require physical EOF. Maximum array nesting is three.
- Enforce limits per file while reading: 16 MiB compressed, 64 MiB raw or inflated, 65,536 payload bytes per line including LF. Do not allocate based on unverified counts. A reader with smaller budgets reports unsupported capacity rather than partial success.
- Version, counts, chapter, first and last verse numbers are JSON integers. Before numeric conversion match the entire token against `0|[1-9][0-9]*`. Reject `1e0`, `1.0` and `-0`. All other leaves are strings of Unicode scalar values. Reject unpaired surrogate escapes, decoded C0 controls, empty strings and strings containing only ASCII spaces. No nulls, objects or booleans. Preserve decoded values exactly, including combining marks and edge spaces. Compare by exact scalar sequence without URL rewriting, normalization or case folding.
- Each file’s **artifact ID** is lowercase hexadecimal SHA-256 of the exact payload bytes, including every LF. Recompression preserves it; JSON reserialization may not. This differs from the SDK structured catalog’s compressed-byte hashes. The ID is external, never embedded in its own file.

### Scripture stands alone

```text
["pbible",1,edition,revision,language,direction,versification,scope,books,units]
["rights",source,holder,license,credit,notice,changes]
["book",code,name,count]
["verse",chapter,first,last,text]
```

Exactly one header and one rights record precede `books` groups (1–1,024) in reading order. Each group has one book record and exactly `count` positive-numbered verse records (`count` ≥ 1). Their total equals `units` (1–1,000,000). A bridge counts once. Book codes are unique and match `[A-Z0-9]{3}` exactly. Use USFM codes where assigned. Do not infer order or membership from a 66-book list. `name` is the display name.

`chapter`, `first` and `last` are each 1–9,999. Require `first ≤ last`. Within each book require increasing chapter or, within the same chapter, `first` greater than the preceding `last`. Compare numerically. Gaps are legal. Equal endpoints mean a single verse; a bridge such as 6–7 carries **one** indivisible text. Either number resolves to the full bridge, displayed with both numbers. A missing number is unavailable, never an invitation to substitute a neighbor.

`scope` is `all-books` or `selection` (one or more entire books). These are producer assertions. Counts establish internal consistency, not completeness. A reader may claim independently verified coverage only with external evidence such as an audit against the source bound to this artifact ID.

### Topics attach to exactly one Scripture artifact

```text
["ptopics",1,bibleID,collectionID,title,revision,language,direction,topics]
["rights",source,holder,license,credit,notice,changes]
["topic",label,[[startID,endID],...]]
```

Exactly one header and one rights record precede exactly `topics` (1–100,000) topic records. `bibleID` is the 64-character artifact ID of the Scripture payload. If missing or mismatched, do not attach. Labels must be unique by exact string. Preserve source order, repetitions and overlaps in each list of 1–256 inclusive ranges.

Both IDs must resolve in the bound Bible and use `CODE.chapter.number` with positive ASCII decimal integers without leading zeros. Reject `JHN.05.5`. Require the same book and nondecreasing numeric (chapter, number) endpoints, even within a bridge. A repeated ID denotes one number. Include each intersecting verse unit once per range, including the whole bridge at either end; never fill gaps. Validate endpoints without enumerating every number. When producing a selection, omit links outside the selection and then empty topics. Do not clip or silently repair. Reject a bad companion independently of the Bible.

### Shared fields and distribution rights

`edition` and `collectionID` are stable, issuer-controlled identifiers for a specific source edition and editorial collection. `source` points to the richer source where available, otherwise to the source edition. `versification` names a documented numbering system or is the literal `edition-specific`. Identifiers and source pointers use ASCII HTTPS URIs (RFC 3986, literal `https://`, nonempty host, no userinfo). No resolution required. `revision` is an opaque source revision. `language` is well-formed BCP 47 (RFC 5646 syntax, no registry lookup). `direction` is `ltr` or `rtl` independently per file.

`holder` identifies the rights holder or says `public-domain`. `license` is an HTTPS license URL, `public-domain` or `custom`. Include literal display `credit`, sufficient offline rights `notice` and a `changes` statement, including omissions or transformations relative to the source, or `none` when unchanged. A URL alone is insufficient notice. For this draft, distributors must establish open redistribution rights for each layer separately and review copying, conversion, storage, indexing and attribution. The parser cannot grant permission. Do not pass on a file when redistribution is unclear.

## Reader requirements

Show that this is a plain reading export without notes, headings as separate elements, paragraph structure or publisher styling. Display the changes statement, keep notices available offline, put Scripture credit below displayed text and editorial credit alongside associations. A gap such as BSB John 5:4 means “No separate verse in this export.” Do not infer the reason. Treat all fields as inert data, isolate mixed-direction text, honor each layer’s direction, never execute markup or automatically follow links. Reading and local search make no network requests. No search history, executable code, weights or derived indexes belong in either file.

A reference is **(Bible artifact ID, passage ID)**. Matching printed numbers, book codes or versification labels do not authorize cross-translation joins. This revision has no cross-edition mapping. Evaluate [existing versification work](https://github.com/Copenhagen-Alliance/versification-specification) before designing one.

Core readers only need Scripture. Topic-aware readers must validate both files and their binding. A Scripture scan can hash and check order incrementally with one record buffer, decoder state and a set of book codes. A gzip scan is sequential: reaching Revelation from the start requires decoding earlier books. Seekable installations can stage raw records and build offsets; endpoint and label checks may need disk-backed passes. Budget storage for both generations during replacement. These are design constraints, not demonstrated minimum hardware requirements.

## Optional installation and updates

1. Validate the entire file first. For a USB handoff without independent evidence, allow a local copy only after explicit consent and rights review. Label it “Source not verified” on every open. Saving a file cannot promote it to verified.
2. Verified means matched to the intended distributor’s channel and target using an expected artifact ID obtained independently, for example on a trusted offline list. Persist that expectation separately from self-reported claims and recheck bytes before reopening. Report mismatch as integrity failure. Neither valid syntax nor a recognized hash proves publisher authorship, freshness, completeness or permission.
3. Check for updates only on request using an independently configured source. Check expected ID and any advertised compressed transfer length. A different ID means different, not newer. A change to source, channel, edition, versification, scope, ordered book codes, language, direction, collection identity, license, holder, notice or credit requires separately confirmed replacement and rights review. Show changes before acceptance. A topic-only update leaves the Bible ID and Scripture indexes intact. A new Bible disables every incompatible companion; never relink by verse number.
4. Stage and verify the candidate before activation. Bind derived indexes to all input artifact IDs. Atomically compare the starting local generation and switch to a fresh token only on a match. Every commit, including removal or reinstalling identical bytes, gets a fresh token. A writer started at A must lose after A → B → A. Failure, interruption, conflict or cancellation leaves the committed generation intact. Existing readers may pin old bytes or invalidate results, never resolve them against another generation.

No mandated catalog transport, signature system, rollback prevention, delta patch or revocation mechanism. Hosts can observe downloads and checks. Storage can be lost or evicted. Do not claim verified installation unless the entire validation and trust contract is met.

## Conformance examples

The [synthetic Arabic text](example.pbible) and [English topics](example.ptopics) are test records, **not Scripture**. The fixture defines two fictional complete test books using real codes. The Bible ID is `bfb2c7a1c35e0149bd04d58218459b6cc4247c44fee93a9e4fd16b7f31510db8`. Apply each mutation independently to the original bytes.

| Test | Expected result |
| --- | --- |
| Read raw or gzip at levels 1 and 9 | Same Bible ID, two books, four units, one compatible companion |
| Open `TOB.1.7` or the first topic range | One 6–7 unit for the lookup; the range returns that unit, 1:10 and 2:1. Preserve both spaces on each side of the 1:10 text. |
| Look up `TOB.1.8` | Unavailable, not 1:10 |
| Insert an ASCII space before the header LF | Valid new Bible ID. Reject the original companion. |
| Change only the topic label | New companion ID, identical Bible ID |
| Replace `TOB.1.7` with `TOB.1.8` or `TOB.01.7` | Reject companion only |
| Replace book code `JHN` with `TOB`, change unit total to 5, or change 1:10 to 1:7 | Reject duplicate, wrong count or overlap respectively |
| Replace header version with `1e0`, inject malformed UTF-8 or `\ud800`, remove final LF, or exceed line limit by one byte | Reject payload |
| Truncate gzip, append a zero byte, or concatenate an empty gzip member | Reject transport |
| Save an unverified copy; stage update C while another writer installs B then restores A | Reopen unverified; stale C cannot commit |

## Evidence and adoption gate

Two [independent experimental readers](readers/README.md) now read the same plain exports. A separate `pchapter` experiment retains AO Lab chapter objects, including footnotes, formatting and headings, for 295,175 additional compressed bytes across the BSB. It does not extend or change `pbible` version 1.

An experimental Node writer and a separate Python check round-tripped both BSB preview sources, comparing every verse ID, plain-text value, book name, credit and ordered topic link. These measurements are gzip level 9, excluding software and models. They describe sample encodings, not maximum sizes or independent certification.

| AO Lab BSB selection | Verse units | Bible bytes | Optional topic bytes | Links |
| --- | ---: | ---: | ---: | ---: |
| John | 878 | 34,973 | 10,987 | 1,414 |
| All books | 31,086 | 1,346,134 | 138,034 | 24,026 |

Before freezing the draft, require a partner deployment that benefits over existing formats, independent readers agreeing on the positive and negative examples, real bridge and alternate-numbering editions, and target-device memory and persistence evidence. The current preview benchmarks do not establish these properties for the draft.
