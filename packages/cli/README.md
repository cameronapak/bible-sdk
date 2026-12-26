# Bible SDK CLI

Private development package. Use Node 24+ and run `pnpm install`, `pnpm build` and `pnpm --dir packages/cli check` from the repository root. No key required.

```sh
node packages/cli/dist/main.js versions --language en
node packages/cli/dist/main.js usage BSB
node packages/cli/dist/main.js usage BSB --use ai.prompt --json
node packages/cli/dist/main.js books --edition BSB
node packages/cli/dist/main.js chapters JHN
```

These commands read AO Lab catalog or book metadata only. AO Lab's infrastructure receives your IP and request path. Edition IDs are exact. Books and chapters default to BSB. A listing does not establish permission. Check the terms, preserve credit and meet the conditions for your use.

`usage` reports the SDK's guidance. `--use` selects `commercial`, `offline`, `cache`, `ai.prompt`, `ai.training` or `redistribution`. The report exits 0 even if it describes restrictions. A targeted check returns the decision on stdout and exits 3 unless allowed. Invalid input exits 2, SDK failures 4 and unexpected failures 1. Errors go to stderr. `--json` emits one object with `schemaVersion: 1` and either `command` and `data` or `error`. The SDK provider ID for AO Lab is `helloao`.

## Read one passage

```sh
node packages/cli/dist/main.js passage "John 3:16"
node packages/cli/dist/main.js passage ROM.8.28-30 --edition AAB --json
```

Terminal output can reach files, logs or AI systems. Before requesting chapters, `passage` checks all six uses and requires explicit permission without reporting or cache obligations. A blocked request exits 3 with empty stdout. This conservative CLI rule does not determine whether you may read the edition elsewhere. The SDK checks each returned chapter before any output. AO Lab's infrastructure sees the edition and chapters requested.

Keep the separate attribution and links after the unchanged text. Plain text omits verse numbers, notes, headings and rich formatting. JSON consumers must preserve credit and follow the returned instructions. Recheck usage for your application. A successful lookup does not grant permission to change the translation or use its name for an adaptation.
