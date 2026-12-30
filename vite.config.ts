import { defineConfig } from "vite";
import pkg from "./package.json" with { type: "json" };
import { site } from "./scripts/site.ts";

// `vite build` makes the drop-in browser script for script tags and CDNs.
// `vite build --mode lib` makes the ES module for bundlers, leaving dependencies to the bundler.
// `vite build --mode site` builds the homepage and docs separately from the published package.
export default defineConfig(({ mode, command }) => ({
  // Bible SDK reports its own version to YouVersion in X-YVP-Sdk.
  define: {
    __BIBLE_SDK_VERSION__: JSON.stringify(pkg.version),
    __BIBLE_SDK_BROWSER__: JSON.stringify(command === "build" && mode !== "lib"),
  },
  publicDir: mode === "site" || command === "serve" ? "public" : false,
  server: { host: true, allowedHosts: true },
  plugins: [(mode === "site" || command === "serve") && site, {
    name: "distribution-notices",
    async generateBundle(_options, bundle) {
      if (mode === "lib") return; // npm includes the notices alongside LICENSE.md.
      const notices = await this.fs.readFile("THIRD_PARTY_NOTICES.md", { encoding: "utf8" });
      if (mode === "site") {
        this.emitFile({ type: "asset", fileName: "THIRD_PARTY_NOTICES.md", source: `${notices}\n[Site dependency licenses](./DEPENDENCY_LICENSES.md)\n` });
        return;
      }
      const embed = bundle["bible-sdk.js"];
      if (embed?.type === "chunk") {
        // Standalone script users don't receive the npm package's license files.
        embed.code += `\n/*!\n${notices}\n*/\n`;
        this.emitFile({ type: "asset", fileName: "scripture-inline.js", source: embed.code });
      }
    },
  }],
  build:
    mode === "site"
      ? { outDir: "dist-site", license: { fileName: "DEPENDENCY_LICENSES.md" }, rolldownOptions: { input: ["index.html", "docs/index.html", "permissions/index.html", "why/index.html", "privacy/index.html", "playground/index.html", "customize/index.html", "customize/sermon.html"] } }
      : mode === "lib"
        ? {
            emptyOutDir: false,
            lib: {
              entry: {
                index: "src/index.ts", data: "src/data.ts",
                server: "src/server.ts",
                // Let bundlers omit unrelated view initializers from root imports.
                find: "src/find.ts",
                scan: "src/scan.ts",
                audio: "src/scripture-audio.ts",
                passage: "src/scripture-passage.ts",
                "passage-input": "src/passage-input.ts",
                "version-input": "src/version-input.ts",
                share: "src/share.ts",
                "data/effect": "src/data-effect.ts",
                search: "src/local-search.ts",
                offline: "src/offline.ts",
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
            rolldownOptions: { external: [/^effect(?:\/|$)/, "entities/decode", "grab-bcv", "parse5", "sanitize-html", "uqr"], output: { comments: { legal: true } } },
          }
        : {
            lib: { entry: "src/embed.ts", name: "BibleSDK", formats: ["iife"], fileName: () => "bible-sdk.js" },
            rolldownOptions: { output: { comments: { legal: true } } },
          },
}));
