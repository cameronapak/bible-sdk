import "@faith-tools/sensible-ui/code";
import { passageError } from "./passage-error";

// The old single-page manual was linked directly from bookmarks and README examples.
function followHash() {
  const id = location.hash.slice(1);
  if (id && !document.getElementById(id) && id !== "top") {
    location.replace(`/docs/${location.search}${location.hash}`);
  }
  if (id === "agents") document.querySelector("#agents").open = true;
}
followHash();
window.addEventListener("hashchange", followHash);
document.querySelector('a[href="#agents"]').onclick = () => (document.querySelector("#agents").open = true);

const scheme = matchMedia("(prefers-color-scheme: dark)");
scheme.onchange = () => document.documentElement.classList.toggle("dark", scheme.matches);
document.querySelector("#theme").onclick = () => document.documentElement.classList.toggle("dark");

// Draw the engraved landscape with the current theme's ink and paper colors.
let drawing = '<circle cx="310" cy="80" r="33" fill="currentColor"/>';
for (let i = 0; i < 72; i++) {
  const length = i % 2 ? 57 : 48;
  drawing += `<path d="M349 80h${length}" transform="rotate(${i * 5} 310 80)" stroke="currentColor" opacity=".48" stroke-width=".65"/>`;
}
for (let j = 0; j < 4; j++) {
  const hills = [
    "M0 120 Q70 40 155 85 T330 102 T510 60",
    "M0 92 Q84 67 186 111 T384 105 T510 92",
    "M0 166 Q110 92 264 132 T510 105",
    "M0 127 Q100 132 200 164 T510 139",
  ][j];
  drawing += `<path d="${hills}V250H0Z" fill="var(--background)"/>`;
  for (let k = 0; k < 38; k++)
    drawing += `<path d="${hills}" transform="translate(0 ${k * 3.35})" stroke="currentColor" stroke-width="${0.6 + j * 0.32}" opacity="${0.44 + j * 0.17}"/>`;
}
document.querySelector("#hills").innerHTML =
  drawing + '<path fill="var(--background)" d="M292 123C160 164 424 140 215 225H305C440 135 200 159 292 123Z"/>';

// Only offer editions reviewed for this public demo. Catalog membership alone is not permission.
const sources = {
  "ao-lab": {
    name: "AO Lab",
    editions: [
      ["BSB", "Berean Standard Bible", "https://berean.bible/terms.htm"],
      ["eng_asv", "American Standard Version", "https://ebible.org/Scriptures/details.php?id=eng-asv"],
      ["eng_web", "World English Bible Classic", "https://ebible.org/Scriptures/details.php?id=eng-web"],
    ],
  },
  "bible-api": {
    name: "bible-api.com",
    editions: [
      ["web", "World English Bible"],
      ["asv", "American Standard Version"],
      ["bsb", "Berean Standard Bible"],
    ],
  },
};
const form = document.querySelector("#translations");
const select = form.querySelector("select");
const load = form.querySelector("button");
const status = form.querySelector('[role="status"]');
const live = document.querySelector("#live-passage");
let provider;
let request = 0;
let expiry;

function exampleCode(value, versionId) {
  const api = value === "bible-api";
  const code = document.createElement("sensible-code");
  code.dataset.sample = value;
  code.setAttribute("language", "javascript");
  code.dataset.toolbar = "copy";
  code.dataset.wrap = "true";
  const source = document.createElement("textarea");
  source.readOnly = true;
  source.textContent = `import { createScriptureClient }
  from "@faith-tools/bible-sdk/data";
${api ? 'import { createBibleApiProvider }\n  from "@faith-tools/bible-sdk/providers/bible-api";\n' : ""}
const bible = createScriptureClient(${api ? "{\n  provider: createBibleApiProvider(),\n}" : ""});
const p = await bible.getPassage({
  versionId: "${versionId}",
  passageId: "PSA.119.105"
});
console.log(p.text, p.attribution,
  p.licenses, p.instructions);`;
  code.append(source);
  return code;
}

function showEdition() {
  const source = sources[provider];
  const terms = document.createElement("a");
  terms.href =
    source.editions[select.selectedIndex][2] ?? "https://github.com/seven1m/open-bibles#translation-details";
  terms.textContent = "Translation terms";
  document.querySelector("#privacy").replaceChildren(`${source.name} sees your IP address when you load a verse. `, terms);
  document.querySelector("#example-code").replaceChildren(
    ...Object.entries(sources).map(([id, { editions }]) => exampleCode(id, id === provider ? select.value : editions[0][0])),
  );
  for (const sample of document.querySelectorAll(".panel [data-sample]")) sample.inert = sample.dataset.sample !== provider;
  status.textContent = "";
}
select.onchange = showEdition;

