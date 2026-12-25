import "@fontsource-variable/geist-mono/index.css";
import { Effect } from "effect";
import { contrast } from "../customize/contrast";
import { createScriptureClient } from "../src/data";
import { ScriptureError } from "../src/data-types";
import { aoLabProvider } from "../src/providers";
import { defineScripturePassage } from "../src/scripture-passage";
import { showCode } from "./code";
import { browserScript } from "./examples";

defineScripturePassage();
const examples = document.getElementById("audio-examples")!;
const width = document.querySelector<HTMLInputElement>("#audio-width")!;
const measurement = document.querySelector<HTMLOutputElement>('output[for="audio-width"]')!;
function resizeExamples() {
  examples.style.width = width.value === width.max ? "100%" : `${width.value}px`;
  measurement.value = `${width.value}px`;
}
width.oninput = resizeExamples;
new ResizeObserver(([entry]) => {
  const full = !width.max || width.value === width.max;
  width.max = String(Math.round(entry.contentRect.width));
  if (full) width.value = width.max;
  resizeExamples();
}).observe(examples.parentElement!);

const form = document.querySelector<HTMLFormElement>("#audio-settings")!;
const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
const preview = document.getElementById("audio-preview")!;
const style = document.createElement("style");
preview.before(style);
const defaults = { accent: "#20211f", background: "#ffffff", color: "#20211f", muted: "#61625e", font: "system-ui, sans-serif", radius: 14, borderless: false, bold: false };
const presets = {
  Default: defaults,
  "Minimal and borderless": { ...defaults, borderless: true, radius: 0 },
  Dark: { ...defaults, background: "#282928", color: "#f1f1ef", muted: "#bdbeba", accent: "#f1f1ef" },
  Branded: { ...defaults, background: "#eff4ff", color: "#162954", muted: "#425478", accent: "#245ac5", bold: true, radius: 22 },
  "Warm paper": { ...defaults, background: "#fbf3e2", color: "#422c1b", muted: "#75583b", accent: "#98451f", font: "Geist Variable, system-ui, sans-serif", radius: 8 },
};

const states = document.querySelectorAll<HTMLButtonElement>("#audio-states button");
const diagnostic = document.getElementById("audio-diagnostic")!;
preview.addEventListener("scripture-audio-blocked", event => {
  event.preventDefault();
  const { reason, chapterId, recordingId } = (event as CustomEvent).detail;
  diagnostic.hidden = false;
  diagnostic.querySelector("output")!.textContent = `${chapterId} · ${recordingId}: ${reason}`;
});
let state = "live";
function selectState(value: string) {
  state = value;
  diagnostic.hidden = true;
  for (const button of states) button.setAttribute("aria-pressed", String(button.value === value));
}

// Exercise the real player with a simulated provider response. The exported example stays live.
function previewProvider() {
  if (state === "live") return aoLabProvider;
  const audio = aoLabProvider.effects.audio!;
  if (state === "unknown" || state === "expired") {
    const expired = state === "expired";
    const listRecordings: typeof audio.listRecordings = (version, chapter) =>
      audio.listRecordings(version, chapter).pipe(Effect.map(rows => rows.slice(0, 1)));
    const getAudio: typeof audio.getAudio = (...args) => audio.getAudio(...args).pipe(Effect.map(resource => ({
      ...resource, playback: expired ? { status: "allowed" as const, expiresAt: 0 } : undefined,
    })));
    return { ...aoLabProvider, effects: { ...aoLabProvider.effects, audio: { listRecordings, getAudio } } };
  }
  let failed = false;
  const listRecordings: typeof audio.listRecordings = (version, chapter) => {
    if (state === "loading") return Effect.never;
    if (state === "unavailable") return Effect.succeed([]);
    if (state === "error" && !failed) {
      failed = true;
      return Effect.fail(new ScriptureError({ code: "network", message: "Preview error" }));
    }
    selectState("live");
    return audio.listRecordings(version, chapter);
  };
  return { ...aoLabProvider, effects: { ...aoLabProvider.effects, audio: { ...audio, listRecordings } } };
}

for (const button of states) {
  button.onclick = () => {
    if (button.value === state) return;
    selectState(button.value);
    const tag = field("placement").value === "embedded" ? "bible-sdk-passage" : "bible-sdk-audio";
    preview.querySelector(tag)!.bibleProvider = previewProvider();
  };
}

