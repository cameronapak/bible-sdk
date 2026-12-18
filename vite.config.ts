import { defineConfig } from "vite";
import { version } from "./package.json" with { type: "json" };

// `vite build` makes the drop-in browser script for script tags and CDNs.
// `vite build --mode lib` makes the ES module for bundlers, leaving dependencies to the bundler.
// `vite build --mode site` builds the homepage and docs separately from the published package.
export default defineConfig(({ mode, command }) => ({
  // Bible SDK reports its own version to YouVersion in X-YVP-Sdk.
  define: { __BIBLE_SDK_VERSION__: JSON.stringify(version) },
  publicDir: mode === "site" || command === "serve" ? "public" : false,
  envPrefix: ["VITE_", "YVP_"],
  server: { host: true, allowedHosts: true },
  plugins: [{
    name: "legacy-embed-filename",
    generateBundle(_options, bundle) {
      const embed = bundle["bible-sdk.js"];
      if (embed?.type === "chunk") {
        this.emitFile({ type: "asset", fileName: "scripture-inline.js", source: embed.code });
      }
    },
  }],
  build:
    mode === "site"
      ? { outDir: "dist-site", rolldownOptions: { input: ["index.html", "docs/index.html"] } }
      : mode === "lib"
        ? {
            emptyOutDir: false,
            lib: {
              entry: {
                index: "src/index.ts", data: "src/data.ts",
                "data/effect": "src/data-effect.ts",
                "ui/effect": "src/ui-effect.ts",
                "providers/ao-lab": "src/providers/ao-lab.ts",
                "providers/helloao": "src/providers/helloao.ts",
                "providers/youversion": "src/providers/youversion.ts",
                "providers/fetch-bible": "src/providers/fetch-bible.ts",
                "providers/bible-api": "src/providers/bible-api.ts",
                "providers/api-bible": "src/providers/api-bible.ts",
              },
              formats: ["es"], fileName: (_format, name) => `${name}.js`,
            },
            rolldownOptions: { external: [/^effect(?:\/|$)/, "grab-bcv", "sanitize-html"], output: { comments: { legal: true } } },
          }
        : {
            lib: { entry: "src/embed.ts", name: "BibleSDK", formats: ["iife"], fileName: () => "bible-sdk.js" },
            rolldownOptions: { output: { comments: { legal: true } } },
          },
}));
