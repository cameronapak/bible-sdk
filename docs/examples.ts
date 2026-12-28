export const cdn = "https://cdn.jsdelivr.net/npm/@faith-tools/bible-sdk@0.20.1/dist/bible-sdk.js";
export const browserScript = `<script src="${cdn}"></script>`;

export const john316 = ["For God so loved the world that He gave", " His one and only", " Son, that everyone who believes in Him shall not perish but have eternal life."];
export const hope = ["ROM.15.13", "HEB.11.1", "ROM.12.12"];

export function inputCode(alphabetical = false) {
  return [`<bible-sdk-passage-input name="passage"${alphabetical ? ' book-order="alphabetical"' : ""}></bible-sdk-passage-input>`, browserScript];
}

export function versionCode(id = "BSB") {
  return [`<bible-sdk-version-input name="translation" value="${id}"></bible-sdk-version-input>`, browserScript];
}

export function passageCode(passageId: string, versionId: string, effect: boolean, uses?: readonly (typeof import("../src/data").usageKeys)[number][]) {
  const call = `client.getPassage({\n  passageId: ${JSON.stringify(passageId)},\n  versionId: ${JSON.stringify(versionId)},\n})`;
  return [
    ...(effect ? ['import { Effect } from "effect";'] : []),
    `import { createScriptureClient } from "@faith-tools/bible-sdk/data${effect ? "/effect" : ""}";`,
    ...(uses ? [
      'import { createAOLabProvider } from "@faith-tools/bible-sdk/providers/ao-lab";',
      "", "const client = createScriptureClient({", "  provider: createAOLabProvider({ verifyPassage: true }),", "});",
      `const usage = await client.getUsage({ versionId: ${JSON.stringify(versionId)} });`,
      "const required = [", ...uses.map(key => `  usage.${key},`), "];",
      "for (const decision of required) {",
      '  if (decision?.status !== "allowed") {',
      '    throw new Error(decision?.reason ?? "Check the edition license before use.");',
      "  }", "}", "",
    ] : ["", "const client = createScriptureClient();"]),
    `const passage = await ${effect ? `Effect.runPromise(${call})` : call};`,
    "", "console.log(passage.text);", "console.log(passage.attribution.text);",
    "for (const url of passage.attribution.urls) console.log(url);",
  ];
}

export const examples = {
  "ao-lab": { name: "Free Use Bible API" },
  "bible-api": { name: "bible-api.com" },
  youversion: { name: "YouVersion" },
  "fetch-bible": { name: "fetch.bible" },
  "api-bible": { name: "API.Bible" },
};

export function psalmCode(provider: keyof typeof examples) {
  if (provider === "api-bible") return `// Server only. Never bundle the private key.
import { createScriptureClient }
  from "@faith-tools/bible-sdk/data";
import { createApiBibleProvider }
  from "@faith-tools/bible-sdk/providers/api-bible";

const apiKey = process.env.API_DOT_BIBLE_API_KEY;
if (!apiKey) throw new Error("Set the API.Bible key.");
const client = createScriptureClient({
  provider: createApiBibleProvider({
    apiKey,
    defaultVersionId: "bba9f40183526463-01", // BSB
  }),
});
const passage = await client.getPassage({
  passageId: "PSA.119.105",
});`;

  const [factory, options, edition] = {
    "ao-lab": ["", "", "BSB"],
    "bible-api": ["createBibleApiProvider", "", "web"],
    youversion: ["createYouVersionProvider", '{\n  yvpPublicAppKey: "YOUR_PUBLIC_APP_KEY",\n}', "3034"],
    "fetch-bible": ["createFetchBibleProvider", "{\n  usage: { commercial: false },\n}", "eng_bsb"],
  }[provider];
  return `import { defineScripturePassage }
  from "@faith-tools/bible-sdk";
${factory ? `import { ${factory} }\n  from "@faith-tools/bible-sdk/providers/${provider}";\n` : ""}
defineScripturePassage();
const verse = document.createElement("bible-sdk-passage");
${factory ? `verse.bibleProvider = ${factory}(${options});\n` : ""}verse.setAttribute("bible-version-id", "${edition}");
verse.setAttribute("passage-id", "PSA.119.105");
verse.setAttribute("reference", "citation");
verse.setAttribute("verse-numbers", "hide");
document.body.append(verse);`;
}
