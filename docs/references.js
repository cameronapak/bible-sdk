import { unwrapReferences, wrapReferences } from "../src/scan";
import { showCode } from "./code";

// The SDK follows the OS. Only the docs preview has a manual theme override.
const syncTheme = () => {
  const theme = document.documentElement.classList.contains("dark") ? "dark" : "light";
  const card = document.querySelector("scripture-card")?.shadowRoot.querySelector('.card:not([data-state="closing"])');
  if (!card) return;
  card.style.setProperty("--bg", "var(--sheet)");
  card.style.setProperty("--fg", "var(--foreground)");
  card.style.setProperty("--muted", "var(--sub)");
  card.style.setProperty("--hover", "var(--tint)");
  card.querySelector("si-passage").setAttribute("theme", theme);
};
new MutationObserver(syncTheme).observe(document.documentElement, { attributeFilter: ["class"] });
// The host is added on first open and its shadow content is replaced for each reference.
const cardObserver = new MutationObserver(syncTheme);
new MutationObserver(() => {
  cardObserver.disconnect();
  const root = document.querySelector("scripture-card")?.shadowRoot;
  if (root) {
    cardObserver.observe(root, { childList: true });
    syncTheme();
  }
}).observe(document.body, { childList: true });
syncTheme();

// References: only the demo frame is scanned, so names in these docs stay plain text.
// Each mode button stops the script and starts it again with the new options, without a reload.
let mode = "card";
let trigger = "click";
const referencesOn = document.getElementById("references-on");
const modes = document.getElementById("mode-picker");
const root = document.getElementById("references-demo");
let links = referencesOn.checked ? wrapReferences(root) : [];
let references;
let activation = 0;
// The links work on their own. Load the card runtime only for an ordinary click
// or when the reader turns on hover. Keep the original anchors and keyboard focus.
async function activate(link) {
  const current = ++activation;
  const sdk = await import("../src/index").catch(() => null);
  if (activation !== current) return;
  if (!sdk) {
    document.getElementById("card-status").textContent = "Cards couldn’t load. Choose Link to open references on route.bible.";
    return;
  }
  references = sdk.scriptureInline({ mode, trigger, root, watch: false });
  if (link) link.click();
  else if (matchMedia("(hover: hover)").matches) {
    root.querySelector("a:hover")?.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
  }
}
root.addEventListener("click", event => {
  const link = event.target.closest("a[data-passage]");
  if (!link || references || mode === "link" || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  activate(link);
});
function reset() {
  activation++;
  document.getElementById("card-status").textContent = "";
  references?.stop();
  references = undefined;
  if (referencesOn.checked && trigger === "hover") activate();
}
const scriptSource = document.querySelector("#references-code code").textContent.split("\n")[1];
const showReferencesCode = () =>
  showCode("references-code", "html", [
    "<script",
    scriptSource,
    `  data-mode="${mode}"`,
    ...(mode === "card" && trigger === "hover" ? ['  data-trigger="hover"'] : []),
    "></" + "script>",
  ]);
referencesOn.addEventListener("change", () => {
  if (referencesOn.checked) links = wrapReferences(root);
  else unwrapReferences(links);
  reset();
  for (const button of modes.querySelectorAll("button")) button.disabled = !referencesOn.checked;
});
modes.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-mode]");
  if (!button || button.getAttribute("aria-pressed") === "true") return;
  for (const other of modes.querySelectorAll("button")) other.setAttribute("aria-pressed", String(other === button));
  mode = button.dataset.mode;
  trigger = button.dataset.trigger ?? "click";
  reset();
  showReferencesCode();
});
