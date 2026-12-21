import "@faith-tools/sensible-ui/code";
import "../docs/search";
import { defineScripturePassage } from "../src/scripture-passage";
import { defineVersionInput } from "../src/version-input";
import { createScriptureClient, ScriptureError, type ScripturePassage } from "../src/data";
import { passageError } from "../src/passage-error";
import { tryParsePassage } from "grab-bcv";
import { showCode } from "../docs/code";
import { configureComponents } from "./components";

defineScripturePassage();
defineVersionInput();
const form = document.getElementById("search-playground")!;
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
  if (!inspector.hidden) inspector.querySelector<HTMLButtonElement>("#embed:not([hidden]) button:not([aria-pressed]), .views:not([hidden]) [aria-selected=true]")?.focus();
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
  json.disabled = !form.hidden && form.dataset.mode === "unsupported";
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
  if (document.querySelector("#builder:not([hidden]) #type-controls:not([hidden])")) configureComponents(true, passageId, versionId);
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

const client = createScriptureClient();
const address = document.querySelector<HTMLInputElement>("#address")!;
const reading = document.getElementById("reading")!;
const status = document.getElementById("load-status")!;
const response = document.getElementById("passage-json")!;
const read = document.querySelector<HTMLButtonElement>("#reference button")!;
const translation = document.getElementById("translation")!;
let versionId = "BSB";
let passageId = "JHN.3.16";
let revision = 0;
reading.querySelector("blockquote")!.textContent = excerpts[passageId];
response.textContent = "Choose Read to inspect the live AO Lab response.";

function passageCode() {
  if (address.ariaInvalid === "true") return;
  const effect = document.querySelector("#search-style button:last-child")!.ariaPressed === "true";
  const call = `client.getPassage({\n  passageId: ${JSON.stringify(passageId)},\n  versionId: ${JSON.stringify(versionId)},\n})`;
  showCode("passage-code", "js", [
    ...(effect ? ['import { Effect } from "effect";'] : []),
    `import { createScriptureClient } from "@faith-tools/bible-sdk/data${effect ? "/effect" : ""}";`,
    "", "const client = createScriptureClient();",
    `const passage = await ${effect ? `Effect.runPromise(${call})` : call};`,
    "", "console.log(passage.text);", "console.log(passage.attribution.text);",
  ]);
}
document.getElementById("search-style")!.addEventListener("click", passageCode);
passageCode();

function display(passage: ScripturePassage) {
  const heading = reading.querySelector("h2")!;
  const edition = document.createElement("small");
  edition.textContent = passage.version.title;
  heading.replaceChildren(passage.reference, " ", edition);
  const text = reading.querySelector("blockquote")!;
  text.textContent = passage.text;
  text.lang = passage.display.language ?? "";
  text.dir = passage.display.direction ?? "auto";
  const credit = reading.querySelector("p")!;
  credit.textContent = passage.attribution.text;
  for (const url of new Set(passage.attribution.urls)) {
    if (!/^https?:\/\//i.test(url)) continue;
    const link = document.createElement("a");
    link.href = url;
    const node = [...credit.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent?.includes(url));
    if (node) {
      const [before, after] = node.textContent!.split(url);
      link.textContent = url;
      node.replaceWith(before, link, after);
    } else {
      link.textContent = link.hostname;
      credit.append(" · ", link);
    }
  }
  const rules = passage.licenses[0]?.restrictions;
  const guidance = [rules?.publicDomain === true ? "AO Lab lists this edition as public domain." : "Check the publisher’s license for this edition."];
  for (const [key, label] of [["commercialUse", "Commercial use"], ["derivatives", "Adaptations"]]) {
    if (rules?.[key] === "allowed") guidance.push(`${label}: allowed by the listed license.`);
    if (rules?.[key] === "not-allowed") guidance.push(`${label}: not allowed by the listed license.`);
  }
  for (const note of passage.instructions) if (note.code === "translation-license-notes") guidance.push(note.text);
  document.getElementById("license")!.textContent = guidance.join(" ");
  reading.querySelector("summary")!.textContent = `Using ${passage.version.abbreviation}`;
  reading.hidden = false;
  showCode("passage-json", "json", [JSON.stringify(passage, null, 2)]);
}

async function lookup() {
  const current = ++revision;
  const parsed = tryParsePassage(address.value.trim().replace(/[–—]/g, "-"));
  address.ariaInvalid = String(!parsed.ok || parsed.value.rangeType === "cross_reference");
  reading.hidden = true;
  response.textContent = "No passage loaded.";
  read.ariaBusy = "false";
  if (!parsed.ok || parsed.value.rangeType === "cross_reference") {
    status.textContent = parsed.ok ? "Split this range into separate chapters, then read one at a time."
      : "Enter a reference like Romans 8:28–30. For a word like hope, choose Search.";
    document.getElementById("passage-code")!.textContent = status.textContent;
    return;
  }
  passageId = parsed.value.canonical;
  passageCode();
  read.ariaBusy = "true";
  status.textContent = "Reading from AO Lab…";
  try {
    const passage = await client.getPassage({ versionId, passageId });
    if (current !== revision) return;
    display(passage);
    status.textContent = "";
  } catch (error) {
    if (current === revision) status.textContent = error instanceof ScriptureError
      ? passageError[error.code] : "Couldn’t load this passage. Refresh the page and try again.";
  } finally {
    if (current === revision) read.ariaBusy = "false";
  }
}
document.getElementById("reference")!.onsubmit = event => {
  event.preventDefault();
  void lookup();
};
translation.querySelector("button")!.onclick = () => {
  const picker = document.createElement("bible-sdk-version-input");
  picker.setAttribute("aria-label", "Translation");
  picker.addEventListener("scripture-versions-load", () => picker.focus(), { once: true });
  picker.addEventListener("change", event => {
    versionId = (event as CustomEvent).detail.bibleVersionId;
    void lookup();
  });
  translation.replaceChildren(picker);
};

function navigate() {
  const search = location.hash === "#search" || (!location.hash && /[?&](topic|provider|kind)=/.test(location.search));
  const components = location.hash === "#components";
  configureComponents(components, passageId, versionId);
  document.getElementById("embed")!.hidden = !components;
  inspector.querySelector<HTMLElement>(".views")!.hidden = components;
  form.hidden = !search;
  document.getElementById("lookup")!.hidden = search || components;
  for (const link of document.querySelectorAll<HTMLAnchorElement>("#reader nav a")) {
    link.ariaCurrent = link.hash === (search ? "#search" : components ? "#components" : "#passage") ? "page" : null;
  }
  for (const name of ["json-label", "search-json", "search-code"]) document.getElementById(name)!.hidden = !search;
  for (const name of ["passage-label", "passage-json", "passage-code"]) document.getElementById(name)!.hidden = search;
  const live = document.querySelector<HTMLInputElement>("#search-live")!;
  if (!search && live.checked) live.click();
  document.getElementById("guide")!.setAttribute("href", search ? `/docs/${location.search}#search` : components ? "/docs/#passage" : "/docs/#data-sdk");
  syncTabs();
  selectTab(search && !json.disabled ? json : code);
  if (components) document.getElementById("snippet")!.hidden = true;
  if (mobile.matches) showInspector(false);
  inspector.scrollTop = 0;
}
window.addEventListener("hashchange", navigate);
navigate();
