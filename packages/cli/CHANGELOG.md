# @faith-tools/bible-sdk-cli

## 0.1.3

### Patch Changes

- Updated dependencies [5351797]
  - @faith-tools/bible-sdk@0.22.0

## 0.1.2

### Patch Changes

- f7c03eb: Expose `usageKeys` and `usageDecisions(report)` from both data entries. Targeted CLI checks now show the sources for the requested use. Report redistribution restrictions for YouVersion and API.Bible and explain AO Lab’s commercial restriction on the Lexham English Bible.
  
  Include listed and partial book IDs in `catalogBooks` on fetch.bible’s `listVersions()` results so apps can check availability without fetching text.
- Updated dependencies [f7c03eb]
- Updated dependencies [60899e4]
  - @faith-tools/bible-sdk@0.21.0

## 0.1.1

### Patch Changes

- 80f85ad: Link both READMEs to copyable setup instructions and reading rules for asking an agent for Scripture in your own words.
- Updated dependencies [80f85ad]
  - @faith-tools/bible-sdk@0.20.1

## 0.1.0

### Minor Changes

- fb17215: Introduce `bible-sdk` for Node 24+. Discover AO Lab editions, books and chapters, check usage terms and read credited passages in terminal or JSON format. With `--require`, the CLI retrieves text only when the SDK reports every requested use as `allowed`. Declare a noncommercial purpose only when it applies to the current reading.

### Patch Changes

- Updated dependencies [c36604c]
- Updated dependencies [fb17215]
  - @faith-tools/bible-sdk@0.20.0
