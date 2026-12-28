# AGENTS.md - Bible SDK

Unified Bible data SDK with optional drop-in Scripture components. Package: `@faith-tools/bible-sdk`. A community project, not affiliated with YouVersion.

Read `CONTEXT.md` for the project's terms, and use them in code, docs, and messages.

## Check the decisions that govern the change

Before editing, scan the titles and status lines in `docs/decisions/` (`rg -i '^# |^(- )?status:' docs/decisions`). Read the decisions that cover the behavior and its callers, including examples, generated docs and distribution. Follow superseding decisions and distinguish experiments from accepted rules.

For each applicable decision, identify an observable requirement and how to check it. Before handoff, run those checks against the delivered result. For example, run a copied permission example with a permitted fixture and again after withdrawing the grant. A passing SDK test alone doesn’t verify the example.

## Make responsible Scripture access as easy as the provider and publisher intended. No easier, no harder.

Apply [ADR 0006](docs/decisions/0006-scripture-stewardship.md) to Scripture text, audio and every future resource, including defaults, demos and copyable examples.

- Always give credit, even when optional. Preserve supplied notices and links. When a notice is missing, identify the resource and known source without inventing a copyright.
- Distinguish a missing grant from missing optional metadata. Preserve the grant when a notice is absent. Stop on missing or contradictory evidence for the requested use. A working URL, an API key or a copyright notice alone does not establish permission.
- Preserve the publisher’s intent through formatting, attribution, reporting, expiry and distribution. Record evidence and unresolved obligations in the provider contract before expanding use.
- Explain what the SDK handles and what the app must do in plain language next to the example. Before finishing, test supplied and missing notices, changes of resource and any applicable restrictions. Check the rendered credit and the copied example.

## Make Scripture accessible from any terminal, to any person or agent, while honoring the people who made it available.

Keep CLI commands usable directly by people, scripts and agents. Support interactive reading and noninteractive use without requiring a particular shell, agent or memory feature. Use the SDK’s permission decisions and preserve credit in both plain text and JSON.

## The complexity belongs in Bible SDK, not in every developer’s application

Handle shared work once in the SDK. Keep the simplest example complete and responsible. Ask the app only for facts or actions the SDK cannot supply, such as its private license scope or a required copyright page. When something is missing, tell the developer what to do and keep technical diagnostics out of the reader’s experience.

## Be a trustworthy guide to the authorities

