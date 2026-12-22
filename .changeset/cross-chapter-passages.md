---
"@faith-tools/bible-sdk": minor
---

Request a same-book passage such as `ISA.52.13-53.12` through any built-in provider in one SDK call. Data and displays preserve provider formatting, one attribution and the earliest applicable cache deadline. The SDK rejects spans over 150 chapters. API.Bible retains its 200-verse limit and one FUMS token per response. Each hosted bible-api.com provider instance now returns `rate_limit` before sending a 16th request in 30 seconds, including discovery and single chapters.

AO Lab checks declared chapter counts. Cross-chapter API.Bible responses need a matching `verseCount`. YouVersion and fetch.bible also load publisher HTML to verify cross-chapter text even when notes are off.

YouVersion recognizes HTML character references and alternate verse labels when matching Scripture and notes. fetch.bible checks each displayed verse against its text slot and rejects whole chapters with inconsistent lengths.
