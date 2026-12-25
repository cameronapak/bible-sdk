import { formatPassageForDisplay, tryParsePassage } from "grab-bcv";
import type { SearchKind, SearchOptions, SearchResult, VideoSummary } from "../src/data";
import { hope } from "./examples";
import { showCode } from "./code";

const form = document.querySelector<HTMLFormElement>("#search-playground")!;
const input = (name: string) => form.querySelector<HTMLInputElement>(`#search-${name}`)!;
const provider = form.querySelector<HTMLSelectElement>("#search-provider")!;
const kind = form.querySelector<HTMLSelectElement>("#search-kind")!;
const live = input("live");
const key = input("key");
const settings = form.querySelector("fieldset")!;
const submit = form.querySelector<HTMLButtonElement>("#search-submit")!;
const next = form.querySelector<HTMLButtonElement>("#search-next")!;
const status = form.querySelector("[role=status]")!;
const results = form.querySelector<HTMLElement>("#search-results")!;
const output = form.querySelector<HTMLElement>("#search-output")!;
const showJson = form.querySelector<HTMLInputElement>("#search-show-json");
const json = document.getElementById("search-json")!;
const styles = document.querySelectorAll<HTMLButtonElement>("#search-style button");
let response: SearchResult | undefined;
let revision = 0;
let cursor: string | null = null;
let pageNumber = 0;

type Groups = Pick<SearchResult<"all">, Exclude<SearchKind, "all" | "videos">> & {
  videos: readonly (VideoSummary & { title?: string })[];
};
const examples = new Map([
  ["hope", { ids: hope, related: ["Faith", "Encouragement"] }],
  ["peace", { ids: ["JHN.14.27", "PHP.4.7", "ISA.26.3"], related: ["Rest", "Trust"] }],
  ["love", { ids: ["1CO.13.4-7", "JHN.3.16", "1JN.4.19"], related: ["Kindness", "Grace"] }],
]);
const queryInput = input("query");
const topics = form.querySelectorAll<HTMLButtonElement>(".examples button");
const params = new URLSearchParams(location.search);
const initialTopic = params.get("topic") ?? "";
let topic = examples.has(initialTopic) ? initialTopic : "hope";
queryInput.value = topic;
for (const [name, select] of [["provider", provider], ["kind", kind]] as const) {
  select.value = [...select.options].find(option => option.value === params.get(name))?.value ?? select.options[0].value;
}
const initialStyle = params.get("style") === "effect" ? styles[1] : styles[0];
for (const button of styles) button.ariaPressed = String(button === initialStyle);

// Share only curated examples. Live input and credentials never enter links or history.
function syncExampleLinks() {
  const search = new URLSearchParams();
  if (provider.selectedIndex) search.set("provider", provider.value);
  if (kind.selectedIndex) search.set("kind", kind.value);
  if (topic !== "hope") search.set("topic", topic);
  if (styles[1].ariaPressed === "true") search.set("style", "effect");
  const url = new URL(location.href);
  url.search = search.toString();
  // The async feedback widget may read the activation flag after this reset.
  if (params.has("amp")) url.searchParams.set("amp", "");
  if (url.href !== location.href) history.replaceState(history.state, "", url);
  for (const link of document.querySelectorAll<HTMLAnchorElement>("[data-search-link]")) link.search = search.toString();
}

function samplePage(): SearchResult {
  const query = topic;
  const example = examples.get(query)!;
  const samples: Groups = {
    passages: example.ids.map(sourceId => ({ sourceId, passageId: sourceId })),
    images: [{ id: "example-image", passageId: example.ids[0] }],
    videos: [{ id: "example-video" }],
    topics: [{ text: query[0].toUpperCase() + query.slice(1), subtopics: example.related }],
  };
  const base = { query, nextCursor: null, provider: "youversion" };
  const versionId = input("version").defaultValue;
  if (provider.value === "ESV") {
    const items = example.ids.map(id => {
      const passageId = id.split("-")[0];
      return { sourceId: passageId, passageId, reference: reference(passageId) };
    });
    return { ...base, provider: "esv", kind: "passages", versionId: "ESV", items, total: items.length };
  }
  switch (kind.value) {
    case "all": return { ...base, kind: "all", versionId, ...samples };
    case "topics": return { ...base, kind: "topics", items: samples.topics };
    case "videos": return { ...base, kind: "videos", items: [{ id: "example-video", title: `What is ${query}?` }] };
    case "images": return { ...base, kind: "images", versionId, items: samples.images };
    default: return provider.value === "API.Bible"
      ? { ...base, provider: "api-bible", kind: "passages", versionId: "bba9f40183526463-01", items: samples.passages, total: samples.passages.length }
      : { ...base, kind: "passages", versionId, items: samples.passages };
  }
}

