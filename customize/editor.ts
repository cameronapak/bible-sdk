import "@faith-tools/sensible-ui/code";
import { showCode } from "../docs/code";
import { cdn, sources } from "../docs/examples";
import type { ReferenceLayout, Trigger } from "../src/index";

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
};

const editor = document.querySelector("form")!;
const frame = document.querySelector("iframe")!;
const field = (name: string) => editor.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;
const version = field("version") as HTMLSelectElement;
for (const [id, name] of sources["ao-lab"].editions) version.add(new Option(name, id));

let preset = presets.Paper;
const choices = document.getElementById("presets")!;
for (const [name, style] of Object.entries(presets)) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = name;
  const sample = document.createElement("span");
  sample.ariaHidden = "true";
  sample.textContent = "Aa";
  Object.assign(sample.style, { background: style.page, color: style.link, fontFamily: style.font });
  button.prepend(sample);
  button.onclick = () => {
    preset = style;
    for (const [key, value] of Object.entries(style)) {
      if (key !== "page") field(key).value = String(value);
    }
    for (const item of choices.children) item.setAttribute("aria-pressed", String(item === button));
    update();
  };
  choices.append(button);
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

function settings() {
  const values = new FormData(editor);
  const value = (key: string) => String(values.get(key));
  const background = value("background");
  const red = { light: "#a52424", dark: "#ff9090" };
  const theme = contrast(background, red.light) >= contrast(background, red.dark) ? "light" : "dark";
  const css = `:root {
  --scripture-link-color: ${value("link")};
  --scripture-link-decoration-style: ${value("line")};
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
  const options = {
    theme, bibleVersionId: version.value, trigger: value("trigger") as Trigger,
    reference: value("reference") as ReferenceLayout, notes: values.has("notes"), share: values.has("share"),
  } as const;
  const colors = { text: value("text"), "muted text": value("muted"), "red letters": red[theme], link: value("link") };
  const low = Object.entries(colors).filter(([key, color]) => contrast(color, key === "link" ? preset.page : background) < 4.5);
  return { css, options, page: preset.page, ink: preset.text, low: low.map(([key]) => key) };
}
export type Preview = ReturnType<typeof settings>;

function update() {
  const detail = settings();
  for (const range of editor.querySelectorAll<HTMLInputElement>("input[type=range]")) {
    range.nextElementSibling!.textContent = `${range.value}px`;
    range.setAttribute("aria-valuetext", `${range.value} pixels`);
  }
  document.getElementById("warning")!.textContent = detail.low.length ? `Low contrast in preview: ${detail.low.join(", ")}. Aim for at least 4.5:1.` : "";
  document.getElementById("hint")!.textContent = `${detail.options.trigger === "hover" ? "Hover or tap" : "Click"} John 3:16`;
  frame.contentWindow?.dispatchEvent(new CustomEvent("preview", { detail }));
}

function reset() {
  editor.reset();
  choices.querySelector("button")!.click();
}
document.getElementById("reset-all")!.onclick = reset;
editor.oninput = update;
frame.onload = update;
reset();
document.getElementById("install")!.onclick = () => {
  const { css, options } = settings();
  // The release workflow moves the shared CDN pin only after jsDelivr serves the build.
  const local = cdn.includes("@0.16.");
  document.getElementById("local")!.hidden = !local;
  showCode("markup", "html", ["<style>", css, "</style>", "<script",
    `  src="${local ? "./bible-sdk.js" : cdn}"`,
    `  data-theme="${options.theme}"`, `  data-bible-version-id="${options.bibleVersionId}"`,
    `  data-trigger="${options.trigger}"`, `  data-reference="${options.reference}"`,
    ...(!options.notes ? ['  data-notes="hide"'] : []),
    ...(!options.share ? ['  data-share="false"'] : []),
    "></script>",
  ]);
  document.querySelector("dialog")!.showModal();
};
