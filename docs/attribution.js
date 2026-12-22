import { createScriptureClient } from "../src/data";
import { renderAttribution } from "../src/index";

export async function showPassage() {
  const client = createScriptureClient();
  const reference = document.querySelector("#reference");
  const verse = document.querySelector("#verse");
  const credit = document.querySelector("#credits");

  try {
    const passage = await client.getPassage({ passageId: "JHN.3.16" });
    reference.textContent = `${passage.reference} · ${passage.version.abbreviation}`;
    verse.dir = passage.display.direction ?? "auto";
    verse.textContent = passage.text;
    renderAttribution(credit, passage.attribution);
  } catch {
    reference.textContent = "Could not load John 3:16. Reload the page to try again.";
  } finally {
    reference.removeAttribute("aria-busy");
  }
}
