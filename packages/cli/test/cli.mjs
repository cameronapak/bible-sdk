import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

const catalog = "https://bible.helloao.org/api/available_translations.json manual\n";
const books = "https://bible.helloao.org/api/DEMO/books.json manual\n";

function run(args, status, requests) {
  const result = spawnSync(process.execPath, ["--import", "./test/transport.mjs", "dist/main.js", ...args], {
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe", "pipe"], timeout: 15000,
  });
  assert.equal(result.output[3], requests);
  assert.equal(result.status, status, result.stderr || result.stdout);
  if (status === 0 || (status === 3 && args[0] === "usage")) assert.equal(result.stderr, "");
  else assert.equal(result.stdout, "");
  return result;
}

test("help and argument errors work offline", () => {
  assert.match(run([], 0, "").stdout, /bible-sdk usage BSB/);
  const error = run(["usage", "DEMO", "--use", "typo", "--json"], 2, "");
  assert.equal(JSON.parse(error.stderr).error.code, "invalid_arguments");
});

test("explicit JSON booleans apply to command and parse errors", () => {
  for (const [args, status, requests] of [
    [["usage", "MISSING"], 4, catalog],
    [["usage", "DEMO", "--use", "typo"], 2, ""],
  ]) {
    assert.ok(JSON.parse(run([...args, "--json=true"], status, requests).stderr).error.code);
    assert.doesNotMatch(run([...args, "--json", "false"], status, requests).stderr, /^\{/);
  }
});

test("discovery reads only catalog or book metadata", () => {
  const versions = run(["versions", "demo", "--language", "es", "--json"], 0, catalog);
  assert.deepEqual(JSON.parse(versions.stdout).data.versions.map(v => v.id), ["DEMO"]);
  assert.match(run(["books", "--edition", "DEMO"], 0, books).stdout, /JHN  Example book/);
  const chapters = run(["chapters", "JHN", "--edition", "DEMO", "--json"], 0, books);
  assert.deepEqual(JSON.parse(chapters.stdout).data.chapters.map(c => c.passageId), ["JHN.2", "JHN.3"]);
});

test("reports preserve restrictions and credit; a targeted check succeeds only for allowed", () => {
  const report = run(["usage", "DEMO"], 0, catalog).stdout;
  assert.match(report, /commercial  prohibited/);
  assert.match(report, /Example credit/);
  assert.doesNotMatch(report, /\x1b/);
  const check = id => ["usage", id, "--use", "ai.prompt", "--json"];
  assert.equal(JSON.parse(run(check("DEMO"), 3, catalog).stdout).data.status, "unknown");
  assert.equal(JSON.parse(run(check("BSB"), 0, catalog).stdout).data.status, "allowed");
  assert.equal(JSON.parse(run(check("MISSING"), 4, catalog).stderr).error.code, "unavailable");
});

test("passage denial stops at the catalog, even for JSON and piped output", () => {
  const args = ["passage", "John 3:16", "--edition", "DEMO"];
  assert.match(run(args, 3, catalog).stderr, /No Scripture was requested/);
  assert.equal(JSON.parse(run([...args, "--json"], 3, catalog).stderr).error.code, "usage_blocked");
  assert.match(run(["passage", "JHN.3.16", "--edition", "opaque_42"], 3, catalog).stderr, /commercial: conditional/);
});

test("invalid references fail before any edition lookup", () => {
  run(["passage", "John 3:16 and John 4:1", "--edition", "DEMO"], 2, "");
  run(["passage", "JHN.3.16-2", "--edition", "MISSING"], 2, "");
});

test("a conflicting reference in a later chapter withholds the full range", () => {
  const requests = catalog + [3, 4].map(n => `https://bible.helloao.org/api/AAB/JHN/${n}.json manual\n`).join("");
  for (const reference of ["JHN.3.16-4.1", "John 3:16-4:1"]) {
    const error = run(["passage", reference, "--edition", "AAB"], 4, requests);
    assert.doesNotMatch(error.stderr, /Synthetic/);
  }
});

test("read only after approval, keep credit and withhold the entire range on a changed license", () => {
  const requests = catalog + "https://bible.helloao.org/api/BSB/JHN/3.json manual\n";
  const text = run(["passage", "John 3:16"], 0, requests).stdout;
  assert.match(text, /Synthetic\tverse\.\n\nBerean Standard Bible.*Free Use Bible API/);
  assert.ok(text.split("\n").includes("https://example.org/catalog"));
  run(["passage", "JHN.3.17"], 3, requests);
  const { data } = JSON.parse(run(["passage", "JHN.3.16", "--json"], 0, requests).stdout);
  assert.equal(data.text, "Synthetic\tverse.");
  assert.ok(data.attribution.urls.includes("https://example.org/catalog"));
  assert.ok(data.attribution.urls.includes("https://berean.bible/"));
  assert.ok(data.attribution.urls.includes("https://example.org/credit"));
  assert.equal(data.usage.redistribution.status, "allowed");
  const other = run(["passage", "John 3:16", "--edition", "AAB"], 0, catalog + "https://bible.helloao.org/api/AAB/JHN/3.json manual\n");
  assert.match(other.stdout, /Accessible Ancients Bible/);
  assert.ok(other.stdout.split("\n").includes("https://github.com/HelloAOLab"));
  assert.doesNotMatch(other.stdout, /Berean Standard Bible/);
  const error = run(["passage", "JHN.3.16-4.1", "--json"], 4, requests + "https://bible.helloao.org/api/BSB/JHN/4.json manual\n");
  assert.equal(JSON.parse(error.stderr).error.code, "invalid_response");
  assert.doesNotMatch(error.stderr, /Synthetic/);
});
