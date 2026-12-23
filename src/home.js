import { psalmCode, sources } from "../docs/examples";
import { cardCss, presetButtons, presets } from "../customize/presets";

// The old single-page manual was linked directly from bookmarks and README examples.
function followHash() {
  const id = location.hash.slice(1);
  if (id && !document.getElementById(id) && id !== "top") {
    location.replace(`/docs/${location.search}${location.hash}`);
  }
}
followHash();
window.addEventListener("hashchange", followHash);

const agentPreview = document.getElementById("agent-preview");
const previewButton = document.querySelector('[aria-controls="agent-preview"]');
previewButton.onclick = () => {
  agentPreview.hidden = !agentPreview.hidden;
  previewButton.setAttribute("aria-expanded", String(!agentPreview.hidden));
};

const scheme = matchMedia("(prefers-color-scheme: dark)");
scheme.onchange = () => document.documentElement.classList.toggle("dark", scheme.matches);
document.querySelector("#theme").onclick = () => document.documentElement.classList.toggle("dark");

async function showStars() {
  const stars = document.querySelector("#star-count");
  try {
    const response = await fetch("/github-stars.json");
    if (!response.ok) return;
    const { count } = await response.json();
    if (count) {
      stars.textContent = count;
      stars.parentElement.setAttribute("aria-label", `Star Bible SDK on GitHub · ${count} stars`);
    }
  } catch {
    // Keep the static link and arrow when the count is unavailable.
  }
}
showStars();

const sermon = document.querySelector("#card-styles iframe");
const customize = document.querySelector("#card-styles a");
const markPreset = presetButtons(preview);
let selected = "Paper";
function preview(name) {
  const style = presets[name];
  const dark = name === "Night";
  selected = name;
  markPreset(name);
  customize.hash = `preset=${name}`;
  sermon.contentWindow.dispatchEvent(new CustomEvent("preview", { detail: {
    css: cardCss(key => style[key]), page: style.page, ink: dark ? "#ffffff" : "#000000", pageFont: style.font,
    options: { theme: dark ? "dark" : "light", bibleVersionId: "BSB", trigger: "click", reference: "heading", notes: true, share: true },
    autoOpen: true,
  } }));
}
sermon.onload = () => preview(selected);
preview(selected);

const form = document.querySelector("#translations");
const select = form.querySelector("select");
const load = form.querySelector("button");
const status = form.querySelector('[role="status"]');
const live = document.querySelector("#live-passage");
let provider = "ao-lab";
let request = 0;

// The samples are readable as HTML. Add highlighting and copy just before they scroll into view.
const examples = document.getElementById("example-code");
const observer = new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) return;
  observer.disconnect();
  import("@faith-tools/sensible-ui/code");
}, { rootMargin: "300px" });
observer.observe(examples);

function showExample(value) {
  for (const control of document.querySelectorAll(".panel .choices button"))
    control.ariaPressed = String(control.value === value);
  for (const sample of document.querySelectorAll(".panel [data-sample]")) sample.inert = sample.dataset.sample !== value;
}

function showEdition() {
  const source = sources[provider];
  live.replaceChildren();
  for (const sample of document.querySelectorAll("#reading [data-sample]"))
    sample.hidden = sample.dataset.sample !== provider || select.selectedIndex !== 0;
  if (select.selectedIndex !== 0) {
    const prompt = document.createElement("small");
    prompt.textContent = `Select Load verse to read Psalm 119:105 in the ${select.selectedOptions[0].text}.`;
    live.append(prompt);
  }
  const terms = document.createElement("a");
  terms.href =
    source.editions[select.selectedIndex][2] ?? "https://github.com/seven1m/open-bibles#translation-details";
  terms.textContent = "Translation terms";
  document.querySelector("#privacy").replaceChildren(`${source.name} sees your IP address when you load a verse. `, terms);
  const previous = examples.querySelector(`[data-sample="${provider}"]`);
  const sample = previous.cloneNode(false);
  const pre = document.createElement("pre");
  const code = document.createElement("code");
  code.textContent = psalmCode(provider, select.value);
  pre.append(code);
  sample.append(pre);
  previous.replaceWith(sample);
  showExample(provider);
  status.textContent = "";
}
select.onchange = showEdition;

function chooseProvider(value) {
  if (value === provider) return;
  provider = value;
  request++;
  load.disabled = select.disabled = false;
  load.ariaBusy = "false";
  for (const control of document.querySelectorAll(".verse .choices button"))
    control.ariaPressed = String(control.value === value);
  select.replaceChildren(...sources[value].editions.map(([id, title]) => new Option(title, id)));
  showEdition();
}

