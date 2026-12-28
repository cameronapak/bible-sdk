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
  const prompt = JSON.parse(run(check("BSB"), 0, catalog).stdout).data;
  assert.equal(prompt.status, "allowed");
  assert.deepEqual(prompt.sources.map(s => s.label), ["Provider terms", "Edition license", "Publisher"]);
  assert.equal(JSON.parse(run(check("MISSING"), 4, catalog).stderr).error.code, "unavailable");
});

test("passage denial stops at the catalog, even for JSON and piped output", () => {
  const args = ["passage", "John 3:16", "--edition", "DEMO"];
  assert.match(run(args, 3, catalog).stderr, /No Scripture was requested/);
  assert.equal(JSON.parse(run([...args, "--json"], 3, catalog).stderr).error.code, "usage_blocked");
  for (const [id, reason] of [["unsupported", /notes/], ["unsafe", /publisher link/], ["conflict", /cannot keep the text out of AI systems/]]) {
    const error = run(["passage", "JHN.3.16", "--edition", id], 3, catalog).stderr;
    assert.match(error, /No Scripture was requested/);
    assert.match(error, reason);
  }
});

test("prose-only AI conditions stop explicit requests before any chapter lookup", () => {
  const check = run(["usage", "restricted", "--use", "ai.prompt", "--json"], 3, catalog);
  const { status, reason } = JSON.parse(check.stdout).data;
  assert.equal(status, "conditional");
  const args = ["passage", "JHN.3.16", "--edition", "restricted", "--require", "ai.prompt"];
  const error = run(args, 3, catalog).stderr;
  assert.ok(error.includes(reason));
  assert.match(error, /No AI processing/);
  assert.match(error, /No Scripture was requested/);
  assert.doesNotMatch(error, /Use the text in model context|allowed with conditions/);
  const controls = run(["passage", "JHN.3.16", "--edition", "controls", "--require", "ai.training"], 3, catalog);
  assert.doesNotMatch(controls.stderr, /\x1b/);
});

test("every explicitly required use must be allowed, even with a noncommercial declaration", () => {
  const args = ["passage", "JHN.3.16", "--edition", "personal", "--json", "--noncommercial"];
  const denied = run([...args, "--require", "ai.prompt,commercial"], 3, catalog);
  const { error } = JSON.parse(denied.stderr);
  assert.equal(error.code, "usage_blocked");
  assert.match(error.message, /commercial: prohibited/);
  assert.match(error.message, /ai.prompt: conditional.*Noncommercial only/);
  const flags = ["--require", "ai.prompt,ai.training", "--require", "offline,redistribution,cache,commercial"];
  const conditional = run(["passage", "JHN.3.16", "--edition", "credited", ...flags], 3, catalog);
  for (const key of ["commercial", "offline", "cache", "ai.prompt", "ai.training", "redistribution"]) {
    assert.ok(conditional.stderr.includes(`${key}: conditional`));
  }
  const requests = catalog + "https://bible.helloao.org/api/BSB/JHN/3.json manual\n";
  const result = run(["passage", "JHN.3.16", "--json", ...flags], 0, requests);
  assert.equal(JSON.parse(result.stdout).data.text, "Synthetic\tverse.");
  run([...args, "--require", "offline,typo"], 2, "");
  const unresolved = run(["passage", "JHN.3.16", "--edition", "DEMO", "--require", "offline,redistribution"], 3, catalog);
  assert.match(unresolved.stderr, /offline: unknown.*\nredistribution: unknown/);
});

