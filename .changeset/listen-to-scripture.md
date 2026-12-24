---
"@faith-tools/bible-sdk": minor
---

Play Scripture with `<bible-sdk-audio>` or add `audio` to `<bible-sdk-passage>`. Choose block or inline controls, offer narrator selection, and see when a verse request plays the whole chapter.

Effect UI apps can render the same player with `Audio(h)` from `@faith-tools/bible-sdk/ui/effect`.

Style either player with `--bible-sdk-audio-accent`, other `--bible-sdk-audio-*` custom properties or `::part()` selectors.

Recording notices follow the paragraph, sit beside compact controls or appear separately below the passage’s text credit. Multi-paragraph notices stay visible in full under the recording title. All passage credit links underline on hover and keyboard focus and stay underlined on touchscreens.

Credit recordings by title when a notice is missing. Keep the edition name visible when AO Lab or fetch.bible supplies a blank text credit.

Both players check the provider’s authorization before loading media. Custom players can read `usage.canPlay` on the `getAudio()` result. Use `checkUsage` for inspection and `scripture-audio-blocked` for diagnostics. Custom providers supply the decision with each recording.
