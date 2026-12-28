import "@faith-tools/sensible-ui/code";
import type { createScriptureClient, ScripturePassage, VersionUsage } from "../src/data";
import { renderAttribution } from "../src/attribution";
import { passageError } from "../src/passage-error";
import { showCode } from "../docs/code";
import { passageCode as passageExample } from "../docs/examples";

let configureComponents: typeof import("./components").configureComponents | undefined;
let searchReady = false;
const form = document.getElementById("search-playground")!;
const results = document.getElementById("search-results")!;
const inspector = document.getElementById("inspector")!;
const inspect = document.getElementById("inspect")!;
const mobile = matchMedia("(max-width: 820px)");
const tabs = [...inspector.querySelectorAll<HTMLButtonElement>("[role=tab]")];
const [json, code] = tabs;
const options = document.querySelector<HTMLDetailsElement>("#options")!;

window.addEventListener("vite:preloadError", () => {
  read.ariaBusy = "false";
  status.textContent = "";
  const notice = document.createElement("p");
  notice.role = "alert";
  notice.textContent = "Couldn’t load this feature. Refresh the page and try again.";
  document.querySelector("#reader nav")!.after(notice);
}, { once: true });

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
  "JHN.3.16": document.querySelector("#reading blockquote")!.textContent,
  "1JN.4.19": "We love because He first loved us.",
};

