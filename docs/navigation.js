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
  for (const demo of document.querySelectorAll("#layout-demo, #share-demo, #audio-player :is(bible-sdk-audio, bible-sdk-passage)")) demo.setAttribute("theme", theme);
};
document.getElementById("theme").onclick = () => {
  const dark = document.documentElement.classList.toggle("dark");
  try { sessionStorage.setItem("docs-dark", String(dark)); } catch {}
};
new MutationObserver(syncTheme).observe(document.documentElement, { attributeFilter: ["class"] });

const page = document.querySelector("main > section");
const outline = document.querySelector(".page-outline");
if (outline) {
  const links = [...outline.querySelectorAll("a")];
  const headings = links.map(link => document.getElementById(link.hash.slice(1)));
  // A reader can collapse a section and follow its link again without a hash change.
  outline.addEventListener("click", event => {
    if (event.target.closest("a")?.hash === location.hash) showTarget();
  });
  let current;
  const markSection = () => {
    if (!outline.offsetWidth) return;
    // Several headings can share the last screen, or the whole page may fit.
    const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
    const index = headings.findLastIndex(heading => heading.getBoundingClientRect().top <= 80);
    const selected = atEnd && links.find((link, i) => link.hash === location.hash && headings[i].getBoundingClientRect().top >= 0);
    const link = selected || (atEnd && window.scrollY > 0 ? links.at(-1) : links[Math.max(0, index)]);
    if (link === current) return;
    current?.removeAttribute("aria-current");
    current = link;
    link.setAttribute("aria-current", "location");
    if (link.offsetTop < outline.scrollTop || link.offsetTop + link.offsetHeight > outline.scrollTop + outline.clientHeight) {
      outline.scrollTop = link.offsetTop - outline.clientHeight / 2;
    }
  };
  window.addEventListener("scroll", markSection);
  window.addEventListener("resize", markSection);
  window.addEventListener("hashchange", markSection);
  new ResizeObserver(markSection).observe(page);
}
const showTarget = () => {
  const target = document.getElementById(location.hash.slice(1));
  if (!page.contains(target)) return;
  const provider = target.closest("#audio-providers [data-provider]");
  if (provider) page.querySelector(`.audio-options button[value="${provider.dataset.provider}"]`).click();
  for (let parent = target.closest("details"); parent; parent = parent.parentElement.closest("details")) parent.open = true;
  target.scrollIntoView({ block: "start" });
  target.querySelector(":scope > summary")?.focus({ preventScroll: true });
};
window.addEventListener("hashchange", showTarget);

switch (page.id) {
  case "cli": {
    const copy = document.getElementById("copy-setup");
    const prompt = document.getElementById("agent-prompt");
    const manual = document.getElementById("manual-copy");
    const label = copy.textContent;
    let reset;
    copy.hidden = false;
    copy.onclick = async () => {
      clearTimeout(reset);
      try {
        await navigator.clipboard.writeText(prompt.value);
        manual.hidden = true;
        copy.textContent = "Copied! Paste in chat";
        reset = setTimeout(() => { copy.textContent = label; }, 2500);
      } catch {
        copy.textContent = label;
        manual.hidden = false;
        prompt.closest("details").open = true;
        prompt.focus();
        prompt.select();
      }
    };
    break;
  }
  case "audio": {
    const guide = document.getElementById("audio-providers");
    const providers = guide.querySelectorAll(".audio-options button");
    function selectProvider(button) {
      for (const option of providers) option.setAttribute("aria-pressed", String(option === button));
      for (const panel of guide.querySelectorAll("[data-provider]")) panel.hidden = panel.dataset.provider !== button.value;
    }
    providers.forEach(button => button.onclick = () => selectProvider(button));
    selectProvider(providers[0]);
    document.getElementById("audio-choices").hidden = false;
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
  case "audio-player":
    syncTheme();
    import("./audio.ts");
    break;
  case "share":
    syncTheme();
    import("../src/passage-input").then(({ definePassageInput }) => definePassageInput());
    import("../src/share").then(({ defineShare }) => defineShare());
    break;
}
showTarget();
