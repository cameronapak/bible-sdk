// Only offer editions reviewed for this public demo. Catalog membership alone is not permission.
export const sources = {
  "ao-lab": {
    name: "AO Lab",
    editions: [
      ["BSB", "Berean Standard Bible", "https://berean.bible/terms.htm"],
      ["eng_asv", "American Standard Version", "https://ebible.org/Scriptures/details.php?id=eng-asv"],
      ["eng_web", "World English Bible Classic", "https://ebible.org/Scriptures/details.php?id=eng-web"],
    ],
  },
  "bible-api": {
    name: "bible-api.com",
    editions: [
      ["web", "World English Bible"],
      ["asv", "American Standard Version"],
      ["bsb", "Berean Standard Bible"],
    ],
  },
} as const;

export const examples = {
  ...sources,
  youversion: { name: "YouVersion" },
  "fetch-bible": { name: "fetch.bible" },
  "api-bible": { name: "API.Bible" },
};

export function psalmCode(provider: keyof typeof examples, versionId?: string) {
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
    "ao-lab": ["", "", sources["ao-lab"].editions[0][0]],
    "bible-api": ["createBibleApiProvider", "", sources["bible-api"].editions[0][0]],
    youversion: ["createYouVersionProvider", '{\n  yvpPublicAppKey: "YOUR_PUBLIC_APP_KEY",\n}', "3034"],
    "fetch-bible": ["createFetchBibleProvider", "{\n  usage: { commercial: false },\n}", "eng_bsb"],
  }[provider];
  return `import { defineScripturePassage }
  from "@faith-tools/bible-sdk";
${factory ? `import { ${factory} }\n  from "@faith-tools/bible-sdk/providers/${provider}";\n` : ""}
defineScripturePassage();
const verse = document.createElement("bible-sdk-passage");
${factory ? `verse.bibleProvider = ${factory}(${options});\n` : ""}verse.setAttribute("bible-version-id", "${versionId ?? edition}");
verse.setAttribute("passage-id", "PSA.119.105");
verse.setAttribute("reference", "citation");
verse.setAttribute("verse-numbers", "hide");
document.body.append(verse);`;
}
