import "@faith-tools/sensible-ui/code";
import "../docs/search";
import { defineScripturePassage } from "../src/scripture-passage";

defineScripturePassage();
const form = document.querySelector("form")!;
const query = form.querySelector<HTMLInputElement>("#search-query")!;
const live = form.querySelector<HTMLInputElement>("#search-live")!;
const results = form.querySelector<HTMLElement>("#search-results")!;
const mobile = matchMedia("(max-width: 760px)");

function applyTheme(passage: Element) {
  passage.setAttribute("theme", document.documentElement.classList.contains("dark") ? "dark" : "light");
}
document.getElementById("theme")!.onclick = () => {
  document.documentElement.classList.toggle("dark");
  results.querySelectorAll("bible-sdk-passage").forEach(applyTheme);
};
for (const button of form.querySelectorAll<HTMLButtonElement>(".examples button")) {
  button.onclick = () => {
    query.value = button.textContent!;
    form.requestSubmit();
  };
}

function resetView() {
  const available = !form.querySelector<HTMLElement>("#search-kind")!.parentElement!.hidden;
  query.disabled = !available;
  form.querySelector<HTMLInputElement>("[value=json]")!.disabled = !available;
  const views = form.elements.namedItem("view") as RadioNodeList;
  if (mobile.matches) views.value = "results";
  else if (!available) views.value = "code";
  else if (views.value === "results") views.value = "json";
}
mobile.addEventListener("change", resetView);
form.addEventListener("submit", resetView);
form.querySelector(".controls")!.addEventListener("change", resetView);
resetView();

function addReadingLinks() {
  if (live.checked) return;
  for (const row of results.querySelectorAll<HTMLElement>("[data-passage-id]")) {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    const action = document.createElement("small");
    action.textContent = "Read BSB via AO Lab";
    summary.append(row.textContent!, action);
    details.append(summary);
    details.ontoggle = () => {
      if (!details.open) return;
      const passage = document.createElement("bible-sdk-passage");
      applyTheme(passage);
      passage.setAttribute("passage-id", row.dataset.passageId!);
      passage.setAttribute("reference", "none");
      details.append(passage);
      details.ontoggle = null;
    };
    row.replaceChildren(details);
  }
}
results.addEventListener("render", addReadingLinks);
addReadingLinks();
