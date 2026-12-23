import { readFileSync, writeFileSync } from "node:fs";
import { buildBSBIndex } from "../src/bsb-snapshot.ts";

export { buildBSBIndex };

if (import.meta.main) {
  const { index } = buildBSBIndex(JSON.parse(readFileSync(process.argv[2], "utf8")));
  writeFileSync(process.argv[3], JSON.stringify(index));
  console.log(`${index.refs.length} verses, ${Object.keys(index.postings).length} words, revision ${index.revision}`);
}
