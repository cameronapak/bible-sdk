# ADR 0003: Localize the interface independently of Scripture

- Date: 2026-12-21
- Status: Accepted
- Scope: The shared interface used by the script, custom elements, Scripture cards and Effect UI bindings.

A Spanish page can show a Hebrew Bible with an English publisher notice. Changing the interface must not change the edition, reinterpret a passage ID, or translate the publisher's words. A single mutable current language would also leak between components or concurrent server requests.

## Decision

1. Resolve a locale for each view, following its own `lang`, explicit SDK locale, inherited HTML language (including shadow hosts), browser preferences, then English. A card follows its reference link. Match canonical language tags by [lookup](https://www.rfc-editor.org/rfc/rfc4647#section-3.4). Keep the picker's `language` filter and provider search language independent.
2. Use Effect for scoped locale configuration, loading, sharing and validating catalogs, fallback and cleanup. Bind configuration at the render boundary: independent Effect runners do not inherit the caller's services. Keep the default English catalog synchronous. Load additional catalogs on demand in module builds. Keep the standalone script self-contained for offline and CSP-restricted sites. Revisit separate script assets as the language set grows.
3. Use a typed catalog of complete messages with named slots. Validate application overrides with Effect Schema. Use native [Intl](https://tc39.es/ecma402/) plural rules and numbers. Never evaluate translations as markup. Insert links and isolated bidirectional text as nodes. Keep the same interface available to hosts with their own translation systems, without requiring Effect or an additional i18n runtime.
4. Localize only SDK-owned presentation: controls, accessible names, form feedback, counts, reader-safe errors by code, note labels and attribution connectors. Preserve every required notice, license, warning and link. Providers identify localizable parts at construction. Leave opaque custom markup intact. Keep raw diagnostics and data contracts stable.
5. Update mounted views without repeating provider requests, renewing expiry, reporting another view, or changing form state. Keep locale-dependent strings out of shared provider caches. Follow [ADR 0002](0002-effect-native-architecture.md): ordinary custom elements, one implementation, no localization runtime in parser-only or data-only consumers.

## Consequences

English, Spanish, Arabic and Japanese exercise multiple scripts, word orders and plural systems. Check catalog completeness, fallback, mixed directions, dynamic language changes and isolation across adjacent views. A catalog failure must not suppress Scripture. Prefer the built-in message over a broken override.

Book names belong to the edition. Use its existing reference or build one from the source’s book name and the selected chapter and verses. Never translate book names in an interface catalog. An application can give the passage input its edition’s `listBooks` result without a second discovery request. Without a selected edition the standalone input retains its English parser. Matching these titles in the input does not change page-wide reference detection, supported books or versification.

Preserve provider language names and canonical IDs. Do not translate legal prose, Scripture, notes or search results. Consider a full message formatter only when the catalog needs more than named slots and cardinal counts.
