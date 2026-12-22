---
"@faith-tools/bible-sdk": patch
---

AO Lab and API.Bible now preserve publisher footnotes on verses without Scripture text. API.Bible also accepts combined verses when their markers confirm the resolved range, including in cross-chapter passages.

bible-api.com passages no longer add a blank line for an empty source verse, such as the empty markers in `blt`. `tftp` combined verses show their range, such as 6-8, and a request inside one, such as `JHN.4.7`, returns the whole range with `passageId` `JHN.4.6-8`. When an edition skips other verse numbers, the verse before the gap gets no `data-scripture-passage-id`, and a `bible-api-verse-gap` instruction names the missing numbers.