function render() {
  const embedded = field("placement").value === "embedded";
  const inline = field("layout").value === "inline";
  field("skips").disabled = inline;
  for (const output of form.querySelectorAll("output")) {
    output.value = `${document.querySelector<HTMLInputElement>(`#${output.htmlFor.value}`)!.value}px`;
  }

  const { accent, background, color, muted, font, radius, size } = Object.fromEntries(new FormData(form)) as Record<string, string>;
  const low = ["accent", "color", "muted"].filter(name => contrast(field(name).value, background) < (name === "accent" ? 3 : 4.5));
  document.getElementById("audio-warning")!.textContent = low.length ? `Low contrast against the background: ${low.join(", ")}.` : "";
  const properties = {
    accent, background, color, muted,
    glyph: contrast(accent, "#ffffff") > contrast(accent, "#000000") ? "#ffffff" : "#000000",
    stroke: field("borderless").checked ? "transparent" : `${color}26`,
    "font-family": font, radius: `${radius}px`, "button-size": `${size}px`,
  };
  const css = [
    ".reading-audio {",
    ...Object.entries(properties).map(([name, value]) => `  --bible-sdk-audio-${name}: ${value};`),
    "}",
  ];
  // Credits outside the painted player surface use the surrounding text color.
  if (embedded || inline) css.push(".reading-audio::part(audio-credit) { color: inherit; }");
  if (field("bold").checked) css.push(".reading-audio::part(title) { font-weight: 700; }");
  style.textContent = css.join("\n");

  // Keep the same media element while the reader edits the design.
  const tag = embedded ? "bible-sdk-passage" : "bible-sdk-audio";
  const host = preview.querySelector(tag) ?? document.createElement(tag);
  if (!host.isConnected || (state === "error" && host.hasAttribute("narrator-picker") !== field("voices").checked)) {
    host.bibleProvider = previewProvider();
  }
  // Copy only author attributes, never the passage's transient aria-busy state.
  const attributes = {
    class: "reading-audio", "passage-id": "JHN.3.16", "bible-version-id": "AAB",
    audio: embedded, layout: inline && "inline",
    "skip-buttons": !inline && field("skips").checked,
    "narrator-picker": field("voices").checked,
  };
  const markup = [];
  for (const [name, value] of Object.entries(attributes)) {
    if (typeof value === "boolean") host.toggleAttribute(name, value);
    else host.setAttribute(name, value);
    if (value) markup.push(value === true ? name : `${name}="${value}"`);
  }
  if (!host.isConnected) {
    host.setAttribute("theme", document.documentElement.classList.contains("dark") ? "dark" : "light");
    preview.replaceChildren(host);
  }
  const snippet = [`<${tag} ${markup.join(" ")}></${tag}>`, "", "<style>", ...css, "</style>", browserScript];
  const fontsource = form.querySelector<HTMLOptionElement>("#audio-font option:checked")!.dataset.fontsource;
  if (fontsource) {
    snippet.unshift(`<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@fontsource-variable/${fontsource}@5.3.1/index.css">`);
  }
  showCode("audio-customizer-code", "html", snippet);
}

function resetSize() {
  field("size").value = field("layout").value === "inline" ? "22" : "44";
}
const styles = document.getElementById("audio-styles")!;
for (const [name, preset] of Object.entries(presets)) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.variant = "outline";
  button.dataset.size = "sm";
  button.textContent = name;
  button.onclick = () => {
    for (const item of styles.children) item.setAttribute("aria-pressed", String(item === button));
    for (const [key, value] of Object.entries(preset)) {
      if (typeof value === "boolean") field(key).checked = value;
      else field(key).value = String(value);
    }
    resetSize();
    render();
  };
  styles.append(button);
}
form.oninput = event => {
  if (!(event.target instanceof HTMLSelectElement)) render();
};
form.onchange = event => {
  if (!(event.target instanceof HTMLSelectElement)) return;
  if (event.target.name === "layout") resetSize();
  render();
};
styles.querySelector("button")!.click();

const lookup = document.querySelector<HTMLFormElement>("#audio-lookup")!;
const status = lookup.querySelector<HTMLElement>("[role=status]")!;
const notice = document.getElementById("audio-notice")!;
const client = createScriptureClient();
let revision = 0;
lookup.oninput = () => {
  revision++;
  status.textContent = "";
  notice.replaceChildren();
};
lookup.onsubmit = async event => {
  event.preventDefault();
  const request = ++revision;
  const data = new FormData(lookup);
  const versionId = String(data.get("versionId")).trim();
  const passageId = String(data.get("passageId")).trim();
  notice.replaceChildren();
  if (!versionId || !passageId) {
    status.textContent = "Enter both a version ID and a passage ID.";
    return;
  }
  status.textContent = "Loading text credit…";
  try {
    const { version, attribution } = await client.getPassage({ versionId, passageId });
    if (request !== revision) return;
    status.textContent = `Text credit for ${version.title}`;
    const links = new Set(attribution.urls);
    for (const word of attribution.text.split(/\s+/)) links.delete(word);
    showCode("audio-notice", "text", [attribution.text, ...links]);
  } catch {
    if (request === revision) status.textContent = "Couldn’t load the text credit. Check both IDs and try again.";
  }
};
