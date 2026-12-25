import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { createScriptureClient } from "@faith-tools/bible-sdk/data";
import { createEsvProvider } from "@faith-tools/bible-sdk/providers/esv";

// Human-run only. Never print upstream values, exceptions, credentials or response bodies.
async function promptToken() {
  const prompt = createInterface({
    input: process.stdin, terminal: true, historySize: 0,
    output: new Writable({ write(_chunk, _encoding, done) { done(); } }),
  });
  const cancel = new AbortController();
  prompt.once("SIGINT", () => cancel.abort());
  prompt.once("close", () => cancel.abort());
  try {
    process.stderr.write("Crossway application token (hidden): ");
    return await prompt.question("", { signal: cancel.signal });
  } finally {
    prompt.close();
    process.stderr.write("\n");
  }
}

async function validate() {
  if (!process.stdin.isTTY || !process.stdout.isTTY || !process.stderr.isTTY || process.env.CI || process.argv.length !== 2) {
    console.error("FAIL: Run manually in a private terminal without arguments or redirection.");
    return false;
  }
  let step = "Token entry";
  try {
    const provider = createEsvProvider({ apiKey: await promptToken() });
    const client = createScriptureClient({ provider });
    step = "Text: authentication, verse and ESV notice";
    const verse = await client.getPassage({ passageId: "JHN.3.16" });
    if (verse.reference !== "John 3:16" || !verse.text.trim() || !verse.attribution.text.includes("(ESV)")) throw new Error();
    console.log(`PASS: ${step}`);

    step = "HTML: chapter formatting and linked credit";
    const chapter = await provider.getPassage("ESV", "JHN.3");
    if (chapter.reference !== "John 3" || !/<p[ >]/.test(chapter.html) || !chapter.html.includes("scripture-verse-number") ||
        /<(script|iframe|style|link|img)\b/i.test(chapter.html) ||
        !chapter.attributionHtml?.includes('href="https://www.esv.org/"') || !chapter.attributionHtml.includes("(ESV)")) throw new Error();
    console.log(`PASS: ${step}`);

    step = "Cross-chapter range";
    const range = await client.getPassage({ passageId: "JHN.3.36-4.2" });
    if (range.reference !== "John 3:36-4:2" || !range.text.trim()) throw new Error();
    console.log(`PASS: ${step}`);

    step = "Search: references and pagination";
    const first = await client.search({ query: "hope", pageSize: 2 });
    if (!first.nextCursor) throw new Error();
    const second = await client.search({ cursor: first.nextCursor });
    for (const page of [first, second]) {
      if (page.versionId !== "ESV" || page.items.length !== 2 || page.items.some(hit => !hit.passageId ||
          Object.keys(hit).some(key => !["sourceId", "reference", "passageId"].includes(key)))) throw new Error();
    }
    console.log(`PASS: ${step}`);
    return true;
  } catch (error) {
    const reason = new Map([
      ["authentication", "Check the token and application approval."],
      ["rate_limit", "Quota reached. Try later."],
      ["invalid_response", "Unexpected response, range or notice."],
      ["network", "Network failure."], ["timeout", "Request timed out."],
    ]).get(error?.code);
    console.error(`FAIL: ${step}${reason ? `. ${reason}` : ""}`);
    return false;
  }
}

if (!await validate()) process.exitCode = 1;
