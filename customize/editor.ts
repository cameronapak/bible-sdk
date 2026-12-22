import "@faith-tools/sensible-ui/code";
import { Effect } from "effect";
import { showCode } from "../docs/code";
import { cdn, sources } from "../docs/examples";
import type { ReferenceLayout, Trigger } from "../src/index";
import { aoLabEdition, type BibleVersion } from "../src/providers";
import { defineVersionInput, type VersionInputDetail } from "../src/version-input";

const presets = {
  Paper: {
    page: "#f3ecdc", background: "#fffbf2", text: "#37281b", muted: "#70583f", border: "#d9c9ad", link: "#805124",
    radius: 10, shadow: "0 10px 30px #70583f20", width: 380, size: 19, font: "Georgia, serif", line: "dotted",
  },
  Journal: {
    page: "#f7f8fa", background: "#ffffff", text: "#152e3d", muted: "#516572", border: "#9fb4bf", link: "#00635d",
    radius: 3, shadow: "none", width: 420, size: 17, font: "Arial, sans-serif", line: "solid",
  },
  Night: {
    page: "#101824", background: "#1c2a40", text: "#f5f8ff", muted: "#b3c7e2", border: "#3b506e", link: "#8fe7d3",
    radius: 22, shadow: "0 12px 40px #0004", width: 400, size: 20, font: "Georgia, serif", line: "solid",
  },
  Shadcn: {
    page: "#fafafa", background: "#ffffff", text: "#09090b", muted: "#71717a", border: "#e4e4e7", link: "#18181b",
    radius: 12, shadow: "0 1px 3px #0000001a, 0 1px 2px -1px #0000001a", width: 360, size: 16, font: "system-ui, sans-serif", line: "solid",
  },
};

const editor = document.querySelector("form")!;
document.getElementById("theme")!.onclick = () => {
  const dark = document.documentElement.classList.toggle("dark");
  try { sessionStorage.setItem("docs-dark", String(dark)); } catch {}
};
const frame = document.querySelector("iframe")!;
const field = (name: string) => editor.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;
const version = document.querySelector<HTMLButtonElement>("#version")!;
const matchLink = field("matchLink") as HTMLInputElement;
const underlineDefaults = {
  thickness: (field("thickness") as HTMLInputElement).defaultValue,
  offset: (field("offset") as HTMLInputElement).defaultValue,
};
(field("shadow") as HTMLSelectElement).add(new Option("Subtle", presets.Shadcn.shadow));
const demos = new Map<string, HTMLButtonElement>();
const titles = new Map<string, string>();
function addDemo(id: string, name: string, label: string) {
  titles.set(id, name);
  const button = document.createElement("button");
  demos.set(id, button);
  button.dataset.variant = "outline";
  button.textContent = label;
  button.title = name;
  button.onclick = () => chooseVersion(id);
  document.getElementById("quick-picks")!.append(button);
}
const abbreviations = { BSB: "BSB", eng_asv: "ASV", eng_web: "WEBC" };
for (const [id, name] of sources["ao-lab"].editions) addDemo(id, name, abbreviations[id]);

// Reviewed against the linked eBible editions. Catalog flags alone never add a preview.
const reviewed = [
  ["spa_r09", "Santa Biblia — Reina Valera 1909", "es", "Español", "Spanish", "spaRV1909"],
  ["fra_lsg", "Louis Segond 1910", "fr", "Français", "French", "fraLSG"],
  ["deu_l12", "Lutherbibel 1912", "de", "Deutsch", "German", "deu1912"],
] as const;

