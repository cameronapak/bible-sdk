import { createScriptureClient, ScriptureError, type SearchKind, type SearchOptions, type SearchResult, type VideoSummary } from "../src/data";
import { createYouVersionProvider } from "../src/providers/youversion";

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
let revision = 0;
let cursor: string | null = null;
let pageNumber = 0;

type Groups = Pick<SearchResult<"all">, Exclude<SearchKind, "all">>;
const samples: Groups = {
  passages: ["ROM.15.13", "HEB.11.1", "ROM.12.12"].map(sourceId => ({ sourceId, passageId: sourceId })),
  images: [{ id: "example-image", passageId: "ROM.15.13" }],
  videos: [{ id: "example-video" }],
  topics: [{ text: "Hope", subtopics: ["Faith", "Encouragement"] }],
};

// The grouped preview only returns video IDs. A video search also returns titles.
type DisplayGroups = Omit<Groups, "videos"> & { videos: readonly (VideoSummary & { title?: string })[] };
function render(groups: Partial<DisplayGroups>) {
  results.replaceChildren();
  results.scrollTop = 0;
  let count = 0;
  for (const [name, items] of Object.entries(groups)) {
    if (!items.length) continue;
    if (kind.value === "all") {
      const heading = document.createElement("h4");
      heading.textContent = `${name[0].toUpperCase()}${name.slice(1)} (${items.length})`;
      results.append(heading);
    }
    const list = document.createElement("ul");
    for (const hit of items) {
      const row = document.createElement("li");
      if ("text" in hit) {
        const subtopics = document.createElement("span");
        subtopics.textContent = hit.subtopics.join(", ");
        row.append(hit.text, subtopics);
      } else if ("sourceId" in hit) {
        row.append(hit.reference ?? hit.sourceId);
        if (!hit.passageId) row.append("Cross-chapter or provider reference");
      } else {
        const details = document.createElement("details");
        const summary = document.createElement("summary");
        summary.textContent = "passageId" in hit ? `Image · ${hit.passageId}` : hit.title || `Video ${list.childElementCount + 1}`;
        const id = document.createElement("code");
        id.textContent = hit.id;
        details.append(summary, id);
        row.append(details);
      }
      list.append(row);
    }
    results.append(list);
    count += items.length;
  }
  return count;
}

function busy(button?: HTMLButtonElement) {
  for (const action of [submit, next]) {
    action.disabled = !!button;
    action.setAttribute("aria-busy", String(action === button));
  }
}

function update() {
  revision++;
  busy();
  cursor = null;
  next.hidden = true;
  const youversion = provider.value === "YouVersion";
  const server = provider.value === "API.Bible";
  form.querySelector<HTMLElement>("#search-server")!.hidden = !server;
  if (!youversion) {
    live.checked = false;
    kind.value = "passages";
  }
  live.parentElement!.hidden = !youversion;
  kind.parentElement!.hidden = !youversion && !server;
  kind.disabled = !youversion;
  settings.hidden = settings.disabled = !live.checked;
  results.replaceChildren();
  if (!live.checked) {
    key.value = "";
    if (!youversion && !server) {
      status.textContent = `${provider.value} has no native search. The SDK returns “unsupported” without sending a request.`;
      return;
    }
    status.textContent = "Example results for “hope” · No request sent";
    const selected = kind.value as SearchKind;
    if (selected === "videos") render({ videos: [{ id: "example-video", title: "What is hope?" }] });
    else render(selected === "all" ? samples : { [selected]: samples[selected] });
    return;
  }
  for (const [name, kinds] of Object.entries({
    version: ["passages", "images", "all"], language: ["videos", "topics", "all"], size: ["passages", "images", "videos"],
  })) {
    const field = input(name);
    field.parentElement!.hidden = field.disabled = !kinds.includes(kind.value);
  }
  status.textContent = "Press Search to send your query to YouVersion.";
}

function request(): SearchOptions<"youversion"> {
  const query = input("query").value;
  const versionId = input("version").value;
  const language = input("language").value;
  const pageSize = input("size").valueAsNumber;
  switch (kind.value) {
    case "all": return { kind: "all", query, language, versionId };
    case "topics": return { kind: "topics", query, language };
    case "videos": return { kind: "videos", query, language, pageSize };
    case "images": return { kind: "images", query, versionId, pageSize };
    default: return { kind: "passages", query, versionId, pageSize };
  }
}

async function search(more: boolean) {
  if (!live.checked || provider.value !== "YouVersion" || submit.disabled) return;
  const current = ++revision;
  busy(more ? next : submit);
  status.textContent = "Searching YouVersion…";
  try {
    const client = createScriptureClient({ provider: createYouVersionProvider({ yvpPublicAppKey: key.value.trim() }) });
    const page = await client.search(more && cursor ? { cursor } : request());
    if (current !== revision) return;
    const count = page.kind === "all"
      ? render({ passages: page.passages, images: page.images, videos: page.videos, topics: page.topics })
      : render({ [page.kind]: page.items });
    pageNumber = more ? pageNumber + 1 : 1;
    cursor = page.nextCursor;
    next.hidden = !cursor;
    status.textContent = count
      ? `${count} ${count === 1 ? "result" : "results"} for “${page.query}”${cursor || more ? ` · Page ${pageNumber}` : ""}`
      : `No results for “${page.query}”. Try another search.`;
    if (more && !cursor && count) results.focus({ preventScroll: true });
  } catch (error) {
    if (current !== revision) return;
    const code = error instanceof ScriptureError ? error.code : undefined;
    status.textContent = code === "authentication" ? "Check your YouVersion public app key and its allowed domains."
      : code === "rate_limit" ? "YouVersion’s request limit was reached. Try again later."
      : code === "invalid_reference" ? "Check your query. YouVersion accepts up to 100 characters."
      : "YouVersion couldn’t complete this search. Check your connection, public app key and settings.";
  } finally {
    if (current === revision) busy();
  }
}

provider.addEventListener("change", update);
kind.addEventListener("change", update);
live.addEventListener("change", update);
settings.addEventListener("input", update);
form.addEventListener("submit", event => {
  event.preventDefault();
  void search(false);
});
next.addEventListener("click", () => void search(true));
window.addEventListener("pagehide", () => {
  live.checked = false;
  update();
});
update();
