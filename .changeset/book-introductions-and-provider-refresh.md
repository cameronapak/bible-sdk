---
"@faith-tools/bible-sdk": minor
---

Add `BOOK.INTRO` support for YouVersion and API.Bible book introductions in data, displays, chapter discovery, and passage components. `BibleChapter` now includes `{ passageId, kind: "intro" }`, clients expose `capabilities.introductions`, and notes on introductions work. Accept YouVersion's numeric-suffix introduction response IDs while reporting canonical `BOOK.INTRO`. Render YouVersion endnotes (`.yv-n.fe`) through the note pipeline. bible-api.com combined verse ranges now use `verse_end` with the pinned TfTP table kept as a fallback.