const catalog = document.querySelector<HTMLDialogElement>("#catalog")!;
const picker = document.querySelector("bible-sdk-version-input")!;
let catalogLoaded = false;
version.onclick = () => {
  // Connecting the picker loads the catalog, so only upgrade it on request.
  defineVersionInput();
  picker.value = "";
  catalog.showModal();
  picker.focus();
};
picker.addEventListener("scripture-versions-load", async event => {
  const { versions } = (event as CustomEvent<{ versions: BibleVersion[] }>).detail;
  catalogLoaded = true;
  titles.clear();
  for (const item of versions) titles.set(item.id, item.title);
  for (const [id, button] of demos) {
    if (titles.has(id)) continue;
    button.remove();
    demos.delete(id);
  }
  // The picker has already loaded the provider's catalog. No Scripture is fetched here.
  for (const [id, name, language, label, english, source] of reviewed) {
    if (!titles.has(id)) continue;
    const item = await Effect.runPromise(Effect.option(aoLabEdition(id)));
    if (item._tag === "None") continue;
    const { version, rights } = item.value;
    const { license, licenseUrl, licenseNotice, licenseNotes } = rights;
    if (version.title === name && version.language === language && !licenseNotice && !licenseNotes
      && (!rights.languageName || rights.languageName.toLowerCase() === label.toLowerCase())
      && (!rights.languageEnglishName || rights.languageEnglishName === english)
      && licenseUrl === `https://ebible.org/Scriptures/details.php?id=${source}`
      && license?.publicDomain === true && license.commercialUse === "allowed"
      && license.attribution === "not-required" && license.derivatives === "allowed" && license.copyleft === false) {
      addDemo(id, name, label);
    }
  }
  update();
  if (catalog.open && document.activeElement === catalog.querySelector("form button")) picker.focus();
}, { once: true });

// Shared links and catalog IDs both reach the copyable script attribute.
const validId = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/;
function chooseVersion(id: string, title?: string) {
  if (!validId.test(id)) return;
  if (title) titles.set(id, title);
  requestedVersion = id;
  version.value = id;
  catalog.close();
  update();
  save();
}

picker.addEventListener("change", event => {
  const { bibleVersion } = (event as CustomEvent<VersionInputDetail>).detail;
  if (bibleVersion) chooseVersion(bibleVersion.id, bibleVersion.title);
});

type Preset = keyof typeof presets;
let preset: Preset = "Paper";
const choices = editor.querySelectorAll<HTMLButtonElement>("#presets button");
const controls = editor.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select");
const undo = editor.querySelector<HTMLButtonElement>("#undo")!;
const copyStatus = document.getElementById("copy-status")!;
let previous = "";
let requestedVersion = "BSB";

function applyPreset(name: Preset) {
  preset = name;
  matchLink.checked = true;
  for (const [key, value] of Object.entries({ ...presets[name], ...underlineDefaults })) {
    if (key !== "page") field(key).value = String(value);
  }
  for (const item of choices) item.setAttribute("aria-pressed", String(item.value === name));
}

for (const button of choices) {
  const name = button.value as Preset;
  const style = presets[name];
  const sample = button.querySelector("span")!;
  Object.assign(sample.style, { background: style.page, color: style.link, fontFamily: style.font });
  button.onclick = () => {
    applyPreset(name);
    update();
    save();
  };
}

function syncPage() {
  const mode = field("pageTheme").value;
  if (mode === "custom") return;
  const style = presets[preset];
  field("page").value = mode === "light" ? "#ffffff" : mode === "dark" ? presets.Night.page : style.page;
}

