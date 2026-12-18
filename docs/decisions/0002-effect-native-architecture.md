# ADR 0002: Build Effect-native providers inside Bible SDK

- Date: 2026-12-17
- Status: Accepted. The decision section describes the direction; the current-state section describes what `origin/main` ships today.
- Scope: Provider transports, Scripture rendering, runtime dependencies, the three public surfaces, and the long-term direction for web component internals. It changes no runtime code, dependency, or public API.

Bible SDK builds its own Effect-native Bible providers inside this package and moves each provider to a direct, documented, permitted upstream API when that preserves every obligation the official SDK carries today. One Effect implementation serves native Effect bindings, Promise functions, and drop-in web components, and users of the latter two need no direct Effect install or import. The API.Bible server bridge is the one current exception, described below.

Contributors and agents add providers, replace transports, and touch components often. Without one recorded direction, each change can pick a different pattern, such as publishing a separate client package, generating a full upstream client, or rewriting a component in a framework. This record states the decision, what is true today for each provider, and what has to be true before component internals move to Effect UI.

## Decision

1. **One implementation, three surfaces.** Effect owns every provider request, retry, deadline, cache, trace span, and resource lifetime. Three surfaces run that same code:
   - Native Effect bindings, opt-in: `/data/effect`, a built-in provider's `.effects`, and the experimental `/ui/effect` view bindings.
   - Promise functions for async/await: `/data`, `listBibleVersions()`, and the Promise methods of a `BibleProvider`.
   - Drop-in web components and the script tag.

   Users of the Promise functions and web components need no direct Effect install or import. `effect` stays in `dependencies` because it runs underneath all three. Existing exports, tags, attributes, events, CSS names, and Effect service keys stay compatible, as [CONTEXT.md](../../CONTEXT.md) lists.
