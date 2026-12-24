# Generate the site's initial examples with Effect UI

The site serves static files. Use `HtmlServer.renderToHtml` in Vite for examples that otherwise need browser code to draw their first state. Generate the same markup in development. Use only reviewed public-domain examples with their credits, never a reader's state or a network request at build time.

The site build uses `effect/ui/html` in Node only. Native controls and links work as HTML, and the browser upgrades the demos without shipping a second UI runtime or serialized application state. [ADR 0007](0007-effect-ui-web-components.md) separately governs the SDK components that run in those demos.

Inline the homepage and Explorer styles. Documentation pages share one cacheable stylesheet. Each top-level section in the manual produces a static page with its own canonical URL, title, description, links and sitemap entry. The docs landing page maps old bookmarks to these URLs before first paint, since URL fragments never reach the server.

Render code examples as HTML with the same Sugar High syntax highlighting as Sensible UI. The browser adds copy controls without replacing the highlighted text. The local Sensible UI patch bridges support for pre-rendered code until a release includes it. Only interactive examples load their SDK modules.