function applyTheme(passage: Element) {
  passage.setAttribute("theme", document.documentElement.classList.contains("dark") ? "dark" : "light");
}
document.getElementById("theme")!.onclick = () => {
  document.documentElement.classList.toggle("dark");
  results.querySelectorAll("bible-sdk-passage").forEach(applyTheme);
  if (document.querySelector("#builder:not([hidden]) #type-controls:not([hidden])")) configureComponents?.(true, passageId, versionId);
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
    source.textContent = "Load from the Free Use Bible API";
    summary.append(row.textContent!, source);
    details.append(summary);
    details.ontoggle = async () => {
      if (!details.open) return;
      const { defineScripturePassage } = await import("../src/scripture-passage");
      if (!details.isConnected || !details.open || !details.ontoggle) return;
      defineScripturePassage();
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

let client: ReturnType<typeof createScriptureClient> | undefined;
const address = document.querySelector<HTMLInputElement>("#address")!;
const reading = document.getElementById("reading")!;
const status = document.getElementById("load-status")!;
const response = document.getElementById("passage-json")!;
const read = document.querySelector<HTMLButtonElement>("#reference button")!;
const translation = document.getElementById("translation")!;
let versionId = "BSB";
let passageId = "JHN.3.16";
let revision = 0;
response.textContent = "Choose Read to inspect the live Free Use Bible API response.";
const params = new URLSearchParams(location.search);
const edition = params.get("edition");
const chapter = params.get("chapter");
if (edition && /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(edition) && chapter && /^[A-Z0-9]{3}\.[1-9]\d{0,2}$/.test(chapter)
  && (await import("./reference")).parseReference(chapter).id === chapter) {
  versionId = edition;
  address.value = passageId = chapter;
  translation.querySelector("button")!.firstChild!.textContent = `${edition} `;
  reading.hidden = true;
  status.textContent = `Choose Read to load ${chapter} in ${edition}.`;
}

function passageCode() {
  if (address.ariaInvalid === "true") return;
  const effect = styles[1].ariaPressed === "true";
  showCode("passage-code", "js", passageExample(passageId, versionId, effect));
}
// Search takes over the shared style buttons once its tab has loaded.
const styles = document.querySelectorAll<HTMLButtonElement>("#search-style button");
function setStyle(selected: HTMLButtonElement) {
  for (const button of styles) button.ariaPressed = String(button === selected);
}
if (params.get("style") === "effect") setStyle(styles[1]);
document.getElementById("search-style")!.addEventListener("click", event => {
  if (!searchReady && event.target instanceof HTMLButtonElement) {
    setStyle(event.target);
    const url = new URL(location.href);
    if (event.target === styles[1]) url.searchParams.set("style", "effect");
    else url.searchParams.delete("style");
    history.replaceState(history.state, "", url);
  }
  passageCode();
});
passageCode();

function display(passage: ScripturePassage, usage: VersionUsage | undefined) {
  const heading = reading.querySelector("h2")!;
  const edition = document.createElement("small");
  edition.textContent = passage.version.title;
  heading.replaceChildren(passage.reference, " ", edition);
  const text = reading.querySelector("blockquote")!;
  text.textContent = passage.text;
  text.lang = passage.display.language ?? "";
  text.dir = passage.display.direction ?? "auto";
  renderAttribution(reading.querySelector("p")!, passage.attribution);
  const rules = passage.licenses[0]?.restrictions;
  const notes = passage.instructions.filter(note => note.code === "translation-license-notes");
  // A chapter notice can restrict use even when the catalog and structured fields agree.
  const guidance = ["Check the publisher’s license for this edition."];
  if (usage?.commercial.status === "prohibited") guidance.push(usage.commercial.reason);
  else if (rules?.commercialUse === "not-allowed") guidance.push("This chapter excludes commercial use.");
  if (rules?.derivatives === "not-allowed") guidance.push("Adaptations are not allowed.");
  // The catalog and the chapter can supply different notes.
  const catalogNotice = usage?.commercial.status === "allowed" ? undefined : usage?.attribution;
  if (catalogNotice) guidance.push(catalogNotice);
  for (const note of notes) if (!catalogNotice?.includes(note.text)) guidance.push(note.text);
  document.getElementById("license")!.textContent = guidance.join(" ");
  reading.querySelector("summary")!.textContent = `Using ${passage.version.abbreviation}`;
  reading.hidden = false;
  showCode("passage-json", "json", [JSON.stringify(passage, null, 2)]);
}

async function lookup() {
  const current = ++revision;
  const reference = address.value;
  read.ariaBusy = "true";
  const { parseReference } = await import("./reference");
  if (current !== revision) return;
  const parsed = parseReference(reference);
  address.ariaInvalid = String(!parsed.id);
  reading.hidden = true;
  response.textContent = "No passage loaded.";
  if (parsed.error !== undefined) {
    read.ariaBusy = "false";
    status.textContent = parsed.error;
    document.getElementById("passage-code")!.textContent = status.textContent;
    return;
  }
  passageId = parsed.id;
  passageCode();
  status.textContent = "Reading from the Free Use Bible API…";
  const { createScriptureClient, ScriptureError } = await import("../src/data");
  if (current !== revision) return;
  try {
    client ??= createScriptureClient();
    const [passage, usage] = await Promise.all([
      client.getPassage({ versionId, passageId }),
      client.getUsage({ versionId }).catch(() => undefined),
    ]);
    if (current !== revision) return;
    display(passage, usage);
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
translation.querySelector("button")!.onclick = async () => {
  const { defineVersionInput } = await import("../src/version-input");
  defineVersionInput();
  const picker = document.createElement("bible-sdk-version-input");
  picker.setAttribute("aria-label", "Translation");
  picker.setAttribute("value", versionId);
  picker.addEventListener("scripture-versions-load", () => picker.focus(), { once: true });
  picker.addEventListener("change", event => {
    versionId = (event as CustomEvent).detail.bibleVersionId;
    void lookup();
  });
  translation.replaceChildren(picker);
};

async function navigate() {
  const search = location.hash === "#search" || (!location.hash && /[?&](topic|provider|kind)=/.test(location.search));
  const components = location.hash === "#components";
  const live = document.querySelector<HTMLInputElement>("#search-live")!;
  if (!search && live.checked) live.click();
  const hash = location.hash;
  if (search && !searchReady) {
    await import("../docs/search");
    searchReady = true;
  }
  if (components && !configureComponents) {
    configureComponents = (await import("./components")).configureComponents;
  }
  if (hash !== location.hash) return;
  configureComponents?.(components, passageId, versionId);
  document.getElementById("embed")!.hidden = !components;
  inspector.querySelector<HTMLElement>(".views")!.hidden = components;
  form.hidden = !search;
  document.getElementById("lookup")!.hidden = search || components;
  for (const link of document.querySelectorAll<HTMLAnchorElement>("#reader nav a")) {
    link.ariaCurrent = link.hash === (search ? "#search" : components ? "#components" : "#passage") ? "page" : null;
  }
  for (const name of ["json-label", "search-json", "search-code"]) document.getElementById(name)!.hidden = !search;
  for (const name of ["passage-label", "passage-json", "passage-code"]) document.getElementById(name)!.hidden = search;
  document.getElementById("guide")!.setAttribute("href", search ? `/docs/search/${location.search}` : components ? "/docs/passage/" : "/docs/");
  syncTabs();
  selectTab(search && !json.disabled ? json : code);
  if (components) document.getElementById("snippet")!.hidden = true;
  if (mobile.matches) showInspector(false);
  inspector.scrollTop = 0;
}
window.addEventListener("hashchange", navigate);
navigate();
