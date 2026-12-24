# ADR 0007: Build with Effect. Deliver through web standards.

- Date: 2026-12-24
- Status: Accepted. Supersedes the deferral of Effect UI in [ADR 0002](0002-effect-native-architecture.md), decision 5. The provider and public API decisions still apply.
- Scope: New and migrated SDK components. [ADR 0004](0004-static-site-effect-ui.md) covers the site's static examples separately.

Effect owns application behavior. Web Components connect that behavior to the browser. A developer can keep using HTML, CSS and ordinary JavaScript without knowing which renderer a component uses. This decision authorizes incremental migration. It changes no shipped component.

## Each decision has one owner

- **Effect** runs provider operations, validates data with Schema and applies shared permission, attribution and reporting rules. Tie requests, subscriptions, listeners and expiry timers to the resource or mount that owns them. Interrupt obsolete work and close its scope on replacement or disconnect.
- **Effect UI** owns component state and transitions. Use Schema-typed models and messages, pure updates and views, and scoped effects for work outside the view. For example, the audio model decides whether a toggle can retry a failed load. The provider determines whether the recording may play. Rendering a button never grants access or reports a second use.
- **The custom element** registers tags, translates properties and attributes into inputs, and delivers the existing DOM events. Keep `ElementInternals`, focus, user activation, media operations, shadow DOM and synchronous accessibility updates here. Read the model rather than maintaining a second copy of its state.

Keep hand-written hosts. `BrowserHost.defineElement` alone does not preserve our form association, event names, property reflection or idempotent registration. Mount Effect UI inside the host where it can own the DOM. Keep publisher markup on the adapter's safe `PassageDisplay` path, including notes, formatting and links.

Effect UI can update its model before it updates the DOM. In the passage input experiment, ArrowDown selected John immediately, but `aria-selected` stayed unset until the next microtask. The host must reflect the model's selection and `aria-activedescendant` together before returning from the key handler. Test both immediately and after rendering.

## Keep the runtime private and load it on demand

We accept the risk that the Effect team may change experimental `effect/ui` APIs in a minor release. Use Effect UI for new and migrated component internals now, without waiting for a stable designation. Bible SDK owns the upgrade work. Keep renderer types and lifecycle out of stable public signatures and DOM event details.

The optional `/ui/effect` bindings let Effect UI apps use the same elements. Components must not import those bindings to render themselves.

Lazy-load optional views without delaying registration, losing pre-upgrade properties or missing the first interaction. Keep data and reference-only consumers free of the UI runtime. If a split would break the standalone script or a synchronous contract, retain that path and record the cost.

In the six-component lab with Effect 4.2.1, the native build loaded 133,372 bytes of gzipped JavaScript. The version with Effect UI views loaded 166,541 bytes. Moving more interaction state into Effect UI brought it to 167,215 bytes. These totals include the reference finder and exclude optional QR generation, media and provider responses. The lab shared one UI runtime. Its measurements are evidence for trying the design, not a release budget or proof of full parity.

## Migrate one component at a time

Start with the shared audio player in standalone and embedded passages. Keep unrelated fixes independent of migration. Leave the existing implementation in place until the candidate meets these checks:

1. Run the same public contract tests before and after, then `pnpm check`. Preserve tag aliases, repeated registration, properties and getters such as `passage.audio`, event names, timing and payloads, form behavior, CSS variables and shadow parts.
2. Run the [browser checks](../../AGENTS.md#verifying-ui) for the affected states. Exercise keyboard and focus behavior, loading, failure, recovery, disconnect and reconnect. Check that locale or layout changes preserve state without refetching or reporting another view.
3. Verify [Scripture stewardship](0006-scripture-stewardship.md) through the real component. Switch resources, check supplied and missing credits, and exercise expiry, withdrawal and stale responses. For audio, also verify no autoplay, timed clips, chapter fallback before playback and coordination across players.
4. Compare packed consumer builds before and after. Report initial JavaScript, first use, shared chunks and the standalone script separately. Check that `findReferences` brings in neither a provider nor a UI renderer, and that multiple components share one runtime.

If a check fails, narrow the migration or keep the affected browser operation in the host. Remove the replaced path once the new one passes. Recheck these boundaries when upgrading experimental Effect UI APIs.
