---
"@faith-tools/bible-sdk": patch
---

Reject mismatched YouVersion passages, misrouted fetch.bible books and inconsistent API.Bible verse counts. Ignore invalid fetch.bible language entries without losing the catalog. Keep AO Lab editorial headings out of plain Scripture text, withhold BSB permissions when edition evidence conflicts, and report malformed daily passages as typed errors.

Preserve opaque search tokens, keep reader search terms out of SDK HTTP traces and bound AO Lab chapter discovery. Self-hosted bible-api.com servers must use the final URL because the SDK now rejects mirror redirects.

Restore Share after correcting a reference, respect input method composition and language changes, and clean up cloned reference links and popover listeners.