test("noncommercial output requires an explicit purpose and complete credit", () => {
  const args = ["passage", "JHN.3.16", "--edition", "personal"];
  const requests = catalog + "https://bible.helloao.org/api/personal/JHN/3.json manual\n";
  assert.match(run(args, 3, catalog).stderr, /--noncommercial/);
  assert.match(JSON.parse(run([...args, "--json"], 3, catalog).stderr).error.message, /--noncommercial/);
  run([...args, "--noncommercial=false"], 3, catalog);
  for (const id of ["DEMO", "unsafe", "unsupported"]) {
    assert.doesNotMatch(run(["passage", "JHN.3.16", "--edition", id, "--noncommercial"], 3, catalog).stderr, /--noncommercial/);
  }
  const text = run([...args, "--noncommercial"], 0, requests).stdout;
  assert.match(text, /Example Translators.*CC BY-NC-ND 4.0/);
  assert.match(text, /noncommercial only/i);
  const { data } = JSON.parse(run([...args, "--noncommercial", "--json"], 0, requests).stdout);
  assert.equal(data.usage.commercial.status, "prohibited");
  assert.ok(data.attribution.urls.includes("https://creativecommons.org/licenses/by-nc-nd/4.0/"));
  assert.equal(data.text, "Synthetic\tverse.");
});

test("one details link can supply both credit and terms without inventing a license", () => {
  const args = ["passage", "JHN.3.16", "--edition", "linked"];
  const requests = catalog + "https://bible.helloao.org/api/linked/JHN/3.json manual\n";
  assert.match(run(args, 3, catalog).stderr, /This edition: Confirm a noncommercial purpose/);
  const text = run([...args, "--noncommercial"], 0, requests).stdout;
  assert.match(text, /Example Edition.*Free Use Bible API.*Noncommercial only.*unchanged/);
  assert.match(text, /See source for credits and AI processing terms/);
  assert.doesNotMatch(text, /CC BY|undefined/);
  const { data } = JSON.parse(run([...args, "--noncommercial", "--json"], 0, requests).stdout);
  assert.deepEqual(data.attribution.urls, ["https://example.org/credit", "https://bible.helloao.org/docs/"]);
  assert.ok(data.instructions.some(i => i.text === "See source for credits and AI processing terms."));
});

test("a credited reading does not require model training or unconditional redistribution", () => {
  for (const id of ["opaque_42", "credited"]) {
    const args = ["passage", "JHN.3.16", "--edition", id];
    const requests = catalog + `https://bible.helloao.org/api/${id}/JHN/3.json manual\n`;
    const text = run(args, 0, requests).stdout;
    assert.match(text, /Synthetic\tverse\.\n\nExample Translators/);
    const { data } = JSON.parse(run([...args, "--json"], 0, requests).stdout);
    assert.match(data.attribution.text, /Example Translators/);
    if (id === "credited") {
      assert.equal(data.usage.ai.training.status, "conditional");
      assert.equal(data.usage.redistribution.status, "conditional");
      for (const link of ["https://creativecommons.org/licenses/by/4.0/", "https://example.org/credit"]) {
        assert.ok(text.includes(link));
        assert.ok(data.attribution.urls.includes(link));
      }
    }
  }
});

test("a ShareAlike range keeps the wording, license, notices and source in both formats", () => {
  const args = ["passage", "JHN.3.17-4.1", "--edition", "shared"];
  const requests = catalog + [3, 4].map(n => `https://bible.helloao.org/api/shared/JHN/${n}.json manual\n`).join("");
  const text = run(args, 0, requests).stdout;
  const { data } = JSON.parse(run([...args, "--json"], 0, requests).stdout);
  assert.equal(data.text, "End of chapter.\n\nSynthetic verse.");
  assert.ok(text.includes(data.text));
  for (const label of ["© Example Translators. Revised 2025. No warranty.", "CC BY-SA 4.0"]) {
    assert.ok(text.includes(label));
    assert.ok(data.attribution.text.includes(label));
  }
  for (const url of ["https://creativecommons.org/licenses/by-sa/4.0/", "https://example.org/credit", "https://example.org/edition"]) {
    assert.ok(text.includes(url));
    assert.ok(data.attribution.urls.includes(url));
  }
  assert.match(text, /Plain text omits/);
  assert.ok(data.instructions.some(i => i.code === "plain-text-limits"));
  assert.equal(data.usage.ai.prompt.status, "conditional");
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
