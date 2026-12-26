import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

const catalog = "https://bible.helloao.org/api/available_translations.json manual\n";
const books = "https://bible.helloao.org/api/DEMO/books.json error\n";

function run(args, status, requests) {
  const result = spawnSync(process.execPath, ["--import", "./test/transport.mjs", "dist/main.js", ...args], {
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe", "pipe"], timeout: 15000,
  });
  assert.equal(result.output[3], requests);
  assert.equal(result.status, status, result.stderr || result.stdout);
  if (status === 0 || status === 3) assert.equal(result.stderr, "");
  else assert.equal(result.stdout, "");
  return result;
}

test("help and argument errors work offline", () => {
  assert.match(run([], 0, "").stdout, /bible-sdk usage BSB/);
  const error = run(["usage", "DEMO", "--use", "typo", "--json"], 2, "");
  assert.equal(JSON.parse(error.stderr).error.code, "invalid_arguments");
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
