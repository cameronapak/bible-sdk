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

for (const button of document.querySelectorAll(".panel .choices button")) {
  button.disabled = false;
  button.onclick = () => showExample(button.value);
}

const project = document.querySelector("#project");
const recommendation = document.querySelector("#recommendation");
const guidance = {
  all: recommendation.textContent,
  keyless: "Start with the Free Use Bible API. Choose fetch.bible for publisher layouts or bible-api.com to self-host plain text.",
  church: "Start with the Free Use Bible API HTML script for sermon references. Check the edition’s terms before posting or streaming Scripture.",
  tips: "Start with the Free Use Bible API and Berean Standard Bible (BSB). Other providers may count even optional tips as revenue. Check the payment method and translation license.",
  paid: "Start with the Free Use Bible API and Berean Standard Bible (BSB). API.Bible Pro Commercial offers eligible translations under license. For fetch.bible, filter for commercial use and check each license.",
  languages: "Start with the Free Use Bible API translation picker. Check language, reading direction and book coverage for each edition.",
  search: "Use YouVersion for browser search or API.Bible on your server. Check which editions your account can search.",
  offline: "Use a custom provider with permitted downloads. Check the edition’s redistribution and storage rights first.",
};
project.onchange = () => {
  recommendation.textContent = guidance[project.value];
  recommendation.nextElementSibling.hidden = project.value !== "tips" && project.value !== "paid";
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
