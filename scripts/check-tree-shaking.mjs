import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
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

const data = await build({ configFile: false, build: { write: false, rolldownOptions: { input: "scripts/data-consumer.js" } } });
const scan = await build({ configFile: false, build: { write: false, rolldownOptions: { input: "scripts/scan-consumer.js" } } });
for (const chunk of scan.output) {
  assert.doesNotMatch(chunk.code, /bible\.helloao\.org|api\.youversion\.com|matchMedia|scripture\.passage\.load/);
}
for (const chunk of [...chunks, ...data.output, ...scan.output]) {
  assert.equal(chunk.type, "chunk", "Default consumers should not emit index or Wasm assets");
  assert.ok(!chunk.moduleIds.some(id => id.includes("/effect/dist/ui/")), "Only components should load Effect UI");
  assert.ok(!chunk.moduleIds.some(id => /\/dist\/(search|offline)\.js$/.test(id)), "Local search and storage must be opt-in");
  assert.doesNotMatch(chunk.code, /qwertyuiopasdfghjkl|localSearch\.index|indexedDB\.open|DecompressionStream/);
}

// Search must be reachable from both sites without loading a provider at startup.
const site = await build({ mode: "site", build: { write: false } });
const scripts = site.output.filter((file) => file.type === "chunk");
for (const page of ["docs/index.html", "playground/index.html", "permissions/index.html", "permissions/finder.ts", "docs/passage.js", "docs/input.js", "docs/version.js", "docs/references.js", "docs/audio.ts"]) {
  const pageEntry = scripts.find((file) => file.facadeModuleId?.endsWith(`/${page}`));
  assert.ok(pageEntry, `Missing ${page} entry`);
  const startup = new Set([pageEntry.fileName]);
  for (const name of startup) {
    const chunk = scripts.find((file) => file.fileName === name);
    for (const dependency of chunk.imports) startup.add(dependency);
  }
  const initial = scripts.filter(file => startup.has(file.fileName));
  if (page === "permissions/finder.ts") {
    assert.ok(initial.some(file => file.moduleIds.some(id => id.endsWith("/src/providers.ts"))),
      "The production permissions finder must retain its catalog provider");
    continue;
  }
  if (page === "docs/audio.ts") {
    assert.ok(initial.some(file => file.moduleIds.some(id => id.endsWith("/src/scripture-passage.ts"))),
      "The audio player demo must retain passage and audio registration");
    continue;
  }
  assert.deepEqual(initial.flatMap(file => file.moduleIds).filter(id => /\/(docs\/search|src\/(providers|data|runtime|version-input|passage-input|scripture-passage|card))\.ts$/.test(id)), []);
  if (!page.endsWith(".html")) continue;
  const lazy = initial.flatMap(file => file.dynamicImports);
  const feature = page === "permissions/index.html" ? "/permissions/finder.ts" : "/docs/search.ts";
  assert.ok(scripts.some(file => lazy.includes(file.fileName) && file.moduleIds.some(id => id.endsWith(feature))),
    `The production /${page} page must load ${feature} on demand`);
}

const sitemap = site.output.find(file => file.fileName === "sitemap.xml");
const urls = new JSDOM(sitemap.source, { contentType: "text/xml" }).window.document.querySelectorAll("loc");
const pages = new Map();
for (const loc of urls) {
  const url = new URL(loc.textContent);
  const file = site.output.find(item => item.fileName === `${url.pathname.slice(1)}index.html`);
  assert.ok(file, `Missing sitemap page ${url.pathname}`);
  assert.doesNotMatch(file.source, /__VITE_ASSET__|<!--ssg:|ampcode\.com\/w\//);
  const { document } = new JSDOM(file.source, { url }).window;
  assert.equal(document.querySelector("link[rel=canonical]").href, url.href);
  const theme = document.querySelector("header button#theme");
  assert.ok(theme?.getAttribute("aria-label")?.trim(), `Missing labeled theme button on ${url.pathname}`);
  // Docs link their CSS; home and Explorer inline it.
  const styles = Array.from(document.head.querySelectorAll('style, link[rel="stylesheet"]'), node =>
    node.href ? site.output.find(asset => `/${asset.fileName}` === new URL(node.href).pathname)?.source : node.textContent);
  assert.ok(styles.some(css => /--sheet\s*:/.test(css)),
    `Missing shared site theme on ${url.pathname}. Import src/site.css after Sensible UI.`);
  pages.set(url.pathname, document);
  for (const block of document.querySelectorAll('sensible-code[language="html"] pre code')) {
    if (!block.textContent.includes("<bible-sdk-")) continue;
    const example = JSDOM.fragment(block.textContent);
    const scripts = example.querySelectorAll('script[src$="/bible-sdk.js"]');
    assert.equal(scripts.length, 1, `Expected one Bible SDK script on ${url.pathname}`);
    assert.match(scripts[0].getAttribute("src"), /^https:\/\/cdn\.jsdelivr\.net\/npm\/@faith-tools\/bible-sdk@\d+\.\d+\.\d+\/dist\/bible-sdk\.js$/);
  }
  if (!url.pathname.startsWith("/docs/")) continue;
  assert.equal(document.querySelectorAll("main > section").length, 1);
  assert.equal(document.querySelector("#contents [aria-current=page]").href, url.href);
  const outline = document.querySelectorAll('nav[aria-label="On this page"] a');
  assert.ok(outline.length > 1, `Missing section links on ${url.pathname}`);
  for (const link of outline) {
    assert.ok(document.querySelector("main").contains(document.getElementById(link.hash.slice(1))), `Broken outline link ${link.href}`);
  }
  const subheading = document.querySelector("main > section > :is(h2,h3)");
  if (subheading) assert.equal(subheading.tagName, "H2", `Skipped heading level on ${url.pathname}`);
}
for (const doc of pages.values()) {
  for (const link of doc.querySelectorAll('a[href^="/docs/"], a[href^="/permissions/"]')) {
    if (link.pathname.endsWith(".md") && !link.hash) {
      assert.ok(readFileSync(`public${link.pathname}`, "utf8").trim(), `Empty Markdown document ${link.href}`);
      continue;
    }
    const target = pages.get(link.pathname);
    assert.ok(target && (!link.hash || target.getElementById(link.hash.slice(1))), `Broken docs link ${link.href}`);
    const edition = new URL(link.href).searchParams.get("translation");
    if (link.pathname === "/permissions/" && edition) {
      assert.ok([...target.querySelectorAll("[data-edition]")].some(node => node.dataset.edition === edition), `Unknown translation in ${link.href}`);
    }
  }
}
const guides = pages.get("/permissions/").querySelectorAll("#guidance [data-edition]");
assert.ok(guides.length);
for (const guide of guides) {
  const issue = new URL(guide.querySelector('a[href*="/issues/new?"]').href);
  assert.ok(issue.searchParams.get("title").includes(guide.dataset.edition.toUpperCase()));
  assert.ok(guide.querySelector('a[href$="/src/publisher-guidance.ts"]'));
}
assert.match(pages.get("/docs/").querySelector('sensible-code[language="js"] pre code').textContent, /createScriptureClient/);
assert.equal(pages.get("/docs/share/").querySelector("#share-demo a").href, "https://route.bible/rom.8.28-30");
assert.equal(pages.get("/").querySelectorAll("#example-code sensible-code pre code").length, 5);
assert.match(pages.get("/docs/reader/").querySelector("#reader-code code").textContent, /<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@faith-tools\/bible-sdk@[^"\s]+"><\/script>\s*<script>\s*function initReader/);
assert.match(pages.get("/docs/").querySelector("#credits").textContent, /Berean Standard Bible/);
