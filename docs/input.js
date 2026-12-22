import { showCode } from "./code";
import { inputCode } from "./examples";

// Keep a native field usable while autocomplete and its locale runtime download.
const input = document.querySelector("#input-demo, #pick-passage");
const field = input.querySelector("input");
field.disabled = false;
field.autocomplete = "off";
field.onchange = event => event.stopPropagation();
let submitted = false;
let composing = false;
field.onkeydown = event => {
  if (event.key === "Enter" && !event.isComposing) submitted = true;
};
field.oninput = () => { submitted = false; };
const upgrade = async () => {
  if (input.shadowRoot) return;
  const sdk = await import("../src/passage-input").catch(() => null);
  if (!sdk) {
    field.setCustomValidity("Couldn’t load autocomplete. Refresh the page to try again.");
    if (document.activeElement === field) field.reportValidity();
    return;
  }
  if (input.shadowRoot || composing) return;
  const focused = document.activeElement === field;
  const { value, selectionStart, selectionEnd } = field;
  sdk.definePassageInput();
  if (focused && !submitted) {
    const editor = input.shadowRoot.querySelector('[part="input"]');
    editor.value = value;
    input.focus({ preventScroll: true });
    editor.setSelectionRange(selectionStart, selectionEnd);
  } else {
    if (value !== field.defaultValue) {
      input.value = value;
      input.dispatchEvent(new Event("change"));
    }
    if (focused) input.focus({ preventScroll: true });
  }
};
field.addEventListener("compositionstart", () => { composing = true; });
field.addEventListener("compositionend", () => { composing = false; upgrade(); });
field.onfocus = upgrade;
document.querySelector(`label[for="${input.id}"]`).onclick = () => {
  if (!input.shadowRoot) field.focus();
};
document.getElementById("pick-version")?.addEventListener("scripture-versions-load", upgrade, { once: true });

// Passage input: show its value and the markup for the chosen book order.
if (input.id === "input-demo") input.addEventListener("change", () => {
  document.getElementById("input-value").textContent = input.value || "(empty)";
});
document.getElementById("input-order")?.addEventListener("change", ({ target }) => {
  if (target.checked) input.setAttribute("book-order", "alphabetical");
  else input.removeAttribute("book-order");
  showCode("input-code", "html", inputCode(target.checked));
});
