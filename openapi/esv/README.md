# Crossway ESV API · server only

Reviewed 2026-12-25: [API terms and copyright-page notices](https://api.esv.org/), [authorization](https://api.esv.org/docs/), [text parameters](https://api.esv.org/docs/passage-text/), [HTML parameters](https://api.esv.org/docs/passage-html/) and [digital permissions](https://www.crossway.org/permissions/). The [subset](openapi.json) describes the three operations we use, independently of Crossway. No publisher examples or recordings. The project's approval is for non-commercial integration testing only. It grants no downstream rights.

**Decision:** direct Effect GET from Node, one same-book passage, fixed HTTPS origin, private Token header, no redirects, retries or SDK passage storage. No upstream SDK required. No offline corpus or browser credentials. Metadata uses grab-bcv's English book order and chapter lengths, not a downloaded translation. Numbering can differ. Check both numeric endpoints (book × 1,000,000 + chapter × 1,000 + verse) against `parsed`; reject substitutions and truncation. Accept only one nonempty passage ending in Crossway's documented short notice `(ESV)`.

- Data uses `/v3/passage/text/` and moves the short notice into attribution. Display uses `/v3/passage/html/` directly, keeps the visible notice and adds linked credit. Allow only safe structural markup, emphasis, headings, verse labels and trusted ESV links. No remote styles, audio links, footnotes or cross-references. Never fall back to text on malformed HTML. Both routes share one quota.
- [Search](https://api.esv.org/docs/passage-search/) uses `/v3/passage/search/` for words and quoted phrases. The SDK requests 25 hits by default, up to 100, with one-based pages. Validate page metadata and single-verse references. Discard `content` and unknown fields. Resolve a selected reference separately through the credited passage path. All three routes share one quota. Crossway receives the query. Keep query URLs, cursors and responses out of logs, traces and AI. Do not build an offline index.
- [Audio](https://api.esv.org/docs/passage-audio/) redirects to an MP3. **Playback remains out of scope.** Crossway's [audio guidelines](https://www.crossway.org/permissions/) cover verbatim quotations of up to 500 verses, at most half of any book (including its byte equivalent) and less than 25% of the work's text. They exclude commentaries and biblical reference works and require the full copyright notice and verbal ESV credit. They do not explicitly grant apps permission to stream Crossway's existing recordings. Use the [audio permissions form](https://www.crossway.org/permissions/audio/) to confirm recording rights, streaming or proxy delivery, attribution, retention and any reporting requirements for the app before adding playback. Never forward the private token to a redirect destination. Do not synthesize speech from ESV text.

**Host obligations:** follow the [provider guide](https://bible-sdk.com/docs/providers/#esv), including eligibility, copyright page, unchanged quotations, per-page totals, aggregate storage and quotas across workers. The adapter applies the stricter page limit even where the query rule excepts short books. Never split requests to evade limits. No redistribution or commercial rights follow from an API key. Review separate distribution limits before sharing excerpts.

**Drift checks:** compare parameter names, envelope fields and terms before expanding scope. Use invented strings only, including failures, fixtures, snapshots and CI. Never feed ESV text to AI or synthetic speech. Only a human outside AI sessions may check live responses. Check a verse, a chapter, a cross-chapter range, the trailing credit, numbering and rejected inputs. Report pass/fail or structural facts only. Live compatibility is unverified. Do not attach bodies or credentials to issues, logs, traces or model context.

## Private manual check

On your own computer, outside AI sessions, CI, debuggers and terminal recording, run these commands from the repository root with dependencies installed:

```sh
pnpm build
node scripts/validate-esv.mjs
```

Enter your application token only at the hidden prompt. Do not pass it on the command line. The script makes up to five requests to Crossway, stops at the first failure and exits nonzero on failure or cancellation. It checks a verse and notice, chapter display and credit, a cross-chapter range and two reference-only search pages. It prints only status lines after the prompt. Share only those lines. Use synthetic tests for rejected inputs and error handling.
