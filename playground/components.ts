import type { ReferenceLayout, Trigger } from "../src/index";
import { formatPassageForDisplay, parsePassage } from "grab-bcv";
import { showCode } from "../docs/code";
import { cdn } from "../docs/examples";

const builder = document.getElementById("builder")!;
const preview = document.getElementById("preview")!;
const start = document.getElementById("start-preview")!;
const select = (id: string) => builder.querySelector<HTMLSelectElement>(`#${id}`)!;
const checked = (id: string) => builder.querySelector<HTMLInputElement>(`#${id}`)!.checked;
let stop: (() => void) | undefined;

export function configureComponents(active: boolean, passageId: string, versionId: string) {
  builder.hidden = !active;
  if (!active) {
    stop?.();
    stop = undefined;
    preview.replaceChildren();
    return;
  }
  const reference = formatPassageForDisplay(parsePassage(passageId));
  async function render() {
    stop?.();
    stop = undefined;
    const card = select("component").value === "card";
    document.getElementById("customize")!.hidden = !card;
    const picker = select("component").value === "picker";
    const passage = !picker && !card;
    select("layout").parentElement!.hidden = picker;
    select("trigger").parentElement!.hidden = !card;
    select("languages").parentElement!.hidden = !picker;
    document.getElementById("type-controls")!.hidden = !passage;
    for (const label of builder.querySelectorAll<HTMLLabelElement>("label:has(input)")) {
      label.hidden = picker || (card && !label.querySelector("#notes"));
    }
    const layout = select("layout").value as ReferenceLayout;
    const trigger = select("trigger").value as Trigger;
    const notes = checked("notes");
    const script = document.createElement("script");
    script.src = cdn;
    let sample: HTMLElement;
    if (card) {
      sample = document.createElement("p");
      sample.textContent = `Read ${reference}.`;
      script.dataset.bibleVersionId = versionId;
      script.dataset.trigger = trigger;
      script.dataset.reference = layout;
      if (!notes) script.dataset.notes = "hide";
    } else if (picker) {
      sample = document.createElement("bible-sdk-version-input");
      sample.setAttribute("aria-label", "Translation");
      sample.setAttribute("name", "translation");
      sample.setAttribute("value", versionId);
      if (select("languages").value) sample.setAttribute("language", "all");
    } else {
      sample = preview.querySelector("bible-sdk-passage") ?? document.createElement("bible-sdk-passage");
      sample.setAttribute("passage-id", passageId);
      sample.setAttribute("bible-version-id", versionId);
      sample.setAttribute("reference", layout);
      const palette = select("palette").value;
      const dark = palette === "night" || (palette === "auto" && document.documentElement.classList.contains("dark"));
      sample.setAttribute("theme", dark ? "dark" : "light");
      sample.style.color = palette === "night" ? "#f1f1ef" : palette === "paper" ? "#362a1d" : "";
      sample.style.backgroundColor = palette === "night" ? "#20211f" : palette === "paper" ? "#faf4e6" : "";
      sample.style.padding = palette === "auto" ? "" : "16px";
      sample.style.borderRadius = palette === "auto" ? "" : "12px";
      sample.setAttribute("red-letter", checked("red") ? "on" : "off");
      if (notes) sample.removeAttribute("notes"); else sample.setAttribute("notes", "hide");
      if (checked("numbers")) sample.removeAttribute("verse-numbers"); else sample.setAttribute("verse-numbers", "hide");
      sample.style.setProperty("--bible-sdk-passage-font-size", select("size").value);
      sample.style.setProperty("--bible-sdk-passage-font-family", select("font").value);
    }
    const markup = sample.cloneNode(true) as HTMLElement;
    markup.removeAttribute("aria-busy");
    showCode("markup", "html", [script.outerHTML, "", markup.outerHTML.replace(/ (?=[\w-]+=")/g, "\n  ")]);
    const context = document.getElementById("context")!;
    const link = document.createElement("a");
    link.href = "#passage";
    link.textContent = picker ? versionId : `${reference} · ${versionId}`;
    context.replaceChildren("Using ", link, ". Preview requests go to the Free Use Bible API.");
    if (!start.hidden) return;
    if (sample !== preview.firstChild) preview.replaceChildren(sample);
    if (card) {
      const { scriptureInline } = await import("./card");
      if (sample !== preview.firstChild) return;
      stop = scriptureInline({ root: preview, watch: false, bibleVersionId: versionId, reference: layout, trigger, notes }).stop;
    } else if (picker) {
      const { defineVersionInput } = await import("../src/version-input");
      defineVersionInput();
    } else {
      const { defineScripturePassage } = await import("../src/scripture-passage");
      defineScripturePassage();
    }
  }
  start.onclick = () => { start.hidden = true; render(); };
  builder.onchange = event => {
    if (event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) render();
  };
  render();
}
