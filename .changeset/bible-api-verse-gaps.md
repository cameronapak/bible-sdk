---
"@faith-tools/bible-sdk": patch
---

AO Lab and API.Bible now preserve publisher footnotes on verses without Scripture text. YouVersion also handles a listed verse that returns a text 404 when its HTML confirms a footnote and no Scripture. API.Bible accepts combined verses when their markers confirm the resolved range, including in cross-chapter passages.

Hosted bible-api.com (`tftp`), AO Lab and fetch.bible (`por_tft`) now label confirmed combined verses and resolve requests inside them to the whole range. For example, `JHN.4.7` returns `passageId` `JHN.4.6-8` and keeps the original `requestedPassageId`.

bible-api.com no longer adds a blank line for empty `blt` markers. When an edition skips other verse numbers, the verse before the gap gets no `data-scripture-passage-id`, and a `bible-api-verse-gap` instruction names the missing numbers.
