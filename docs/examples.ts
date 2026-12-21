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

export function psalmCode(provider: string, versionId: string) {
  const api = provider === "bible-api";
  return `import { defineScripturePassage }
  from "@faith-tools/bible-sdk";
${api ? 'import { createBibleApiProvider }\n  from "@faith-tools/bible-sdk/providers/bible-api";\n' : ""}
defineScripturePassage();
const verse = document.createElement("bible-sdk-passage");
${api ? "verse.bibleProvider = createBibleApiProvider();\n" : ""}verse.setAttribute("bible-version-id", "${versionId}");
verse.setAttribute("passage-id", "PSA.119.105");
verse.setAttribute("reference", "citation");
verse.setAttribute("verse-numbers", "hide");
document.body.append(verse);`;
}