2. **Providers live in this package.** Each provider is an Effect-native adapter in `src/` that implements `BibleDataProvider` and, when it renders, `BibleDisplayProvider`, exposed through a `/providers/*` subpath. Do not publish provider clients as separate npm packages. One package keeps one release, one provider contract, and one shared request policy and cache, without a version matrix between the SDK and its clients.
3. **Prefer direct, documented, permitted upstream APIs.** Call the upstream HTTP API directly through the shared Effect request path when the provider documents it and its terms allow it. Describe the operations the adapter calls in a scoped OpenAPI contract under `openapi/<provider>/`, with provenance, rights, revision checks, and known drift between the spec, the live API, and the adapter. Scope the contract to those operations, not the whole upstream API. Vendor upstream spec text only when its license permits; otherwise write an independent description. Direct calls let the SDK follow upstream changes without waiting for an SDK release.
4. **Keep an official SDK where it is required or still carries an obligation.** Replace a provider's SDK only when the direct path preserves all of these: behavior (data shape, errors, retries, cancellation), licensing, attribution, usage reporting, privacy (identifiers and what leaves the device), caching rules and `cache.expiresAt` deadlines, display requirements, and credential boundaries. Decide per provider, with evidence in that provider's `openapi/<provider>/README.md`, and verify the replacement through the Promise, Effect, and component surfaces.
5. **Web components stay framework-free custom elements.** Effect UI is an option to evaluate for their internals later, not a current migration. See [Effect UI for component internals is future work](#effect-ui-for-component-internals-is-future-work).
6. **Support HTML as both input and output.** A provider that offers only HTML can supply a rich `PassageDisplay`. The adapter owns safe rendering. Sanitize untrusted markup before display, including attribution links. Effect Schema can validate the response shape but cannot make HTML safe. If a supported environment cannot process the markup safely, report the limitation rather than passing raw HTML to a component.

   When structured data preserves the publisher's intent, the adapter can generate HTML from validated fields, escaping text and checking URLs. Keep the same display contract either way. Compare rendered results for verse coverage, Psalm superscriptions, footnotes, poetry, right-to-left text, publisher styles and attribution before switching formats. For example, fetch.bible's text format groups Psalm superscriptions with editorial headings, so text alone cannot replace its HTML.
7. **Pay for what you use.** Prefer platform capabilities and Effect over another runtime package. Aim for `effect` and `grab-bcv` as the only runtime dependencies, eventually just `effect` if we can preserve reference parsing accuracy. Keep a dependency when removing it would compromise safety, compatibility or provider obligations. Measure the packed SDK in a consumer app, separating initial JavaScript from lazy chunks and the standalone script. A parser-only import should leave out provider and HTTP code.

## Current state

Checked on 2026-12-18 against `origin/main` at `95bad8f`; the YouVersion row describes the change built on `41562fe`. The [HTTP contract index](../../openapi/README.md) covers all five providers and how to check for drift.

### Every provider already runs on Effect

All built-in providers share `RequestPolicy`, error classification and tracing through `src/runtime.ts`. SDK-backed calls use `request` to wrap a Promise. API.Bible's private-key path uses `requestEffect` with Effect's `HttpClient` on the server.

AO Lab, YouVersion, fetch.bible and bible-api.com use `httpGetJson`, an Effect JSON GET on plain `fetch` that honors `FetchHttpClient.Fetch` and `RequestInit`, aborts through body reads, records an `http.client GET` span per attempt and sends no trace headers. This keeps about 11 KB gzip of general-purpose HTTP code out of the script tag. These four providers get their Promise methods from `withPromises`. YouVersion sends its app key and reporting headers, so its browser GETs are CORS preflighted; YouVersion's API allows any origin and header.

One gap exists today: `createApiBibleProvider` returns only Effect operations, so the documented server bridge for API.Bible displays calls `Effect.runPromise` itself. Reading API.Bible data through `/data` needs no Effect import.

| Provider | Runtime transport today | Contract in `openapi/` | Position |
| --- | --- | --- | --- |
| AO Lab (default) | Direct `httpGetJson`, with AO Lab's MIT daily verse selection ported in | [Official subset](../../openapi/ao-lab/README.md), MIT | Replaced its SDK, `free-use-bible-api`: the direct path keeps data, errors, retries, cancellation, attribution, caching, and the daily verse. The adapter's own schemas validate responses, because live responses include fields the official schemas reject. |
| YouVersion | Direct `httpGetJson`, with YouVersion's Apache-2.0 HTML transform ported and loaded only for display | [Independent description](../../openapi/youversion/README.md) | Replaced its SDK, `@youversion/platform-core`. Reports `X-YVP-Sdk: BibleSDK=<version>` and keeps the SDK's installation ID storage rules, on the maintainer's confirmation that this meets YouVersion's reporting condition. It matched the SDK-backed build on offline fixtures through all three surfaces and in real Chromium. |
| fetch.bible | Direct `httpGetJson`, with the official client's MIT-0 logic ported | [Independent description](../../openapi/fetch-bible/README.md) | Direct. The port keeps license filtering, manifest repair, verse ranges, and attribution formats, and matched the official client 2.6.0 on recorded live files. |
| bible-api.com | Direct `httpGetJson`, no retries | [Independent description](../../openapi/bible-api/README.md) | Direct. The adapter keeps its own response schemas instead of generated ones; the [README](../../openapi/bible-api/README.md#generated-client) gives the comparison. [ADR 0001](0001-bible-api-plain-text.md) covers its text limits. |
| API.Bible (server-only) | Either Effect `HttpClient` from a server-only `apiKey`, or the host application's own `@americanbible/api-bible-sdk` client, passed in | [Independent subset](../../openapi/api-bible/README.md) | Both, opt-in. The direct path keeps the SDK's redirect refusal, HTTPS-only origin, body limit and error classes; the key stays on the host's server, browser construction throws, and FUMS reporting stays host-owned. The official spec has no license, so the subset stays independent. |

### Two adapters currently use `sanitize-html`

fetch.bible and API.Bible use `sanitize-html` to process publisher markup and extract notes. API.Bible also uses it for copyright notices, even when the passage comes from JSON. AO Lab builds HTML from structured data, bible-api.com escapes plain text, and YouVersion sanitizes its HTML with its ported allowlist transform, using `DOMParser` in browsers and an optional `jsdom` on servers. No replacement sanitizer or universal input format has been selected.

### Web components use Effect inside plain custom elements

`<bible-sdk-passage>`, `<bible-sdk-passage-input>`, `<bible-sdk-version-input>`, and the Scripture card are hand-written `HTMLElement` classes with shadow roots. The two inputs are form-associated through `ElementInternals`. Effect runs their loads, interruption of obsolete loads, and scoped listeners and timers; pure parsing and synchronous DOM updates stay plain code.

`/ui/effect`, released as experimental in 0.13.0, goes the other direction: it gives Effect UI applications typed `Html.customElement` bindings for the existing passage and passage-input elements. It does not change how those elements are built.

## Effect UI for component internals is future work

Effect UI models a component as a Schema-typed model, messages, a pure `update`, and a pure `view`, the Elm architecture. That fits our components, which already separate pure parsing from DOM writes. Moving their internals to it is a direction to evaluate, not a decision to migrate.

What the installed version shows:

- `effect` 4.2.1 is installed and was npm's `latest` on 2026-12-17. Effect 4 is a long-term support release, but every `effect/ui` module is marked `@stability experimental` and dates from 4.2.0, so its API can change in a minor release.
- `BrowserHost.defineElement` publishes an Effect UI component as a custom element, optionally in a shadow root with adopted styles.

What blocks a migration today, compared with our compatibility contract:

- `defineElement` has no form-associated or `ElementInternals` support, which both inputs need for forms and validation.
- It dispatches each emission as a `CustomEvent` named by the lowercased message tag. Our elements must keep `change`, `scripture-load`, `scripture-error`, and `scripture-versions-load` with their current detail shapes.
- Defining a tag that is already defined is a defect, and each of our elements registers three names (`bible-sdk-*`, deprecated `bible-sk-*`, and `si-*`) through thin subclasses. Existing `define*()` calls must stay idempotent.
- It is built as a Layer. The `define*()` functions and the script tag must hide it so component users still need no Effect import.
- Properties are never reflected to attributes. Current attribute and property behavior, the `part` names the shadow roots expose, and the `--scripture-*` custom properties must survive unchanged.

Revisit when `effect/ui` leaves experimental status, or when a spike on one component keeps its existing tests unchanged and passes the browser checks in [AGENTS.md](../../AGENTS.md#verifying-ui): no layout shift, the circle spinner, Emil Kowalski's motion standards, desktop and 390px widths, light and dark modes, and bundle size for the script tag. Until then, keep components as hand-written custom elements.

## Alternatives considered

- **Separate npm client packages per provider:** a reusable Effect client for each upstream API. Rejected: it adds releases and a version matrix while the only consumer is this SDK, and it splits the shared request policy, caching, and attribution contract.
- **Generate a full client from each upstream spec:** most specs are unlicensed or private, and full coverage drags in operations the adapter never calls. Rejected in favor of scoped contracts for the operations in use.
- **Keep every official SDK permanently:** simplest, but upstream fixes then wait for SDK releases, and SDK transports often ignore cancellation, as the YouVersion client did. Rejected as a default; kept where an SDK carries an obligation.
- **Expose only Effect APIs:** forces every user to learn and install Effect. Rejected; the Promise functions and web components remain first-class.
- **Rewrite components in a UI framework now:** breaks the framework-free boundary and the compatibility contract, and Effect UI is still experimental. Deferred, as above.

## Consequences

Provider work follows one path: assess the upstream API and its terms, record the scoped contract and verdict under `openapi/<provider>/`, then replace the transport only when every obligation in decision 4 is preserved. Public APIs do not change when a transport changes. A direct client also takes responsibility for any validation, reporting and display behavior the official SDK previously handled.