function reference(id: string) {
  const parsed = tryParsePassage(id);
  return parsed.ok ? formatPassageForDisplay(parsed.value) : id;
}

function displayJson() {
  if (showJson) json.hidden = !showJson.checked;
  if (response && (!showJson || showJson.checked)) showCode("search-json", "json", [JSON.stringify(response, null, 2)]);
}

function render(page?: SearchResult) {
  response = page;
  output.hidden = !page;
  if (showJson) showJson.parentElement!.hidden = !page;
  json.replaceChildren();
  results.replaceChildren();
  if (!page) return 0;
  displayJson();
  results.scrollTop = 0;
  const groups: Partial<Groups> = page.kind === "all"
    ? { passages: page.passages, images: page.images, videos: page.videos, topics: page.topics }
    : { [page.kind]: page.items };
  let count = 0;
  for (const [name, items] of Object.entries(groups)) {
    if (!items.length) continue;
    count += items.length;
    if (page.kind === "all") {
      const heading = document.createElement("h2");
      heading.textContent = `${name[0].toUpperCase()}${name.slice(1)} (${items.length})`;
      results.append(heading);
      if (name === "videos") {
        const note = document.createElement("p");
        note.textContent = "This preview includes only video IDs. Choose Videos for titles.";
        results.append(note);
        continue;
      }
    }
    const list = document.createElement("ul");
    for (const hit of items) {
      const row = document.createElement("li");
      if ("text" in hit) {
        const subtopics = document.createElement("span");
        subtopics.textContent = hit.subtopics.join(", ");
        row.append(hit.text, subtopics);
      } else if ("sourceId" in hit) {
        row.append(hit.reference ?? (hit.passageId ? reference(hit.passageId) : hit.sourceId));
        // Explorer adds BSB excerpts to marked rows. ESV examples show references only.
        if (hit.passageId && page.provider !== "esv") row.dataset.passageId = hit.passageId;
      } else if ("passageId" in hit) {
        row.append(`Image · ${reference(hit.passageId)}`);
      } else {
        row.append(hit.title || "Untitled video");
      }
      list.append(row);
    }
    results.append(list);
  }
  results.dispatchEvent(new Event("render"));
  return count;
}

function busy(button?: HTMLButtonElement) {
  for (const action of [submit, next]) {
    action.disabled = !!button;
    action.setAttribute("aria-busy", String(action === button));
  }
}

function update(event?: Event) {
  revision++;
  busy();
  cursor = null;
  next.hidden = true;
  const youversion = provider.value === "YouVersion";
  const server = provider.value === "API.Bible" || provider.value === "ESV";
  const notice = form.querySelector<HTMLElement>("#search-server")!;
  notice.hidden = !server;
  for (const message of notice.querySelectorAll<HTMLElement>("[data-provider]")) message.hidden = message.dataset.provider !== provider.value;
  if (!youversion) {
    live.checked = false;
    kind.value = "passages";
  }
  live.parentElement!.hidden = !youversion;
  kind.parentElement!.hidden = !youversion && !server;
  kind.disabled = !youversion;
  settings.hidden = settings.disabled = !live.checked;
  if (event?.type !== "input") syncExampleLinks();
  form.dataset.mode = live.checked ? "live" : youversion || server ? "example" : "unsupported";
  for (const button of topics) button.ariaPressed = String(button.value === topic);
  const label = document.getElementById("json-label")!;
  label.textContent = live.checked ? "Live JSON" : "Example JSON";
  json.setAttribute("aria-label", label.textContent);
  render();
  if (!live.checked) {
    key.value = "";
    showSearchCode();
    if (!youversion && !server) {
      status.textContent = `${provider.selectedOptions[0].label} doesn’t support keyword search. Choose YouVersion for browser search or API.Bible or ESV for server search. No request was sent.`;
      return;
    }
    const count = render(samplePage());
    status.textContent = `${count} example ${count === 1 ? "result" : "results"} for “${topic}”`;
    return;
  }
  for (const [name, kinds] of Object.entries({
    version: ["passages", "images", "all"], language: ["videos", "topics", "all"], size: ["passages", "images", "videos"],
  })) {
    const field = input(name);
    field.parentElement!.hidden = field.disabled = !kinds.includes(kind.value);
  }
  status.textContent = "Press Search to send your query to YouVersion.";
  if (event?.target !== key) showSearchCode();
}

