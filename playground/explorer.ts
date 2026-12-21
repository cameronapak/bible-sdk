import "@faith-tools/sensible-ui/code";
import "../docs/search";
import { defineScripturePassage } from "../src/scripture-passage";

defineScripturePassage();
const form = document.querySelector("form")!;
const results = document.getElementById("search-results")!;
const inspector = document.getElementById("inspector")!;
const inspect = document.getElementById("inspect")!;
const mobile = matchMedia("(max-width: 820px)");
const tabs = [...inspector.querySelectorAll<HTMLButtonElement>("[role=tab]")];
const [json, code] = tabs;
const options = document.querySelector<HTMLDetailsElement>("#options")!;

function showInspector(open: boolean) {
  inspect.ariaExpanded = String(open);
  inspector.hidden = !open;
  document.getElementById("reader")!.inert = mobile.matches && open;
  inspect.lastChild!.textContent = mobile.matches && open ? "Close" : "Inspect";
}
inspect.onclick = () => {
  showInspector(!!inspector.hidden);
  if (!inspector.hidden) inspector.querySelector<HTMLButtonElement>("[aria-selected=true]")!.focus();
};
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !inspector.hidden && (mobile.matches || inspector.contains(document.activeElement))) {
    showInspector(false);
    inspect.focus();
  }
});
function sizeWorkspace() {
  options.open = !mobile.matches;
  showInspector(!mobile.matches);
}
mobile.onchange = sizeWorkspace;
sizeWorkspace();

function selectTab(selected: HTMLButtonElement) {
  for (const tab of tabs) {
    tab.tabIndex = tab === selected ? 0 : -1;
    tab.ariaSelected = String(tab === selected);
    document.getElementById(tab.getAttribute("aria-controls")!)!.hidden = tab !== selected;
  }
}
for (const tab of tabs) {
  tab.onclick = () => selectTab(tab);
  tab.onkeydown = event => {
    if (json.disabled) return;
    const next = event.key === "Home" ? json : event.key === "End" ? code
      : ["ArrowRight", "ArrowLeft"].includes(event.key) ? (tab === json ? code : json) : null;
    if (!next) return;
    event.preventDefault();
    selectTab(next);
    next.focus();
  };
}
function syncTabs() {
  options.querySelector("summary")!.textContent = [...options.querySelectorAll("select")]
    .filter(field => !field.parentElement!.hidden)
    .map(field => field.selectedOptions[0].textContent).join(" · ");
  json.disabled = form.dataset.mode === "unsupported";
  selectTab(json.disabled || code.ariaSelected === "true" ? code : json);
}
form.addEventListener("change", syncTabs);
syncTabs();

// Public-domain text from https://bereanbible.com/bsb.txt, independent of search provider data.
const excerpts: Record<string, string> = {
  "ROM.15.13": "Now may the God of hope fill you with all joy and peace as you believe in Him, so that you may overflow with hope by the power of the Holy Spirit.",
  "HEB.11.1": "Now faith is the assurance of what we hope for and the certainty of what we do not see.",
  "ROM.12.12": "Be joyful in hope, patient in affliction, persistent in prayer.",
  "JHN.14.27": "Peace I leave with you; My peace I give to you. I do not give to you as the world gives. Do not let your hearts be troubled; do not be afraid.",
  "PHP.4.7": "And the peace of God, which surpasses all understanding, will guard your hearts and your minds in Christ Jesus.",
  "ISA.26.3": "You will keep in perfect peace the steadfast of mind, because he trusts in You.",
  "1CO.13.4-7": "Love is patient, love is kind. It does not envy, it does not boast, it is not proud. It is not rude, it is not self-seeking, it is not easily angered, it keeps no account of wrongs. Love takes no pleasure in evil, but rejoices in the truth. It bears all things, believes all things, hopes all things, endures all things.",
  "JHN.3.16": "For God so loved the world that He gave His one and only Son, that everyone who believes in Him shall not perish but have eternal life.",
  "1JN.4.19": "We love because He first loved us.",
};

function applyTheme(passage: Element) {
  passage.setAttribute("theme", document.documentElement.classList.contains("dark") ? "dark" : "light");
}
document.getElementById("theme")!.onclick = () => {
  document.documentElement.classList.toggle("dark");
  results.querySelectorAll("bible-sdk-passage").forEach(applyTheme);
};

function addReadings() {
  if (form.dataset.mode !== "example") return;
  const topic = form.querySelector<HTMLButtonElement>(".examples [aria-pressed=true]")!.value;
  for (const row of results.querySelectorAll<HTMLElement>("[data-passage-id]")) {
    const id = row.dataset.passageId!;
    const quote = document.createElement("blockquote");
    for (const word of excerpts[id].split(/(\b\w+\b)/)) {
      if (word.toLowerCase() === topic) {
        const mark = document.createElement("mark");
        mark.textContent = word;
        quote.append(mark);
      } else quote.append(word);
    }
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    const source = document.createElement("small");
    source.textContent = "Load from AO Lab";
    summary.append(row.textContent!, source);
    details.append(summary);
    details.ontoggle = () => {
      if (!details.open) return;
      const passage = document.createElement("bible-sdk-passage");
      applyTheme(passage);
      passage.setAttribute("passage-id", id);
      passage.setAttribute("reference", "none");
      passage.setAttribute("red-letter", "off");
      details.append(passage);
      details.ontoggle = null;
    };
    row.replaceChildren(details, quote);
  }
}
results.addEventListener("render", addReadings);
addReadings();