function chooseProvider(value) {
  if (value === provider) return;
  provider = value;
  request++;
  clearTimeout(expiry);
  clearPassage();
  load.disabled = select.disabled = false;
  load.ariaBusy = "false";
  for (const control of document.querySelectorAll(".choices button"))
    control.ariaPressed = String(control.value === value);
  for (const sample of document.querySelectorAll("#reading [data-sample]")) sample.hidden = sample.dataset.sample !== value;
  select.replaceChildren(...sources[value].editions.map(([id, title]) => new Option(title, id)));
  showEdition();
}

for (const group of document.querySelectorAll(".choices")) {
  for (const [value, { name }] of Object.entries(sources)) {
    const button = document.createElement("button");
    button.textContent = name;
    button.value = value;
    button.dataset.variant = "ghost";
    button.onclick = () => chooseProvider(value);
    group.append(button);
  }
}
chooseProvider("ao-lab");

function clearPassage() {
  live.hidden = true;
  for (const element of live.children) element.replaceChildren();
}

form.onsubmit = async (event) => {
  event.preventDefault();
  const current = ++request;
  const versionId = select.value;
  select.disabled = load.disabled = true;
  load.ariaBusy = "true";
  status.textContent = "Loading Psalm 119:105…";
  try {
    const { createScriptureClient } = await import("./data.ts");
    const adapter =
      provider === "bible-api" ? (await import("./providers/bible-api.ts")).createBibleApiProvider() : undefined;
    if (current !== request) return;
    const bible = createScriptureClient({ provider: adapter });
    const passage = await bible.getPassage({ versionId, passageId: "PSA.119.105" });
    if (current !== request) return;
    clearTimeout(expiry);
    for (const sample of document.querySelectorAll("#reading [data-sample]")) sample.hidden = true;
    const quote = live.querySelector("blockquote");
    quote.textContent = passage.text.trim().replace(/\n+/g, "\n");
    quote.dir = passage.display.direction ?? "auto";
    document.querySelector("#credit").textContent = `Psalm 119:105 · ${passage.attribution.text}`;
    const rights = document.querySelector("#rights");
    const license = passage.licenses[0];
    const publicDomain = license?.restrictions?.publicDomain === true || license?.name === "Public Domain";
    const notes = [];
    if (license?.name !== "Public Domain")
      notes.push(publicDomain ? "Public domain per source" : "Review edition rights");
    if (passage.instructions.some(({ code }) => code === "plain-text-limits")) notes.push("Plain text only");
    rights.replaceChildren(notes.join(" · "));
    for (const url of new Set([...passage.attribution.urls, license?.url])) {
      if (!url?.startsWith("https://")) continue;
      const link = document.createElement("a");
      link.href = url;
      if (passage.attribution.text.includes(url)) {
        const [before, after] = passage.attribution.text.split(url);
        link.textContent = url;
        document.querySelector("#credit").replaceChildren(`Psalm 119:105 · ${before}`, link, after);
      } else {
        link.textContent = url === license?.url ? "Edition" : "Source";
        if (rights.textContent) rights.append(" · ");
        rights.append(link);
      }
    }
    live.hidden = false;
    status.textContent = "";
    if (passage.cache)
      expiry = setTimeout(() => {
        clearPassage();
        status.textContent = "This reading expired. Load the verse again.";
      }, passage.cache.expiresAt - Date.now());
  } catch (error) {
    if (current === request)
      status.textContent = passageError[error.code] ?? "Couldn’t load this verse. Refresh the page and try again.";
  } finally {
    if (current === request) {
      select.disabled = load.disabled = false;
      load.ariaBusy = "false";
    }
  }
};

const project = document.querySelector("#project");
const recommendation = document.querySelector("#recommendation");
const guidance = {
  all: recommendation.textContent,
  keyless: "Start with AO Lab. Choose fetch.bible for publisher layouts or bible-api.com to self-host plain text.",
  church: "Start with AO Lab’s HTML script for sermon references. Check the edition’s terms before posting or streaming Scripture.",
  paid: "Check commercial rights for each edition. Declare commercial use with fetch.bible. API.Bible’s Starter plan excludes paid use.",
  languages: "Start with AO Lab’s translation picker. Check language, reading direction and book coverage for each edition.",
  search: "Use YouVersion for browser search or API.Bible on your server. Check which editions your account can search.",
  offline: "Use a custom provider with permitted downloads. Check the edition’s redistribution and storage rights first.",
};
project.onchange = () => {
  recommendation.textContent = guidance[project.value];
  for (const row of document.querySelectorAll("#comparison .grid")) {
    row.hidden = project.value !== "all" && !row.dataset.fit.split(" ").includes(project.value);
  }
};

for (const button of document.querySelectorAll("[data-copy]")) {
  const message = document.querySelector(`output[for="${button.dataset.copy}"]`);
  let timer;
  button.onclick = async () => {
    const source = document.getElementById(button.dataset.copy);
    try {
      await navigator.clipboard.writeText(source.innerText);
      message.textContent = "Copied";
    } catch {
      window.getSelection().selectAllChildren(source);
      message.textContent = "Selected. Copy manually.";
    }
    clearTimeout(timer);
    timer = setTimeout(() => (message.textContent = ""), 2000);
  };
}