function request(): SearchOptions<"youversion"> {
  const value = (name: string) => live.checked ? input(name).value : input(name).defaultValue;
  const query = live.checked ? value("query") : topic;
  const versionId = value("version");
  const language = value("language");
  const pageSize = Number(value("size"));
  switch (kind.value) {
    case "all": return { kind: "all", query, language, versionId };
    case "topics": return { kind: "topics", query, language };
    case "videos": return { kind: "videos", query, language, pageSize };
    case "images": return { kind: "images", query, versionId, pageSize };
    default: return { kind: "passages", query, versionId, pageSize };
  }
}

function showSearchCode() {
  const effect = styles[1].getAttribute("aria-pressed") === "true";
  const lines = [`import { createScriptureClient } from "@faith-tools/bible-sdk/data${effect ? "/effect" : ""}";`];
  let options: SearchOptions | undefined;
  switch (provider.value) {
    case "YouVersion":
      options = request();
      lines.push('import { createYouVersionProvider } from "@faith-tools/bible-sdk/providers/youversion";', "",
        'const provider = createYouVersionProvider({ yvpPublicAppKey: "YOUR_PUBLIC_APP_KEY" });');
      break;
    case "ESV":
      options = { query: topic, pageSize: Number(input("size").defaultValue) };
      lines.unshift("// Server only. Keep queries, cursors and responses out of logs and AI.");
      lines.push('import { createEsvProvider } from "@faith-tools/bible-sdk/providers/esv";', "",
        'const apiKey = process.env.ESV_API_KEY;',
        'if (!apiKey) throw new Error("Set your private Crossway key.");',
        'const provider = createEsvProvider({ apiKey });');
      break;
    case "API.Bible":
      options = { query: topic, pageSize: Number(input("size").defaultValue) };
      lines.unshift("// Server only. Use an edition licensed for your app.");
      lines.push('import { createApiBibleProvider } from "@faith-tools/bible-sdk/providers/api-bible";', "",
        'const apiKey = process.env.API_DOT_BIBLE_API_KEY;',
        'if (!apiKey) throw new Error("Set the server’s API.Bible key.");',
        'const provider = createApiBibleProvider({ apiKey, defaultVersionId: "bba9f40183526463-01" });');
      break;
    case "AO Lab":
      lines.push('import { aoLabProvider as provider } from "@faith-tools/bible-sdk/providers/ao-lab";');
      break;
    case "fetch.bible":
      lines.push('import { createFetchBibleProvider } from "@faith-tools/bible-sdk/providers/fetch-bible";', "",
        'const provider = createFetchBibleProvider({ usage: { commercial: false } });');
      break;
    case "bible-api.com":
      lines.push('import { createBibleApiProvider } from "@faith-tools/bible-sdk/providers/bible-api";', "",
        'const provider = createBibleApiProvider();');
      break;
  }
  lines.push("const client = createScriptureClient({ provider });", "");
  if (!options) {
    lines.push("console.log(client.capabilities.search); // false");
  } else if (form.querySelector("input:invalid:not(#search-key)")) {
    lines.push("// Complete the search fields above to generate the request.");
  } else {
    if (effect) lines.unshift('import { Effect } from "effect";');
    const run = effect ? "yield*" : "await";
    const body = [`const page = ${run} client.search({`];
    for (const [name, value] of Object.entries(options)) {
      body.push(`  ${name}: ${JSON.stringify(value).replaceAll("<", "\\u003c")},`);
    }
    body.push("});", provider.value === "ESV" ? "const references = page.items.map(hit => hit.reference);" : options.kind === "all"
      ? "console.log(page.passages, page.images, page.videos, page.topics);"
      : "console.log(page.items);");
    if ("pageSize" in options) {
      body.push("", "if (page.nextCursor) {", `  const more = ${run} client.search({ cursor: page.nextCursor });`,
        provider.value === "ESV" ? "  references.push(...more.items.map(hit => hit.reference));" : "  console.log(more.items);", "}");
    }
    if (effect) {
      lines.push("const program = Effect.gen(function*() {", ...body.map(line => line && `  ${line}`), "});", "", "await Effect.runPromise(program);");
    } else lines.push(...body);
  }
  showCode("search-code", "js", lines);
}

