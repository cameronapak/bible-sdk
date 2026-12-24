---
"@faith-tools/bible-sdk": minor
---

Play Scripture with `<bible-sdk-audio>` or add `audio` to `<bible-sdk-passage>`. Choose block or inline controls, offer narrator selection, and see when a verse request plays the whole chapter.

Style either player with `--bible-sdk-audio-accent`, other `--bible-sdk-audio-*` custom properties or `::part()` selectors.

Recording notices follow the paragraph, sit beside compact controls or appear separately below the passage’s text credit. Multi-paragraph notices stay visible in full under the recording title. All passage credit links underline on hover and keyboard focus and stay underlined on touchscreens.

Credit recordings by title when a notice is missing. Keep the edition name visible when AO Lab or fetch.bible supplies a blank text credit.

Check streaming permission before either player loads media. Use `checkUsage` for the decision and `scripture-audio-blocked` for diagnostics. AO Lab’s hosted BSB readings and playable chapters returned for your app by YouVersion’s official API need no additional declaration. For other agreements, declare covered editions or the app’s audio catalog once, or supply a callback for narrower rights.
