import { showCode } from "./code";
import { versionCode } from "./examples";

const versionInput = document.querySelector("#version-demo, #pick-version");
const change = versionInput.querySelector("button");
const status = versionInput.querySelector('[role="status"]');
change.disabled = false;
change.onclick = async () => {
  if (change.getAttribute("aria-disabled") === "true") return;
  change.setAttribute("aria-disabled", "true");
  status.textContent = "Loading translation picker…";
  try {
    const { defineVersionInput } = await import("../src/version-input");
    // Keep the tab position while the picker loads its catalog, unless the reader moved on.
    const field = versionInput.parentElement;
    if (document.activeElement === change) {
      field.tabIndex = -1;
      field.focus({ preventScroll: true });
    }
    versionInput.addEventListener("scripture-versions-load", () => {
      if (document.activeElement === field) versionInput.focus();
    }, { once: true });
    defineVersionInput();
  } catch {
    change.removeAttribute("aria-disabled");
    status.textContent = "Couldn’t load the picker. Try again.";
  }
};

// Translation picker: show the chosen provider ID and matching markup.
if (versionInput.id === "version-demo") versionInput.addEventListener("change", ({ detail }) => {
  document.getElementById("version-value").textContent = detail.bibleVersionId;
  showCode("version-code", "html", versionCode(versionInput.value || "BSB"));
});