// Keep the design in the fragment, away from server logs. Only accept values the control can produce.
function restore(hash: string) {
  const params = new URLSearchParams(hash.slice(1));
  editor.reset();
  const id = params.get("version");
  requestedVersion = "BSB";
  version.value = id && validId.test(id) ? id : "BSB";
  const name = params.get("preset");
  applyPreset(name && Object.hasOwn(presets, name) ? name as Preset : "Paper");
  for (const control of controls) {
    const value = params.get(control.name);
    if (value === null) continue;
    if (control instanceof HTMLSelectElement) {
      if (Array.from(control.options).some(option => option.value === value)) control.value = value;
    } else if (control.type === "checkbox") control.checked = value !== "off";
    else if (control.type === "color" && /^#[a-f0-9]{6}$/i.test(value)) control.value = value;
    else if (control.type === "range" && /^\d{1,3}(\.\d{1,2})?$/.test(value)) control.value = value;
    else if (control.type === "text" && value.length <= control.maxLength) control.value = value;
  }
  update();
}

function save() {
  const params = new URLSearchParams();
  if (preset !== "Paper") params.set("preset", preset);
  if (version.value !== "BSB") params.set("version", version.value);
  for (const control of controls) {
    const key = control.name;
    if (key === "page" && field("pageTheme").value !== "custom") continue;
    if (key === "decoration" && matchLink.checked) continue;
    if (key === "family" && field("pageFont").value !== "custom") continue;
    if (control instanceof HTMLInputElement && control.type === "checkbox") {
      if (!control.checked) params.set(key, "off");
      continue;
    }
    const initial = control instanceof HTMLSelectElement ? control.options[0].value : control.defaultValue;
    const base = key !== "page" && Object.hasOwn(presets[preset], key) ? presets[preset][key as keyof typeof presets.Paper] : initial;
    if (control.value !== String(base)) params.set(key, control.value);
  }
  const hash = params.size ? `#${params}` : "";
  if (hash === location.hash) return;
  previous = location.hash;
  undo.disabled = false;
  history.replaceState(history.state, "", location.pathname + location.search + hash);
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const red = { light: "#a52424", dark: "#ff9090" };

function settings() {
  const values = new FormData(editor);
  const value = (key: string) => String(values.get(key));
  const background = value("background");
  const theme = contrast(background, red.light) >= contrast(background, red.dark) ? "light" : "dark";
  const css = `:root {
  --scripture-link-color: ${value("link")};
  --scripture-link-decoration-style: ${value("line")};
  --scripture-link-decoration-color: ${matchLink.checked ? "currentColor" : value("decoration")};
  --scripture-link-decoration-thickness: ${value("thickness")}px;
  --scripture-link-underline-offset: ${value("offset")}em;
  --scripture-card-background: ${background};
  --scripture-card-color: ${value("text")};
  --scripture-card-muted-color: ${value("muted")};
  --scripture-card-border-color: ${value("border")};
  --scripture-card-radius: ${value("radius")}px;
  --scripture-card-shadow: ${value("shadow")};
  --scripture-card-width: ${value("width")}px;
}
scripture-card {
  --scripture-font-family: ${value("font")};
  --scripture-font-size: ${value("size")}px;
}`;
  const missing = catalogLoaded && !titles.has(version.value);
  const bibleVersionId = !missing && demos.has(version.value) ? version.value : "BSB";
  const options = {
    theme, bibleVersionId, trigger: value("trigger") as Trigger,
    reference: value("reference") as ReferenceLayout, notes: values.has("notes"), share: values.has("share"),
  } as const;
  const page = value("page");
  const ink = contrast("#000000", page) > contrast("#ffffff", page) ? "#000000" : "#ffffff";
  let pageFont = value("pageFont");
  if (pageFont === "match") pageFont = presets[preset].font;
  if (pageFont === "custom") pageFont = `"${CSS.escape(value("family"))}", serif`;
  const ratios: [string, number][] = [
    ["Link", contrast(value("link"), page)],
    ["Card text", contrast(value("text"), background)], ["Muted text", contrast(value("muted"), background)],
    ["Red letters", contrast(red[theme], background)],
  ];
  if (!matchLink.checked) ratios.push(["Underline", contrast(value("decoration"), page)]);
  const low = ratios.filter(([, ratio]) => ratio < 4.5).map(([name, ratio]) => `${name} ${ratio.toFixed(2)}:1`);
  // A shared URL alone must never send the recipient's IP to a provider.
  const autoOpen = options.trigger === "click" && (bibleVersionId === "BSB" || bibleVersionId === requestedVersion);
  return { css, options, page, ink, pageFont, autoOpen, low, missing };
}
export type Preview = ReturnType<typeof settings>;

function widthHint() {
  const available = frame.clientWidth - 16;
  document.getElementById("limit")!.textContent = Number(field("width").value) > available ? `Limited to ${available}px in this preview. Wider screens use your selected width.` : "";
}

function update() {
  syncPage();
  copyStatus.textContent = "";
  document.getElementById("local-font")!.hidden = field("pageFont").value !== "custom";
  document.getElementById("line-color")!.hidden = matchLink.checked;
  if (matchLink.checked) field("decoration").value = field("link").value;
  const edited = !matchLink.checked || Object.entries({ ...presets[preset], ...underlineDefaults }).some(([key, value]) => key !== "page" && field(key).value !== String(value));
  document.getElementById("style-label")!.textContent = edited ? `${preset} · Customized` : "Starting style";
  const detail = settings();
  document.getElementById("version-title")!.textContent = titles.get(version.value) ?? version.value;
  const sample = document.getElementById("sample")!;
  sample.hidden = !detail.missing && detail.options.bibleVersionId === version.value;
  sample.textContent = detail.missing ? `AO Lab doesn’t list ${version.value}. Choose another translation before installing.`
    : sample.hidden ? "" : `Your embed uses ${version.value}. The preview shows BSB. Open the translation picker to see available live previews.`;
  const notice = document.getElementById("edition-warning")!;
  notice.textContent = detail.missing ? sample.textContent : !catalogLoaded && !demos.has(version.value)
    ? `This shared translation (${version.value}) hasn’t been verified. Open the translation picker to check it before installing.` : "";
  notice.hidden = !notice.textContent;
  document.getElementById("install-code")!.hidden = detail.missing;
  document.getElementById("replace-version")!.hidden = !detail.missing;
  for (const range of editor.querySelectorAll<HTMLInputElement>("input[type=range]")) {
    const unit = range.name === "offset" ? "em" : "px";
    range.nextElementSibling!.textContent = `${range.value}${unit}`;
    range.setAttribute("aria-valuetext", `${range.value} ${unit}`);
  }
  widthHint();
  const warning = detail.low.length ? `Low contrast: ${detail.low.join(", ")}. Aim for at least 4.5:1.` : "";
  document.getElementById("warning")!.textContent = warning;
  document.querySelector("dialog .warning")!.textContent = warning;
  for (const box of document.querySelectorAll<HTMLElement>(".warning")) box.hidden = !warning;
  document.getElementById("hint")!.textContent = `${detail.options.trigger === "hover" ? "Hover or tap" : "Click"} John 3:16`;
  frame.contentWindow?.dispatchEvent(new CustomEvent("preview", { detail }));
}

document.getElementById("improve")!.onclick = () => {
  const { options: { theme }, page } = settings();
  const background = field("background");
  if (contrast(background.value, red[theme]) < 4.5) background.value = theme === "dark" ? presets.Night.background : "#ffffff";
  if (contrast(field("decoration").value, page) < 4.5) matchLink.checked = true;
  for (const key of ["link", "text", "muted"] as const) {
    const surface = key === "link" ? page : background.value;
    if (contrast(field(key).value, surface) >= 4.5) continue;
    const light = contrast("#000000", surface) > contrast("#ffffff", surface);
    const style = light ? presets.Journal : presets.Night;
    const color = style[key];
    field(key).value = contrast(color, surface) >= 4.5 ? color : light ? "#000000" : "#ffffff";
  }
  update();
  save();
  undo.focus();
};
document.getElementById("reset-all")!.onclick = () => { restore(""); save(); };
undo.onclick = () => { restore(previous); save(); undo.disabled = true; };
editor.onsubmit = event => event.preventDefault();
function edit(event: Event) {
  if (event.target === field("page")) field("pageTheme").value = "custom";
  update();
}
editor.oninput = event => {
  if (event.target instanceof HTMLInputElement) edit(event);
};
editor.onchange = event => {
  if (event.target instanceof HTMLSelectElement) edit(event);
  save();
};
new ResizeObserver(widthHint).observe(frame);
frame.onload = update;
restore(location.hash);
const install = document.querySelector<HTMLDialogElement>("#install")!;
window.addEventListener("hashchange", () => {
  if (install.open) install.close();
  restore(location.hash);
  undo.disabled = true;
});
document.getElementById("copy-link")!.onclick = async () => {
  save();
  try {
    await navigator.clipboard.writeText(location.href);
    copyStatus.textContent = "Design link copied.";
  } catch {
    copyStatus.textContent = "Copy the design link from your address bar.";
  }
};
document.getElementById("replace-version")!.onclick = () => {
  install.close();
  version.click();
};
for (const button of document.querySelectorAll<HTMLButtonElement>(".install")) button.onclick = () => {
  const { css, options, missing } = settings();
  if (missing) return install.showModal();
  // The release workflow moves the shared CDN pin only after jsDelivr serves the build.
  const local = cdn.includes("@0.16.");
  document.getElementById("local")!.hidden = !local;
  showCode("markup", "html", ["<style>", css, "</style>", "<script",
    `  src="${local ? "./bible-sdk.js" : cdn}"`,
    `  data-theme="${options.theme}"`, `  data-bible-version-id="${version.value}"`,
    `  data-trigger="${options.trigger}"`, `  data-reference="${options.reference}"`,
    ...(!options.notes ? ['  data-notes="hide"'] : []),
    ...(!options.share ? ['  data-share="false"'] : []),
    "></script>",
  ]);
  install.showModal();
};
