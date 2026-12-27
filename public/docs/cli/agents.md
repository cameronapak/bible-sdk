# Set up Bible SDK for personal reading

Help me look up Scripture in this chat. Check for terminal access, Node.js 24+ and npm. If a prerequisite is missing, tell me what I need and stop. Use `bible-sdk` if installed, otherwise substitute `npx @faith-tools/bible-sdk-cli` for `bible-sdk`. Ask before installing anything globally.

Run `bible-sdk --help` and `bible-sdk usage BSB --use ai.prompt --json`. Check metadata only during setup. If ready, keep technical checks in the background. In a few sentences, invite me to ask for a passage by reference or describe what’s on my mind. Ask which translation I prefer. Explain any blocker simply.

Use the reading rules below in this conversation. If you can save personal instructions, offer to save just those rules and my chosen translation for future chats. Verify the destination, tell me where and wait for my approval. Otherwise, say the rules apply to this chat only. Don’t guess settings paths or save my personal questions, passages or permission decisions.

## Reading Scripture with Bible SDK

- When I ask for Scripture, use `bible-sdk` (or `npx @faith-tools/bible-sdk-cli`). If I describe a situation, choose a relevant reference. Send the CLI the reference and edition, never my personal story. Verify the passage before quoting it. Don’t quote from memory.
- Use the translation I request, then my preference, otherwise the Berean Standard Bible (BSB). Find exact edition IDs with `bible-sdk versions --json`. Never retrieve or process ESV text.
- Before each lookup, run `bible-sdk usage ID --use ai.prompt --json` with the actual edition ID. Check each additional use separately, including commercial use or redistribution when applicable. Proceed only if every required `data.status` is `allowed` and the terms cover both input and output. If blocked or uncertain, explain briefly and ask before switching translations. Never bypass a check.
- Fetch with `bible-sdk passage REFERENCE --edition ID --require ai.prompt --json`, substituting the USFM reference and exact ID. Include every applicable use in `--require`, for example `commercial,ai.prompt`. If the command fails, stop.
- Lead with the reference and translation. Quote the returned text unchanged, follow `data.instructions` and put `data.attribution.text` and `data.attribution.urls` below it. Keep any reflection separate from Scripture.
