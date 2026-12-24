import "@faith-tools/sensible-ui/code";

const contents = document.getElementById("contents");
const wideLayout = matchMedia("(min-width: 64rem)");
const sizeContents = () => { contents.open = wideLayout.matches; };
wideLayout.addEventListener("change", sizeContents);
contents.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || wideLayout.matches) return;
  contents.open = false;
  contents.querySelector("summary").focus();
});
document.addEventListener("click", (event) => {
  if (!wideLayout.matches && !contents.contains(event.target)) contents.open = false;
});
contents.addEventListener("focusout", (event) => {
  if (!wideLayout.matches && event.relatedTarget && !contents.contains(event.relatedTarget)) contents.open = false;
});
const syncTheme = () => {
  const theme = document.documentElement.classList.contains("dark") ? "dark" : "light";
  document.querySelector("#layout-demo, #share-demo")?.setAttribute("theme", theme);
};
document.getElementById("theme").onclick = () => {
  const dark = document.documentElement.classList.toggle("dark");
  try { sessionStorage.setItem("docs-dark", String(dark)); } catch {}
};
new MutationObserver(syncTheme).observe(document.documentElement, { attributeFilter: ["class"] });

const page = document.querySelector("main > section");
const showTarget = () => {
  const target = document.getElementById(location.hash.slice(1));
  if (!page.contains(target)) return;
  if (target.matches("[data-provider]")) {
    page.querySelector(`.audio-options button[value="${target.dataset.provider}"]`).click();
    page.querySelector('.segmented button[value="recordings"]').click();
  }
  for (let parent = target.closest("details"); parent; parent = parent.parentElement.closest("details")) parent.open = true;
  target.scrollIntoView({ block: "start" });
  target.querySelector(":scope > summary")?.focus({ preventScroll: true });
};
window.addEventListener("hashchange", showTarget);

switch (page.id) {
  case "audio": {
    const guide = document.getElementById("audio-providers");
    const providers = guide.querySelectorAll(".audio-options button");
    const steps = guide.querySelectorAll(".segmented button");
    const [back, next] = guide.querySelectorAll(".audio-actions button");
    function selectProvider(button) {
      for (const option of providers) option.setAttribute("aria-pressed", String(option === button));
      for (const panel of guide.querySelectorAll("[data-provider]")) panel.hidden = panel.dataset.provider !== button.value;
    }
    function selectStep(index, focus = true) {
      const step = steps[index];
      for (const option of steps) option.setAttribute("aria-pressed", String(option === step));
      for (const panel of guide.querySelectorAll("[data-step]")) panel.hidden = panel.dataset.step !== step.value;
      back.disabled = index === 0;
      next.hidden = index === steps.length - 1;
      next.textContent = index === 0 ? "Next: Find audio" : "Next: Play";
      back.onclick = () => selectStep(index - 1);
      next.onclick = () => selectStep(index + 1);
      if (focus) {
        step.focus({ preventScroll: true });
        if (step.getBoundingClientRect().top < 80) guide.scrollIntoView();
      }
    }
    providers.forEach(button => button.onclick = () => selectProvider(button));
    steps.forEach((button, index) => button.onclick = () => selectStep(index));
    selectProvider(providers[0]);
    selectStep(0, false);
    for (const controls of guide.querySelectorAll(":scope > [hidden]:not([data-step])")) controls.hidden = false;
    import("./audio.js");
    break;
  }
  case "data-sdk":
    document.getElementById("load-credit").onclick = async function () {
      this.disabled = true;
      try {
        const { showPassage } = await import("./attribution.js");
        await showPassage();
      } catch {
        this.textContent = "Couldn’t open the live example. Try again";
      } finally {
        this.disabled = false;
      }
    };
    break;
  case "reader":
    document.getElementById("start-reader").onclick = async function () {
      this.disabled = true;
      this.textContent = "Opening reader…";
      try {
        const [sdk, { initReader }] = await Promise.all([import("../src/index"), import("./reader.js")]);
        sdk.definePassageInput();
        sdk.defineVersionInput();
        sdk.defineScripturePassage();
        document.getElementById("reader-preview").replaceWith(document.getElementById("reader-form").content);
        initReader(document.querySelector("form[data-reader]"));
        document.getElementById("reading").focus();
      } catch {
        this.disabled = false;
        this.textContent = "Couldn’t open reader. Try again";
      }
    };
    break;
  case "permissions":
    document.getElementById("usage-provider").onchange = async function () {
      const status = document.getElementById("usage-status");
      status.textContent = "Loading usage guidance…";
      try {
        const { initUsage } = await import("./usage.ts");
        this.onchange = null;
        initUsage();
      } catch {
        this.value = "";
        status.textContent = "Couldn’t load usage guidance. Choose a provider to try again.";
      }
    };
    break;
  case "search": import("./search.ts"); break;
  case "references": import("./references.js"); break;
  case "passage":
    import("./passage.js");
    import("./input.js");
    import("./version.js");
    break;
  case "passage-input": import("./input.js"); break;
  case "version-input": import("./version.js"); break;
  case "share":
    syncTheme();
    import("../src/passage-input").then(({ definePassageInput }) => definePassageInput());
    import("../src/share").then(({ defineShare }) => defineShare());
    break;
}
showTarget();
