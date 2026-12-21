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

const tabs = [...form.querySelectorAll<HTMLButtonElement>("[role=tab]")];
const [readTab, jsonTab, codeTab] = tabs;

function selectTab(selected: HTMLButtonElement) {
  for (const tab of tabs) {
    const panel = document.getElementById(tab.getAttribute("aria-controls")!)!;
    tab.tabIndex = tab === selected ? 0 : -1;
    tab.setAttribute("aria-selected", String(tab === selected));
    panel.hidden = tab !== selected && !tab.hidden;
  }
}

for (const tab of tabs) {
  tab.onclick = () => selectTab(tab);
  tab.onkeydown = event => {
    const choices = tabs.filter(item => !item.hidden && !item.disabled);
    const index = choices.indexOf(tab);
    let next: HTMLButtonElement;
    switch (event.key) {
      case "ArrowRight": next = choices[(index + 1) % choices.length]; break;
      case "ArrowLeft": next = choices.at(index - 1)!; break;
      case "Home": next = choices[0]; break;
      case "End": next = choices.at(-1)!; break;
      default: return;
    }
    event.preventDefault();
    selectTab(next);
    next.focus();
  };
}

function resetView() {
  const available = !form.querySelector<HTMLElement>("#search-kind")!.parentElement!.hidden;
  query.disabled = jsonTab.disabled = !available;
  readTab.hidden = !mobile.matches;
  document.getElementById("read")!.role = mobile.matches ? "tabpanel" : "region";
  const inspector = !available || codeTab.ariaSelected === "true" ? codeTab : jsonTab;
  selectTab(mobile.matches ? readTab : inspector);
}
mobile.addEventListener("change", resetView);
form.addEventListener("submit", () => {
  resetView();
  document.getElementById("search-status")!.scrollIntoView({ block: "nearest" });
});
form.querySelector(".controls")!.addEventListener("change", resetView);
resetView();

function addReadingLinks() {
  if (live.checked) return;
  for (const row of results.querySelectorAll<HTMLElement>("[data-passage-id]")) {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    const id = document.createElement("small");
    id.textContent = row.dataset.passageId!;
    summary.append(row.textContent!, id);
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
