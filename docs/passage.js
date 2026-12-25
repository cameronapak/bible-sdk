import { showCode } from "./code";
import { browserScript } from "./examples";

const liveExample = document.getElementById("live-example");
const demo = liveExample.content.querySelector("#layout-demo");
const initialPassage = document.getElementById("initial-passage");
demo.addEventListener("scripture-load", () => {
  // The example is already readable. Don't fade it out and in on upgrade.
  for (const animation of [...demo.getAnimations(), ...demo.shadowRoot.getAnimations()]) animation.finish();
  initialPassage.remove();
}, { once: true });
demo.addEventListener("scripture-error", () => initialPassage.remove(), { once: true });

// Edit the inert template so even rapid changes during the import reach the first request.
const status = document.getElementById("passage-status");
async function loadPassage() {
  if (demo.isConnected || status.hasAttribute("aria-busy")) return;
  status.setAttribute("aria-busy", "true");
  status.textContent = "Loading passage…";
  try {
    const { defineScripturePassage } = await import("../src/scripture-passage");
    defineScripturePassage();
    demo.setAttribute("theme", document.documentElement.classList.contains("dark") ? "dark" : "light");
    liveExample.replaceWith(demo);
  } catch {
    status.textContent = "Load failed. Try again.";
  } finally {
    status.removeAttribute("aria-busy");
  }
}

// Passage: each control sets one attribute or property, and the code shows the markup on screen.
const showPassageCode = () => {
  loadPassage();
  showCode("layout-code", "html", [
    "<bible-sdk-passage",
    ...(demo.hasAttribute("bible-version-id") ? [`  bible-version-id="${demo.getAttribute("bible-version-id")}"`] : []),
    `  passage-id="${demo.getAttribute("passage-id")}"`,
    `  reference="${demo.getAttribute("reference")}"`,
    // Only what differs from the defaults.
    ...["verse-numbers", "red-letter", "headings", "notes", "reference-link", "share", "verse-links"]
      .filter((name) => demo.hasAttribute(name))
      .map((name) => demo.getAttribute(name) ? `  ${name}="${demo.getAttribute(name)}"` : `  ${name}`),
    ...(demo.style.length ? [`  style="${demo.style.cssText}"`] : []),
    "></bible-sdk-passage>",
    browserScript,
  ]);
};
const layouts = document.getElementById("layout-picker");
layouts.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-value]");
  if (!button) return;
  for (const other of layouts.querySelectorAll("button")) other.setAttribute("aria-pressed", String(other === button));
  demo.setAttribute("reference", button.dataset.value);
  showPassageCode();
});
// A missing value restores the component default. An empty string enables a boolean attribute.
document.getElementById("content-switches").addEventListener("change", ({ target }) => {
  const value = target.checked ? target.dataset.on : target.dataset.off;
  if (value === undefined) demo.removeAttribute(target.dataset.attribute);
  else demo.setAttribute(target.dataset.attribute, value);
  showPassageCode();
});
// Typography controls set --bible-sdk-passage-* properties inline; a default value removes it.
document.getElementById("type-controls").addEventListener("input", ({ target }) => {
  const value = target.value + target.dataset.unit;
  if (target.value === target.defaultValue || (target.tagName === "SELECT" && !target.value)) {
    demo.style.removeProperty(target.dataset.property);
  } else demo.style.setProperty(target.dataset.property, value);
  const output = target.labels[0].querySelector("output");
  if (output) output.value = value;
  showPassageCode();
});
document.getElementById("pick-passage").addEventListener("change", ({ currentTarget }) => {
  if (!currentTarget.value) return;
  demo.setAttribute("passage-id", currentTarget.value);
  showPassageCode();
});
const version = document.getElementById("pick-version");
version.addEventListener("change", ({ detail }) => {
  if (!detail.bibleVersionId) return;
  demo.setAttribute("bible-version-id", detail.bibleVersionId);
  showPassageCode();
});
