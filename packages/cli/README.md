# Bible SDK CLI

Read a credited passage or check a translation’s terms without downloading Scripture. The CLI uses AO Lab’s Free Use Bible API. Requires Node.js 24 or later. No API key required.

[Copy the setup instructions](https://bible-sdk.com/docs/cli/#cli-agent-setup) into an agent that can run terminal commands. Then ask in your own words, like “Can you find a psalm to pray through this morning?” Save just the reading rules for future chats if you’d like.

## Our principles

Make Scripture accessible from any terminal, to any person or agent, while honoring the people who made it available.

Make responsible Scripture access as easy as the provider and publisher intended. No easier, no harder.

## Install the CLI

```sh
npm install --global @faith-tools/bible-sdk-cli
bible-sdk --help
```

To try it without a global install, run `npx @faith-tools/bible-sdk-cli usage BSB`. See the [CLI guide](https://bible-sdk.com/docs/cli/) for examples and sample output.

## Find an edition and check its terms

```sh
bible-sdk versions --language en
bible-sdk usage BSB
bible-sdk books --edition BSB
bible-sdk chapters JHN
```

These commands read AO Lab catalog or book metadata only. AO Lab's infrastructure receives your IP and request path. Edition IDs are exact. Books and chapters default to BSB. A listing does not establish permission. Check the terms, preserve credit and meet the conditions for your use.

## Read one passage

For a personal reading, use a quoted reference or a USFM passage ID. For [AI agents](#ai-agents), check permission before retrieving any text.

```sh
bible-sdk passage "John 3:16"
bible-sdk passage JHN.3.16 --edition BSB --json
```

`passage` calls `getUsage` before requesting chapters. The SDK checks AO Lab’s structured terms and verifies each chapter before output. One page can supply both credit and terms. Without a separate notice the SDK names the edition and provider and links the terms. Check `usage <edition>` before use, especially before sending text to AI. Follow the notes and territorial conditions. The SDK preserves prose without interpreting it. A blocked request exits 3 with empty stdout. AO Lab’s infrastructure sees the edition and chapters requested.

### Noncommercial readings

When the edition excludes commercial use, the CLI asks whether this reading is noncommercial. Press Enter to decline. For JSON or redirected input or output, add `--noncommercial` to `bible-sdk passage` only if your use qualifies under the edition’s terms. For Creative Commons, that means the purpose is not primarily commercial advantage or monetary compensation. The CLI never saves your answer. The flag cannot override other restrictions.

### Keep the credit with every excerpt

Keep the notices, source, license and formatting disclosure with excerpts. Indicate changes and do not restrict recipients’ rights. Never share adaptations under NoDerivatives. Under ShareAlike, use the same license or a permitted compatible license for your contributions when sharing an adaptation. Rename any translation whose wording you change.

Keep the separate attribution and links after the unchanged text. Plain text omits verse numbers, notes, headings and rich formatting. JSON consumers must preserve credit and follow the returned instructions. Recheck usage for your application. A successful lookup does not grant permission to change the translation or use its name for an adaptation.

## AI agents

Check the intended use before a passage enters a model’s context. Read the reason and linked terms for both inputs and outputs.

```sh
bible-sdk usage BSB --use ai.prompt --json
```

Only if the status is `allowed` and the terms cover your use, repeat the check on the request itself:

```sh
bible-sdk passage JHN.3.16 --edition BSB --require ai.prompt --json
```

For commercial prompts use `--require commercial,ai.prompt`. Training needs a separate `ai.training` decision. If blocked, stop. Never retry without the required checks. An ordinary reading blocks known AI processing prohibitions and conflicts, but cannot establish permission for a model or interpret restrictions written only in prose.

## Scripts and exit codes

`usage --use` checks one of `commercial`, `offline`, `cache`, `ai.prompt`, `ai.training` or `redistribution`. On `passage`, repeat `--require` or separate uses with commas. Every required decision must be `allowed` before the CLI downloads a chapter. `conditional` means the CLI can’t verify that you meet the conditions. `--noncommercial` cannot change that decision.

All five commands accept `--json`. Results include `schemaVersion: 1`, `command` and `data` on stdout. Errors include `schemaVersion: 1` and `error` on stderr. AO Lab’s provider ID is `helloao`. [See sample output](https://bible-sdk.com/docs/cli/#cli-scripts).

| Exit | Meaning |
| --- | --- |
| 0 | Success. A full `usage` report may still describe restrictions. |
| 1 | Unexpected failure. |
| 2 | Invalid input. See `bible-sdk passage --help`. |
| 3 | A targeted `usage` prints the decision on stdout. A blocked `passage` leaves stdout empty and explains why on stderr. |
| 4 | SDK failure. |

## Run from source

Contributors can build the SDK and CLI from the [repository](https://github.com/cameronapak/bible-sdk) root. Run these commands in Bash or Zsh and stay in that directory. The function selects the local build for this shell session.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --dir packages/cli build
bible-sdk() { node packages/cli/dist/main.js "$@"; }
bible-sdk --help
```
