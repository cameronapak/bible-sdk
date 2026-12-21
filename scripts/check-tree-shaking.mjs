import assert from "node:assert/strict";
import { build } from "vite";

// Resolve the package's own root export after building, without the site's Vite config.
const { output } = await build({
  configFile: false,
  build: {
    write: false,
    rolldownOptions: { input: "scripts/find-consumer.js" },
  },
});

const chunks = output.filter((file) => file.type === "chunk");
assert.equal(chunks.length, 1, "findReferences should emit no lazy chunks");
const [entry] = chunks;
assert.ok(entry.moduleIds.some((id) => id.endsWith("/dist/find.js")), "The consumer must include the parser");
assert.deepEqual(entry.moduleIds.filter((id) => /\/node_modules\/effect\/|\/dist\/(providers|runtime)\b/.test(id)), []);
assert.doesNotMatch(entry.code, /bible\.helloao\.org|api\.youversion\.com|matchMedia|bible-sdk-(passage|version-input)/);

// The playground can land in a shared chunk, but the docs must load it at startup.
const site = await build({ mode: "site", build: { write: false } });
const scripts = site.output.filter((file) => file.type === "chunk");
const docs = scripts.find((file) => file.facadeModuleId?.endsWith("/docs/index.html"));
assert.ok(docs, "Missing docs entry");
const startup = new Set([docs.fileName]);
for (const name of startup) {
  const chunk = scripts.find((file) => file.fileName === name);
  for (const dependency of chunk.imports) startup.add(dependency);
}
assert.ok(scripts.some((file) => startup.has(file.fileName) && file.moduleIds.some((id) => id.endsWith("/docs/search.ts"))),
  "The production docs must initialize the search playground");