for (const button of document.querySelectorAll(".choices button")) {
  button.disabled = false;
  button.onclick = () => button.closest(".panel") ? showExample(button.value) : chooseProvider(button.value);
}
load.disabled = select.disabled = false;

form.onsubmit = async (event) => {
  event.preventDefault();
  const current = ++request;
  const versionId = select.value;
  select.disabled = load.disabled = true;
  load.ariaBusy = "true";
  status.textContent = "Loading Psalm 119:105…";
  for (const sample of document.querySelectorAll("#reading [data-sample]")) sample.hidden = true;
  live.replaceChildren();
  function finish() {
    if (current !== request) return;
    select.disabled = load.disabled = false;
    load.ariaBusy = "false";
    status.textContent = "";
  }
  try {
    const { defineScripturePassage } = await import("./scripture-passage.ts");
    if (current !== request) return;
    defineScripturePassage();
    const verse = document.createElement("bible-sdk-passage");
    if (provider === "bible-api") {
      const { createBibleApiProvider } = await import("./providers/bible-api.ts");
      const { interrupt } = await import("effect/Effect");
      if (current !== request) return;
      const adapter = createBibleApiProvider();
      // A mounted passage normally refreshes on expiry. Only a new click may contact the host again.
      verse.bibleProvider = adapter;
      verse.addEventListener("scripture-load", () => {
        adapter.effects.getPassageDisplay = () => {
          if (verse.isConnected) {
            const prompt = document.createElement("small");
            prompt.textContent = "This reading expired. Select Load verse to read it again.";
            verse.replaceWith(prompt);
          }
          return interrupt;
        };
      }, { once: true });
    }
    verse.setAttribute("bible-version-id", versionId);
    verse.setAttribute("passage-id", "PSA.119.105");
    verse.setAttribute("reference", "citation");
    verse.setAttribute("verse-numbers", "hide");
    verse.addEventListener("scripture-load", finish, { once: true });
    verse.addEventListener("scripture-error", finish, { once: true });
    live.append(verse);
  } catch {
    if (current !== request) return;
    finish();
    status.textContent = "Couldn’t load the passage component. Refresh the page and try again.";
  }
};

const project = document.querySelector("#project");
const recommendation = document.querySelector("#recommendation");
const guidance = {
  all: recommendation.textContent,
  keyless: "Start with the Free Use Bible API. Choose fetch.bible for publisher layouts or bible-api.com to self-host plain text.",
  church: "Start with the Free Use Bible API HTML script for sermon references. Check the edition’s terms before posting or streaming Scripture.",
  paid: "Check commercial rights for each edition. Declare commercial use with fetch.bible. API.Bible’s Starter plan excludes paid use.",
  languages: "Start with the Free Use Bible API translation picker. Check language, reading direction and book coverage for each edition.",
  search: "Use YouVersion for browser search or API.Bible on your server. Check which editions your account can search.",
  offline: "Use a custom provider with permitted downloads. Check the edition’s redistribution and storage rights first.",
};
project.onchange = () => {
  recommendation.textContent = guidance[project.value];
  for (const row of document.querySelectorAll("#comparison .grid")) {
    row.hidden = project.value !== "all" && !row.dataset.fit.split(" ").includes(project.value);
  }
};

for (const button of document.querySelectorAll("[data-copy]")) {
  const message = document.querySelector(`output[for="${button.dataset.copy}"]`);
  const source = document.getElementById(button.dataset.copy);
  const isGuide = source.id === "guide";
  let pending = false;
  let manual = false;
  let timer;
  button.onclick = async () => {
    if (pending) return;
    clearTimeout(timer);
    if (!manual) {
      pending = true;
      try {
        await navigator.clipboard.writeText(source.textContent.trim().replace(/\s+/g, " "));
        message.textContent = "Copied";
      } catch {
        manual = true;
        // A delayed permission response must not expand the preview under the pointer.
        if (isGuide && agentPreview.hidden) {
          message.textContent = "Select to copy";
          return;
        }
      } finally {
        pending = false;
      }
    }
    if (manual) {
      if (isGuide && agentPreview.hidden) previewButton.click();
      window.getSelection().selectAllChildren(source);
      message.textContent = isGuide ? "Copy manually" : "Selected. Copy manually.";
      manual = false;
    }
    timer = setTimeout(() => (message.textContent = ""), 2000);
  };
}
