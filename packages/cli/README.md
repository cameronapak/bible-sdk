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

`usage` reports the SDK's guidance. `--use` selects `commercial`, `offline`, `cache`, `ai.prompt` or `ai.training`. The report exits 0 even if it describes restrictions. A targeted check returns the decision on stdout and exits 3 unless allowed. Invalid input exits 2, SDK failures 4 and unexpected failures 1. Errors go to stderr. `--json` emits one object with `schemaVersion: 1` and either `command` and `data` or `error`. The SDK provider ID for AO Lab is `helloao`.