async function search(more: boolean) {
  if (!live.checked || provider.value !== "YouVersion" || submit.disabled) return;
  const current = ++revision;
  busy(more ? next : submit);
  status.textContent = "Searching YouVersion…";
  let ScriptureError: typeof import("../src/data").ScriptureError | undefined;
  try {
    const [data, { createYouVersionProvider }] = await Promise.all([import("../src/data"), import("../src/providers/youversion")]);
    if (current !== revision) return;
    ScriptureError = data.ScriptureError;
    const { createScriptureClient } = data;
    const client = createScriptureClient({ provider: createYouVersionProvider({ yvpPublicAppKey: key.value.trim() }) });
    const page = await client.search(more && cursor ? { cursor } : request());
    if (current !== revision) return;
    const count = render(page);
    pageNumber = more ? pageNumber + 1 : 1;
    cursor = page.nextCursor;
    next.hidden = !cursor;
    status.textContent = count
      ? `${count} ${count === 1 ? "result" : "results"} for “${page.query}”${cursor || more ? ` · Page ${pageNumber}` : ""}`
      : `No results for “${page.query}”. Try another search.`;
    if (more && !cursor && count) results.focus({ preventScroll: true });
  } catch (error) {
    if (current !== revision) return;
    const code = ScriptureError && error instanceof ScriptureError ? error.code : undefined;
    status.textContent = code === "authentication" ? "Check your YouVersion public app key and its allowed domains."
      : code === "rate_limit" ? "YouVersion’s request limit was reached. Try again later."
      : code === "invalid_reference" ? "Check your query. YouVersion accepts up to 100 characters."
      : code === "unavailable" ? "Check the version ID and language against your app’s available translations."
      : code === "unsupported" ? "Choose Passages or check which result types this provider supports."
      : code === "timeout" ? "YouVersion took too long to respond. Try again in a moment."
      : code === "invalid_response" ? "YouVersion returned unreadable results. Try again later or report the query to the site owner."
      : "YouVersion couldn’t complete this search. Check your connection, public app key and settings.";
  } finally {
    if (current === revision) busy();
  }
}

showJson?.addEventListener("change", displayJson);
for (const style of styles) {
  style.addEventListener("click", () => {
    for (const button of styles) button.setAttribute("aria-pressed", String(button === style));
    syncExampleLinks();
    showSearchCode();
  });
}
provider.addEventListener("change", update);
kind.addEventListener("change", update);
live.addEventListener("change", update);
settings.addEventListener("input", update);
for (const button of topics) {
  button.onclick = () => {
    topic = queryInput.value = button.value;
    update();
  };
}
form.addEventListener("submit", event => {
  event.preventDefault();
  if (!live.checked) return update();
  void search(false);
});
next.addEventListener("click", () => void search(true));
function leaveLiveSearch() {
  if (!live.checked) return;
  live.checked = false;
  update();
}
window.addEventListener("pagehide", leaveLiveSearch);
window.addEventListener("hashchange", () => {
  if (!form.getClientRects().length) leaveLiveSearch();
});
update();
