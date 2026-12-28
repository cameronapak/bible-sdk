import { readFileSync, writeFileSync } from "node:fs";
import { apiBibleFums, apiBibleTerms, apiBibleUsage, usageDecisions, youVersionUsage } from "../src/usage.ts";

const api = apiBibleUsage();
const { commercial, cache } = usageDecisions(api);
const youVersion = usageDecisions(youVersionUsage());
const links = (decision: typeof commercial) => decision.sources.map(s => `[${s.label}](${s.url})`).join(" · ");
const guidance = `<!-- provider-guidance -->
- ${youVersion.commercial.reason} ${links(youVersion.commercial)}. Browser requests use a persistent installation ID when local storage works. Check [publisher, AI, reporting and public app key requirements](https://bible-sdk.com/docs/providers/#youversion-requirements).
- API.Bible: ${commercial.reason} ${links(commercial)}.
- API.Bible: ${api.cache.reason} ${links(cache)}.
- API.Bible: ${api.reporting.text} [FUMS reporting](${apiBibleFums}). A fetch or \`scripture-load\` isn't a view. Sanitize publisher HTML and keep attribution and linked notices. Check [DRM, territory, messaging and AI restrictions](${apiBibleTerms}).
<!-- /provider-guidance -->`;

const readme = readFileSync("README.md", "utf8");
const block = /<!-- provider-guidance -->[\s\S]*?<!-- \/provider-guidance -->/;
if (!block.test(readme)) throw new Error("Missing README provider guidance markers");
const next = readme.replace(block, () => guidance);
if (next !== readme) {
  if (process.argv.includes("--check")) throw new Error("Refresh README provider guidance with node scripts/sync-provider-guidance.ts");
  writeFileSync("README.md", next);
}