- Before shipping permission guidance, [check four things](docs/decisions/0006-scripture-stewardship.md#be-a-trustworthy-guide-to-the-authorities): a source for each claim, clear uncertainty, a next step with the right authority and a way to report errors. Verify that an unconfirmed listing never reads as a prohibition and a listing alone never authorizes use.
- Trust providers within their documented authority. When a valid provider agreement covers the app, resource and intended use, honor its requirements without demanding separate publisher proof for each item.
- Check for exclusions and extra obligations. A catalog-wide streaming license can cover every included recording without granting downloads.

## Commands
- `amp orb services ensure` - Start the docs and demo page and print its portal. AO Lab cards and passages need no API key.
- `pnpm dev` - The same page at http://localhost:5173, outside an orb.
- `pnpm check` - Typecheck, tests, and build. CI runs this.
- `pnpm build` - Browser script (`dist/bible-sdk.js`, plus the identical `dist/scripture-inline.js` compatibility copy), ES module (`dist/index.js`), and types (`dist/types`).
- `pnpm changeset` - Describe a change for the next release. Add one to every PR that changes the published package.

## Architecture
- `src/embed.ts` - Script tag entry. Reads `data-*` attributes and registers everything.
- `src/providers.ts` - Shared Bible provider contract, default AO Lab adapter, and optional YouVersion adapter.
- `src/index.ts` - Bundler entry and `scriptureInline()`, the reference finder.
- `src/scripture-passage.ts` - `<bible-sdk-passage>`. `src/passage-input.ts` - `<bible-sdk-passage-input>`.
- `src/version-input.ts` - `<bible-sdk-version-input>`, the translation picker using the provider's shared catalog.
- `src/card.ts` - The popover card. It renders `<si-passage>` inside a shadow root.
- `src/runtime.ts` - The shared Effect request path (`request` for SDK Promises, `httpGetJson` for direct HTTP, `RequestPolicy`) and `withPromises`, the Promise edge for built-in providers.
- `src/ui-effect.ts` - The optional `/ui/effect` bindings for apps that use Effect UI.
- `openapi/<provider>/` - HTTP contracts. Each README gives provenance, rights, drift, and whether the adapter keeps the official SDK.
- `docs/decisions/` - Architecture decision records. [ADR 0002](docs/decisions/0002-effect-native-architecture.md) covers shared APIs and provider transports.
- Before changing the homepage, docs, Explorer or another site page, follow [DESIGN.md](DESIGN.md) for working examples, shared styles and the boundary between the shell and embedded demos.

## Build with Effect. Deliver through web standards.
- Follow [ADR 0007](docs/decisions/0007-effect-ui-web-components.md) for new and migrated components. Use Effect UI for typed state, messages and rendering. Its experimental status is an accepted risk. Keep renderer details out of stable public APIs.
- Keep hand-written custom elements for browser integration: registration, forms, focus, user activation, media and synchronous accessibility updates. Reflect the model without duplicating its state.
- Migrate one component at a time. Before replacing an implementation, run [the migration checks](docs/decisions/0007-effect-ui-web-components.md#migrate-one-component-at-a-time), including browser behavior, Scripture stewardship and packed bundle comparisons.
- Effect-first: use Effect as the shared runtime and async model, and Effect Schema to validate provider data. Write behavior once and expose it through `/data/effect`, `/data`, and, where applicable, components. Users of `/data`, the root entry, components, and the script tag must never need to install or import Effect; keep it out of their examples.
- Own our provider implementations. OpenAPI maps the HTTP contract; Effect implements it. Aim to replace each official SDK with direct calls to documented, permitted APIs. Record the contract and verdict in `openapi/<provider>/README.md` first. Keep the SDK until the direct path meets every obligation in ADR 0002.
- Support HTML-only providers. Sanitize untrusted publisher HTML before display. Render validated structured data with escaped values only where it preserves the same Scripture, notes, formatting, and attribution. Both paths return `PassageDisplay`; never require JSON or silently downgrade to plain text.
- Pay for what you use. Keep unrelated features tree-shakeable. Check the packed SDK in a consumer build: importing only `findReferences` should not pull in a provider or HTTP client.
- Justify every runtime dependency. Prefer native platform capabilities and Effect before adding a package. Keep a dependency when removing it would compromise safety, accuracy, or compatibility.
- Build new providers as Effect-native adapters in `src/providers/` behind a `/providers/*` subpath. Never publish a provider client as a separate npm package.

## Conventions
- New markup uses the `bible-sdk-` prefix. Keep the deprecated `bible-sk-*` names (a published rebrand typo), their exported tag-constant values, and `si-*` compatibility names working. Custom element names need separate constructors, so use thin subclasses. Never use `bs-` or `yvp-`.
- Keep the existing JavaScript exports, `si-*` tags, attributes, `scripture-*` events, CSS names, and Effect service keys compatible with Scripture Inline.
- YouVersion-specific parameters start with `yvp-` (`yvp-public-app-key`, `yvp-bible-version-id`). USFM passage IDs (`passage-id`) have no prefix.
- Always call the app key "public", in names and in docs.
- Attributes control content. Use `--bible-sdk-*` for typography and keep `--scripture-*` fallbacks.
- Use native event names when a component acts like a native element (`change` on `<si-passage-input>`). Use `scripture-*` names only when no native event fits.
- No React. No skeleton loaders. Use the circle spinner.
- Motion follows Emil Kowalski's standards. Never shift layout while content loads, links get wrapped, or popovers open.
- The docs page and the README each have attribute tables for every component. Change both together.

## Verifying UI
- Use `agent-browser` for the [design checks](DESIGN.md#check-a-new-page-against-its-example). Apply the width, theme and interaction checks to published component changes too.
- AO Lab Scripture cards need no app key. Test the click and hover modes in the Bible references demo. Only the optional YouVersion provider needs a real public app key.

## Releasing
- Merging a PR with a changeset opens or updates the Version Packages PR. Merging that PR publishes to npm with trusted publishing. There is no npm token.
- Rebrand release gate: `@faith-tools/scripture-inline` used owner `cameronapak`, repo `scripture-inline`, workflow `release.yml`. Before publishing `@faith-tools/bible-sdk`, verify first-package setup and its trusted publisher against the final repository identity. Keep `release.yml`. Repository and domain metadata here describe the target state, not proof that external changes have happened.
- Keep Wrangler's internal Worker name `scripture-inline` until an approved deployment migration preserves the old workers.dev URL. Do not rename deployment identity with a branding replacement.
- After publishing, the Release workflow waits until jsDelivr serves the new version, then bumps the pinned CDN URLs in `docs/index.html`, `docs/examples.ts` and `README.md` through `scripts/sync-cdn-version.ts` and pushes that commit to main. The Version Packages PR leaves them alone, so the site never deploys copy/paste URLs for an unpublished version. Keep new CDN URLs in that `@faith-tools/bible-sdk@X.Y.Z` form so the script finds them.
- If that step fails, purge jsDelivr once the version exists (`https://purge.jsdelivr.net/npm/@faith-tools/bible-sdk@VERSION/dist/bible-sdk.js`, and the same for `scripture-inline.js`), then run the script and push its result.
- Before changing `exports` or the build, run `pnpm pack` and install the tarball into a scratch Vite app with `npm install <tarball>`. pnpm 12 can't add a local tarball by path.
