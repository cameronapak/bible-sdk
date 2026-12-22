# Generate the site's initial examples with Effect UI

The site serves static files. Use `HtmlServer.renderToHtml` in Vite for examples that otherwise need browser code to draw their first state. Generate the same markup in development. Use only reviewed public-domain examples with their credits, never a reader's state or a network request at build time.

This narrows ADR 0002's import restriction: the site build may import `effect/ui/html` outside `src/ui-effect.ts`. The renderer runs in Node only. The SDK's public entries and hand-written custom elements stay unchanged. Native controls and links work as HTML, and the browser upgrades the demos without shipping a second UI runtime or serialized application state.

Inline the site's compiled page styles so first paint needs no stylesheet round trip. This trades some repeated CSS across the three documents for a predictable cold load. Docs sections share a single document because URL fragments are never sent to the server.
