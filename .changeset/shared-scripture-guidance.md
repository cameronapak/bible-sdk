---
"@faith-tools/bible-sdk": minor
"@faith-tools/bible-sdk-cli": patch
---

Expose `usageKeys` and `usageDecisions(report)` from both data entries. Targeted CLI checks now show the sources for the requested use. Report redistribution restrictions for YouVersion and API.Bible and explain AO Lab’s commercial restriction on the Lexham English Bible.

Include listed and partial book IDs in `catalogBooks` on fetch.bible’s `listVersions()` results so apps can check availability without fetching text.
