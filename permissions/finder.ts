import "@faith-tools/sensible-ui/code";
import "@faith-tools/sensible-ui/combobox/js";
import { showCode } from "../docs/code";
import { passageCode } from "../docs/examples";
import { correctionLinks } from "./corrections";
import { Effect, Schema } from "effect";
import { createScriptureClient, ScriptureError, type BibleChapter, type BibleVersion, type ScripturePassage, type VersionUsage } from "../src/data";
import { aoLab } from "../src/providers";
import { createFetchBibleProvider } from "../src/providers/fetch-bible";
import { createBibleApiProvider } from "../src/providers/bible-api";
import { httpGetJson } from "../src/runtime";
import { allowsUses, usableSource, usageLabels as verdicts, usageRows as decisions, usageVerdict } from "../src/usage";
import { providerListings, publisherAnswer, publisherGuides } from "../src/publisher-guidance";

const client = createScriptureClient();
const catalogs = {
  "AO Lab": client,
  // Include restricted entries for discovery. Only the SDK's usage decisions determine a match.
  "fetch.bible": createScriptureClient({ provider: createFetchBibleProvider({ usage: { commercial: false, limitless: false } }) }),
  "bible-api.com": createScriptureClient({ provider: createBibleApiProvider() }),
};
type Catalog = keyof typeof catalogs;
type Listing = BibleVersion & { catalog: Catalog; family?: string };
// Shared source IDs (openapi/fetch-bible/README.md) connect searches, never grants or files.
const families: Record<string, Partial<Record<Catalog, string>>> = {
  bsb: { "AO Lab": "BSB", "fetch.bible": "eng_bsb" },
  porbr2018: { "AO Lab": "por_blj", "fetch.bible": "por_blj", "bible-api.com": "blivre" },
  porblt: { "AO Lab": "por_blt", "fetch.bible": "por_blt", "bible-api.com": "blt" },
  porbrbsl: { "AO Lab": "por_bsl", "fetch.bible": "por_bpm", "bible-api.com": "bpm" },
  portft: { "AO Lab": "por_tft", "fetch.bible": "por_tft", "bible-api.com": "tftp" },
  poronbv: { "AO Lab": "por_onbv", "fetch.bible": "por_bib", "bible-api.com": "onbv" },
};
const finder = document.getElementById("finder")!;
const search = finder.querySelector<HTMLInputElement>('[type="search"]')!;
const suggestions = document.getElementById("suggestions")!;
const alternatives = document.getElementById("alternatives")!;
const publisher = document.getElementById("publisher-result")!;
const guides = Object.entries(publisherGuides);
const start = document.getElementById("start")!;
const comparison = document.getElementById("comparison")!;
const results = finder.querySelector<HTMLElement>(".results")!;
const lookupStatus = document.getElementById("lookup-status")!;
const scope = finder.querySelector<HTMLDetailsElement>("#scope")!;
const form = finder.querySelector<HTMLFormElement>("#project-options")!;
const fields = form.querySelector("fieldset")!;
const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const addLanguage = document.getElementById("add-language")!;
const status = results.querySelector<HTMLElement>('[role="status"]')!;
const editions = document.getElementById("editions")!;
const [language, book] = form.querySelectorAll("select");
const directories = document.getElementById("directories")!;
const availability = document.getElementById("catalog-status")!;
let versions: Listing[] = [];
let generation = 0;
type Choice = Listing | { id: string; title: string; language: string; catalog?: undefined };
let selected: Choice | undefined;

addLanguage.onclick = () => {
  const select = language.cloneNode(true) as HTMLSelectElement;
  select.required = false;
  select.add(new Option("Choose language", ""), 0);
  select.value = "";
  select.setAttribute("aria-label", "Additional language");
  const row = document.createElement("div");
  const remove = document.createElement("button");
  remove.type = "button";
  remove.dataset.variant = "ghost";
  remove.textContent = "Remove";
  remove.onclick = () => {
    row.remove();
    addLanguage.focus();
    updateScope();
  };
  row.append(select, remove);
  addLanguage.before(row);
  select.focus();
};

async function load() {
  button.disabled = true;
  status.ariaBusy = "true";
  status.textContent = "Loading translations…";
  try {
    const names = Object.keys(catalogs) as Catalog[];
    const loaded = await Promise.allSettled(names.map(name => catalogs[name].listVersions()));
    const missing: string[] = [];
    versions = loaded.flatMap((result, i) => {
      const catalog = names[i];
      if (result.status === "rejected" || !result.value.length) {
        missing.push(catalog);
        return [];
      }
      return result.value.map(v => ({ ...v, catalog, family: Object.keys(families).find(key => families[key][catalog] === v.id) }));
    });
    availability.textContent = missing.length ? `Unavailable: ${missing.join(", ")}. Reload to retry.` : "";
    const languages = new Map<string, string>();
    for (const v of versions) if (v.language && !languages.has(v.language)) languages.set(v.language, v.languageName || v.language);
    languages.set("en", "English");
    language.replaceChildren();
    for (const [id, name] of [...languages].sort((a, b) => a[1].localeCompare(b[1]))) {
      language.add(new Option(name, id));
    }
    language.value = selected?.language || "en";
    book.options.length = 1;
    book.disabled = false;
    book.options[0].text = "Any book";
    try {
      for (const { id, title } of await client.listBooks({ versionId: "BSB" })) book.add(new Option(title, id));
    } catch {
      book.disabled = true;
      book.options[0].text = "Books unavailable. Reload to retry.";
    }
    fields.disabled = false;
  } catch {
    availability.textContent = "Couldn’t load translations. Reload to retry.";
    button.textContent = "Retry";
  } finally {
    status.ariaBusy = "false";
    button.disabled = false;
    lookupStatus.ariaBusy = "false";
    updateScope();
    if (!start.hidden) lookup(pending);
  }
}

function text(tag: string, value: string) {
  const element = document.createElement(tag);
  element.textContent = value;
  return element;
}

function corrections(subject: string, file: string) {
  const urls = correctionLinks(subject, file);
  const links = text("small", "");
  links.className = "corrections";
  const report = document.createElement("a");
  report.href = urls.report;
  report.textContent = "Report incorrect data";
  const contribute = document.createElement("a");
  contribute.href = urls.contribute;
  contribute.textContent = "Contribute on GitHub";
  links.append(report, contribute);
  return links;
}

const help = document.getElementById("finder-help")!;
const guidance = help.querySelector("p")!;
let feedback = corrections("Bible SDK translation finder", "permissions/index.html");
help.append(feedback);

function useIcon(key: string) {
  return fields.querySelector(`input[value="${key === "redistribution" ? "bundle" : key}"] + svg`)!.cloneNode(true);
}

function requirements(row: HTMLElement, usage: Omit<VersionUsage, "version">, uses?: string[]) {
  const selected = decisions(usage, uses);
  const reasons = document.createElement("dl");
  reasons.className = "reasons";
  for (const [key, label, decision] of selected) {
    const icon = useIcon(key);
    const verdict = usageVerdict(usage.provider, key, decision.status);
    const term = document.createElement("dt");
    const result = text("span", verdicts[verdict]);
    result.dataset.status = verdict;
    term.append(icon, label, result);
    reasons.append(term, text("dd", decision.reason));
  }
  if (selected.length) row.append(reasons);
  row.append(text("p", usage.attribution), text("p", usage.reporting.text));
  const sources = text("p", `Reviewed ${usage.reviewedAt}`);
  for (const { label, url } of usage.sources) {
    if (!usableSource(url)) continue;
    const link = document.createElement("a");
    link.href = url;
    link.textContent = label;
    sources.append(" · ", link);
  }
  row.append(sources);
}

// Validate the envelope without stripping the rights and content fields the verified reader checks.
const completeTranslation = Schema.Struct({
  translation: Schema.Struct({ id: Schema.String, numberOfBooks: Schema.Int, totalNumberOfChapters: Schema.Int, totalNumberOfVerses: Schema.Int }),
  books: Schema.Array(Schema.Struct({
    id: Schema.String.check(Schema.isPattern(/^[A-Z0-9]{3}$/)), name: Schema.String,
    numberOfChapters: Schema.Int, totalNumberOfVerses: Schema.Int,
    chapters: Schema.Array(Schema.Struct({ chapter: Schema.Struct({ number: Schema.Int }), numberOfVerses: Schema.Int })),
  })),
});

const downloadUses = ["offline", "redistribution"];

const numberedChapters = (listed: readonly BibleChapter[]) =>
  listed.filter((chapter): chapter is Extract<BibleChapter, { number: number }> => "number" in chapter);

function coversBook(listed: readonly BibleChapter[], expected: number) {
  const numbered = numberedChapters(listed);
  return expected > 0 && numbered.length >= expected && numbered[0]?.number === 1;
}

function bookDownload(versionId: string, uses: string[], bookId: string, chapters: number) {
  const panel = document.createElement("div");
  panel.className = "book-download";
  const provider = "AO Lab’s Free Use Bible API";
  const url = "https://bible.helloao.org/docs/";
  const source = document.createElement("a");
  source.href = url;
  source.textContent = provider;
  const credit = text("small", "Source: ");
  credit.append(source, ". Keep the text unchanged and show each chapter’s credit and links. Includes notes and instructions. Plain text omits verse numbers and rich formatting.");
  const json = document.createElement("button");
  const zip = document.createElement("button");
  zip.dataset.variant = "outline";
  const formats = document.createElement("small");
  const progress = document.createElement("small");
  progress.role = "status";
  const picker = book.cloneNode(true) as HTMLSelectElement;
  picker.removeAttribute("name");
  picker.setAttribute("aria-label", `What to download in ${versionId}`);
  picker.options[0].text = "Entire translation";
  picker.value = bookId;
  picker.onchange = updateButtons;
  if (!selected || !bookId) panel.append(picker);
  function updateButtons() {
    const title = picker.value ? picker.selectedOptions[0].text : "translation";
    json.textContent = `Download ${title} (JSON)`;
    zip.textContent = `Download ${title} (ZIP)`;
    formats.textContent = picker.value
      ? "JSON contains the whole book in one file. ZIP includes separate chapter files, a README and license information."
      : "Includes every book available in this edition. JSON is one file. ZIP includes one JSON file per book, a README and license information.";
    progress.textContent = "";
  }
  updateButtons();
  async function download(format: "json" | "zip") {
    const selectedBook = picker.value;
    json.disabled = zip.disabled = true;
    picker.disabled = true;
    progress.textContent = "Checking permissions and chapter coverage…";
    try {
      let complete: typeof completeTranslation.Type | undefined;
      const { provider: reader } = aoLab({ verifyPassage: true }, selectedBook ? undefined : (id, bookId, number) => {
        const source = complete?.books.find(b => b.id === bookId);
        const entry = source?.chapters.find(c => c.chapter.number === number);
        if (!complete || !source || !entry || complete.translation.id !== id) {
          return Effect.fail(new ScriptureError({ code: "invalid_response", message: "Missing chapter in translation." }));
        }
        return Effect.succeed({ translation: complete.translation, book: { id: source.id, name: source.name },
          chapter: entry.chapter, numberOfVerses: entry.numberOfVerses,
          thisChapterReference: { translationId: complete.translation.id, book: source.id, chapter: entry.chapter.number } });
      });
      const verified = createScriptureClient({ provider: reader });
      const usage = await verified.getUsage({ versionId });
      if (!allowsUses(usage, [...new Set([...uses, ...downloadUses])])) {
        progress.textContent = "Permission changed. Reload the page to review the current terms.";
        return;
      }
      const books = selectedBook ? [{ id: selectedBook }] : await verified.listBooks({ versionId });
      if (!selectedBook) {
        progress.textContent = `Downloading ${books.length} books from AO Lab…`;
        if (!books.length || new Set(books.map(b => b.id)).size !== books.length || /^\.{1,2}$/.test(versionId)) throw new Error();
        const raw = await Effect.runPromise(httpGetJson("helloao.complete", `https://bible.helloao.org/api/${encodeURIComponent(versionId)}/complete.json`, { redirect: "manual" }));
        if (!Schema.is(completeTranslation)(raw) || raw.translation.id !== versionId || raw.books.length !== books.length
          || raw.translation.numberOfBooks !== books.length || raw.books.reduce((n, b) => n + b.chapters.length, 0) !== raw.translation.totalNumberOfChapters
          || raw.books.reduce((n, b) => n + b.totalNumberOfVerses, 0) !== raw.translation.totalNumberOfVerses) throw new Error();
        complete = raw;
      }
      const files: { bookId: string; chapters: ScripturePassage[] }[] = [];
      for (const { id } of books) {
        if (!panel.isConnected || panel.closest("[inert]")) return;
        const listed = numberedChapters(await verified.listChapters({ versionId, bookId: id }));
        if (complete) {
          const source = complete.books.find(b => b.id === id);
          if (!source || !listed.length || source.numberOfChapters !== listed.length || source.chapters.length !== listed.length
            || source.chapters.some((c, i) => c.chapter.number !== listed[i].number)
            || source.chapters.reduce((n, c) => n + c.numberOfVerses, 0) !== source.totalNumberOfVerses) throw new Error();
          progress.textContent = `Checking ${id} · book ${files.length + 1} of ${books.length}…`;
          await new Promise(resolve => setTimeout(resolve, 0));
        } else {
          const reference = await verified.listChapters({ versionId: "BSB", bookId: id });
          if (!coversBook(listed, reference.length) || (bookId === id && chapters !== listed.length)) {
            progress.textContent = "Couldn’t confirm the chapter range. No file was saved.";
            return;
          }
        }
        const passages = [];
        for (const { number, passageId } of listed) {
          if (!panel.isConnected || panel.closest("[inert]")) return;
          if (!complete) progress.textContent = `Checking chapter ${number} of ${listed.length}…`;
          const passage = await verified.getPassage({ versionId, passageId, includeNotes: true });
          if (!passage.text.trim() || passage.sourceLimitations?.some(l => l.appliesToRequest) || passage.reporting) {
            progress.textContent = `Can’t distribute ${id} ${number}. No file was saved.`;
            return;
          }
          passages.push(passage);
        }
        files.push({ bookId: id, chapters: passages });
      }
      if (!panel.isConnected || panel.closest("[inert]")) return;
      const metadata = { provider, url, ...(selectedBook ? { bookId: selectedBook } : { bookIds: books.map(b => b.id) }), usage };
      let file: Blob;
      if (format === "zip") {
        progress.textContent = "Creating ZIP…";
        const { ZipWriter, BlobWriter, TextReader } = await import("@zip.js/zip.js/lib/zip-core-native.js");
        const archive = new ZipWriter(new BlobWriter("application/zip"), { useWebWorkers: false });
        const readme = [
          `${picker.selectedOptions[0].text} · ${usage.version.title} (${versionId})`,
          `Source: ${provider} · ${url}`, "",
          selectedBook ? "Each numbered JSON file contains one chapter." : "Each JSON file in books contains one book with its chapters. This edition may not include every book of the Bible.",
          "Keep each file intact and follow each chapter’s instructions.",
          "Display text unchanged, with attribution.text and attribution.urls below it. Keep notes separate.",
          "Plain text omits verse numbers, headings and rich formatting.", "",
          "See LICENSES.json for the edition’s usage decisions and sources. Each chapter retains its own notices and links.",
          usage.attribution, usage.reporting.text, ...usage.sources.map(s => `${s.label}: ${s.url}`),
        ];
        await archive.add("README.txt", new TextReader(readme.join("\n")));
        await archive.add("LICENSES.json", new TextReader(JSON.stringify(metadata, null, 2)));
        if (selectedBook) {
          for (const [index, passage] of files[0].chapters.entries()) {
            await archive.add(`chapters/${String(index + 1).padStart(3, "0")}.json`, new TextReader(JSON.stringify(passage, null, 2)));
          }
        } else {
          for (const entry of files) {
            await archive.add(`books/${entry.bookId}.json`, new TextReader(JSON.stringify({ provider, url, usage, ...entry }, null, 2)));
          }
        }
        file = await archive.close();
        if (!panel.isConnected || panel.closest("[inert]")) return;
      } else {
        const data = selectedBook ? { ...metadata, ...files[0] } : { ...metadata, books: files };
        file = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = `${versionId}-${selectedBook || "complete"}.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      progress.textContent = `Download requested: ${link.download}`;
    } catch {
      progress.textContent = `Couldn’t verify the ${selectedBook ? "book" : "entire translation"} or create the ${format.toUpperCase()} file. No file was saved. ${selectedBook ? "Try again." : "Try a single book."}`;
    } finally {
      json.disabled = zip.disabled = false;
      picker.disabled = false;
    }
  }
  for (const save of [json, zip]) {
    save.type = "button";
    save.dataset.wrap = "";
    save.onclick = () => download(save === zip ? "zip" : "json");
  }
  const options = document.createElement("details");
  options.append(text("summary", "Download as ZIP"), zip, formats, credit);
  panel.append(json, progress, options);
  return panel;
}

async function integration(panel: HTMLElement, versionId: string, bookId: string, uses: string[]) {
  const intro = text("p", "Finding a chapter in this edition…");
  const example = document.createElement("details");
  const code = text("div", "Loading example…");
  code.id = `example-${versionId}`;
  example.append(text("summary", "Use with JavaScript"), text("p", "Install @faith-tools/bible-sdk from npm. This checks your selected uses before requesting the chapter and verifies its edition and credit. Keep the credit and links with the passage."), code);
  panel.append(intro, example);
  try {
    const first = bookId || (await client.listBooks({ versionId }))[0].id;
    const chapter = (await client.listChapters({ versionId, bookId: first }))[0].passageId;
    if (!panel.isConnected) return;
    const link = document.createElement("a");
    link.href = `/playground/?${new URLSearchParams({ edition: versionId, chapter })}#passage`;
    link.textContent = "Try in Explorer →";
    intro.replaceChildren("No API key needed. ", link);
    showCode(code.id, "js", passageCode(chapter, versionId, false, decisions(undefined, uses).map(([key]) => key)));
  } catch {
    example.remove();
    intro.textContent = "Couldn’t load an example chapter. Retry the comparison.";
  }
}

function acquisition(panel: HTMLElement, usage: VersionUsage, uses: string[], bookId: string, chapters: number) {
  const { id, title } = usage.version;
  if (panel !== publisher) panel.append(text("h3", `Get ${title}`), text("small", "Source: AO Lab’s Free Use Bible API"));
  if (uses.includes("ai.prompt")) panel.append(text("p", "Check model outputs separately. Keep AI commentary distinct from Scripture."));
  const sdk = document.createElement("details");
  sdk.append(text("summary", "Use with Bible SDK"));
  if (allowsUses(usage, downloadUses) && !book.disabled) {
    panel.append(bookDownload(id, uses, bookId, chapters));
  } else sdk.open = true;
  panel.append(text("small", "Keep the text unchanged and show each chapter’s credit and links."));
  panel.append(sdk);
  void integration(sdk, id, bookId, uses);
  // Only interpolate safe command arguments from the remote catalog.
  if (/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id) && /^[A-Z0-9]{3}$/.test(bookId) && uses.includes("redistribution")) {
    const row = document.createElement("details");
    sdk.append(row);
    const code = document.createElement("div");
    code.id = `build-${id}`;
    row.append(text("summary", "Save chapters for your build"), text("p", "Run in a POSIX shell with Node.js 24+ and npm. The CLI rechecks each chapter. Only bundle the folder printed on success."), code,
      text("p", "Keep each JSON file intact. Display data.text unchanged with data.attribution.text and its links below it. Follow data.instructions. Plain text omits verse numbers, notes, headings and rich formatting."));
    row.addEventListener("toggle", () => {
      if (!row.open || !row.isConnected || code.hasChildNodes()) return;
      showCode(code.id, "sh", [
        "(", `  dir=$(mktemp -d ./${id}-${bookId}.XXXXXX) || exit 1`, "  chapter=1",
        `  while [ "$chapter" -le ${chapters} ]; do`,
        "    npx --yes @faith-tools/bible-sdk-cli \\",
        `      passage ${bookId}."$chapter" --edition ${id} \\`,
        `      --require ${decisions(usage, uses).map(([key]) => key).join(",")} \\`,
        '      --json > "$dir/$chapter.json" || exit 1',
        "    chapter=$((chapter + 1))", "  done", '  echo "$dir"', ")",
      ]);
    });
  }
}

type Comparison = {
  version: Listing;
  usage?: VersionUsage;
  coverage: string;
  chapters: number;
  matches: boolean;
};

function accessLink(version: Listing, listing?: HTMLElement, bookId?: string) {
  const link = document.createElement("a");
  const fetchBible = version.catalog === "fetch.bible";
  link.href = fetchBible ? "https://fetch.bible/access/" : "https://github.com/seven1m/open-bibles#translation-details";
  link.textContent = fetchBible ? "Access instructions at fetch.bible →" : "Files and notices at open-bibles →";
  if (version.catalog !== "bible-api.com" || !bookId || !listing) return link;
  listing.ariaLive = "polite";
  const check = document.createElement("button");
  check.textContent = `Check ${book.selectedOptions[0].text} on bible-api.com`;
  check.onclick = async () => {
    check.disabled = true;
    check.textContent = "Checking book list…";
    try {
      const books = await catalogs[version.catalog].listBooks({ versionId: version.id });
      const message = books.some(b => b.id === bookId) ? "Book listed. Completeness unverified." : "Book not listed by this service.";
      listing.textContent = `${version.catalog} · ${version.id} · ${message}`;
      if (document.activeElement === check) link.focus({ preventScroll: true });
      check.remove();
    } catch {
      check.disabled = false;
      check.textContent = "Book list unavailable. Retry";
    }
  };
  const actions = document.createElement("div");
  actions.className = "route-links";
  actions.append(check, link);
  return actions;
}

function comparisonTable(rows: Comparison[], uses: string[], bookId: string, languageName: string) {
  const table = document.createElement("table");
  table.setAttribute("aria-label", `${languageName} translations by provider`);
  const header = table.createTHead().insertRow();
  header.append(text("th", "Translation"));
  for (const [key, label, , short] of decisions(undefined, uses)) {
    const heading = text("th", short);
    heading.title = label;
    heading.prepend(useIcon(key));
    header.append(heading);
  }
  header.append(text("th", "Next step"));
  const marks = { allowed: "✓", conditional: "◐", prohibited: "×", conflicting: "!", unknown: "?" };
  const seen = new Set<keyof typeof marks>();
  for (const { version, usage, coverage, chapters, matches } of rows) {
    const body = table.createTBody();
    const row = body.insertRow();
    const title = text("th", version.title);
    title.setAttribute("scope", "rowgroup");
    title.append(text("small", [version.catalog, version.id, coverage || (bookId && `${book.selectedOptions[0].text} 1–${chapters}`)].filter(Boolean).join(" · ")));
    row.append(title);
    const checks = decisions(usage, uses);
    if (uses.length) {
      const blocked = checks.find(([, , d]) => d.status === "prohibited");
      const outcome = text("small", matches ? "Matches your project" : blocked ? `${blocked[1]} prohibited` : "Check terms and coverage");
      outcome.className = "outcome";
      title.append(outcome);
    }
    for (const [, label, decision] of checks) {
      const state = decision.status;
      seen.add(state);
      const cell = row.insertCell();
      cell.title = `${label}: ${verdicts[state]}`;
      cell.append(text("span", cell.title));
      const mark = text("b", marks[state]);
      mark.dataset.verdict = state;
      mark.setAttribute("aria-hidden", "true");
      cell.append(mark);
    }
    const action = document.createElement("button");
    action.type = "button";
    action.dataset.variant = matches ? "outline" : "ghost";
    action.ariaExpanded = "false";
    const label = !uses.length ? "View" : matches ? "Get" : "Why?";
    action.textContent = label;
    action.setAttribute("aria-label", `${label} ${version.title}`);
    row.insertCell().append(action);
    action.onclick = async event => {
      const open = action.ariaExpanded === "true";
      action.ariaExpanded = String(!open);
      action.textContent = open ? label : "Close";
      action.setAttribute("aria-label", `${action.textContent} ${version.title}`);
      body.classList.toggle("animate", event.detail > 0);
      const expandHeight = event.detail > 0 && !matchMedia("(prefers-reduced-motion: reduce)").matches;
      let detail = body.rows.item(1);
      if (!detail) {
        detail = body.insertRow();
        detail.className = "access";
        const cell = detail.insertCell();
        cell.colSpan = header.cells.length;
        const reveal = document.createElement("div");
        reveal.className = "reveal";
        if (expandHeight) reveal.style.height = "0px";
        const panel = document.createElement("div");
        reveal.append(panel);
        cell.append(reveal);
        if (version.catalog !== "AO Lab") {
          panel.append(accessLink(version, title.querySelector("small")!, usage && bookId));
        }
        if (usage) {
          if (matches && version.catalog === "AO Lab") acquisition(panel, usage, uses, bookId, chapters);
          const terms = document.createElement("details");
          terms.open = !matches;
          terms.append(text("summary", "Permissions, credit and sources"));
          requirements(terms, usage, uses.length ? uses : undefined);
          panel.append(terms);
        }
        const links = corrections(`${version.catalog} · ${version.title} (${version.id})`, "src/usage.ts");
        (panel.querySelector(":scope > details:last-child") ?? panel).append(links);
      }
      const reveal = detail.querySelector<HTMLElement>(".reveal")!;
      detail.inert = open;
      if (event.detail > 0) {
        // Pin only an idle panel. A running CSS transition reverses from its current height.
        if (expandHeight) {
          if (!reveal.style.height) reveal.style.height = `${reveal.offsetHeight}px`;
          const height = reveal.scrollHeight;
          reveal.style.height = open ? "0px" : `${height}px`;
        }
        await Promise.allSettled(reveal.getAnimations().map(animation => animation.finished));
        if (detail.inert !== open) return;
      }
      if (open) detail.remove();
      else reveal.style.removeProperty("height");
    };
  }
  const legend = table.createCaption();
  for (const state of Object.keys(marks) as (keyof typeof marks)[]) {
    if (!seen.has(state)) continue;
    const mark = text("b", marks[state]);
    mark.dataset.verdict = state;
    const item = text("span", verdicts[state]);
    item.prepend(mark);
    legend.append(item);
  }
  return table;
}

function normalize(value: string) {
  return value.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

let pending = false;
export function lookup(commit = true) {
  const query = normalize(search.value);
  pending = false;
  suggestions.replaceChildren();
  lookupStatus.replaceChildren();
  if (!query) return;
  const options: Choice[] = guides.map(([id, guide]) => ({ id: id.toUpperCase(), title: guide.title, language: "en" }));
  options.push(...versions);
  const matches = options.flatMap(item => {
    const names = [item.id, item.title, item.catalog && item.abbreviation || ""].map(normalize);
    return item.language && names.some(name => name.includes(query)) ? [{ item, exact: names.includes(query) }] : [];
  }).sort((a, b) => Number(b.exact) - Number(a.exact));
  if (commit && (matches[0]?.exact || matches.length === 1 && !fields.disabled)) return choose(matches[0].item);
  if (fields.disabled && button.disabled) {
    pending = commit;
    lookupStatus.textContent = "Loading translations…";
  } else if (!matches.length) {
    lookupStatus.append("No listing found. Check the spelling or search the provider libraries directly. A missing listing doesn’t mean a use is prohibited.", directories.lastElementChild!.cloneNode(true), corrections("Bible SDK translation finder", "permissions/index.html"));
  }
  for (const { item } of matches.slice(0, 8)) {
    const option = text("div", item.title);
    option.role = "option";
    option.id = `suggestion-${suggestions.childElementCount}`;
    option.ariaSelected = "false";
    option.append(text("small", `${item.id} · ${item.catalog ? `${item.languageName || item.language} · ${item.catalog}` : "English · Publisher guide"}`));
    option.onclick = () => choose(item);
    suggestions.append(option);
  }
  if (commit) search.focus();
}

let pointerNavigation = false;
finder.addEventListener("keydown", () => { pointerNavigation = false; }, true);
finder.addEventListener("pointerdown", () => { pointerNavigation = true; }, true);

function show(target: HTMLElement) {
  generation++;
  (target === search ? start : target).classList.toggle("arrive", pointerNavigation);
  start.hidden = target !== search;
  comparison.hidden = !start.hidden;
  form.hidden = target !== form;
  results.hidden = target !== results;
  target.focus({ preventScroll: true });
  finder.scrollIntoView?.({ block: "start" });
}

function updateScope() {
  const names = [...scope.querySelectorAll<HTMLSelectElement>("[name=language]")]
    .filter(el => el.value && !el.disabled).map(el => el.selectedOptions[0].text);
  scope.querySelector("summary")!.textContent = [...new Set(names), book.selectedOptions[0].text].join(" · ");
  if (!fields.disabled) button.textContent = selected ? "Check permissions →" : "Find translations →";
}

export function choose(item?: Choice) {
  lookupStatus.ariaBusy = "false";
  selected = item;
  search.value = item?.id ?? "";
  if (item?.language && language.options.length) language.value = item.language;
  finder.querySelector("#trail strong")!.textContent = item?.title ?? "Find a translation";
  form.querySelector("h2")!.textContent = !item ? "What does your app need?" : item.catalog ? "How will you use this translation?" : `How will you use the ${item.id}?`;
  language.parentElement!.hidden = addLanguage.hidden = !!item;
  for (const row of scope.querySelectorAll("div")) row.hidden = row.querySelector("select")!.disabled = !!item;
  scope.open = !item && innerWidth > 560;
  updateScope();
  show(form);
}

search.oninput = () => lookup(false);
document.getElementById("back")!.onclick = () => { show(search); search.select(); lookup(false); };
document.getElementById("edit")!.onclick = () => show(form);
alternatives.onclick = () => { choose(); void compare(); };
form.onchange = updateScope;
form.onsubmit = event => {
  event.preventDefault();
  if (fields.disabled) void load();
  else void compare();
};

async function compare() {
  show(results);
  const request = generation;
  const project = new FormData(form);
  const uses = new Set(project.getAll("use").map(String));
  if (uses.delete("bundle")) for (const use of downloadUses) uses.add(use);
  editions.replaceChildren();
  guidance.textContent = "";
  suggestions.replaceChildren();
  publisher.replaceChildren();
  const query = selected?.id.toLowerCase();
  help.before(alternatives);
  alternatives.textContent = "Compare other translations →";
  alternatives.hidden = !query;
  const family = selected?.catalog ? selected.family : query;
  const guide = guides.find(([id]) => id === family);
  const languages = [...new Set(project.getAll("language").map(String).filter(Boolean))];
  const candidates = versions.filter(v => languages.includes(v.language ?? "") && (!selected || selected === v || family && v.family === family));
  const requested = uses.size ? [...uses] : undefined;
  updateScope();
  results.querySelector("#context span")!.textContent = [scope.querySelector("summary")!.textContent,
    ...decisions(undefined, [...uses]).filter(([key]) => key !== "offline" || !uses.has("redistribution"))
      .map(([key, label]) => key === "redistribution" ? "Bundle with app" : label)].join(" · ");
  directories.hidden = !!query || !!candidates.length;
  status.ariaBusy = "false";
  status.textContent = "";
  const single = candidates.length === 1 ? candidates[0] : undefined;
  const links = guide ? corrections(`Publisher guide · ${guide[0].toUpperCase()}`, "src/publisher-guidance.ts")
    : single ? corrections(`${single.catalog} · ${single.title} (${single.id})`, "src/usage.ts")
    : corrections("Bible SDK translation finder", "permissions/index.html");
  feedback.replaceWith(links);
  feedback = links;
  const providers = document.createElement("details");
  providers.append(text("summary", "Provider availability and restrictions"));
  const bookName = book.value && book.selectedOptions[0].text;
  const bundle = uses.has("redistribution");
  if (bundle) alternatives.textContent = "Find translations you can bundle →";
  if (guide) {
    const [edition, { scope, routes, quotation, reviewedAt, answers }] = guide;
    const listings = providerListings(guide[1]);
    const fit = document.createElement("dl");
    fit.className = "publisher-fit reasons";
    const policy = document.createElement("details");
    policy.append(text("summary", !requested ? scope : "Why this answer?"), text("strong", scope), fit);
    const rows = decisions(undefined, requested).map(([key, label]) => ({ key, label,
      ...publisherAnswer(edition, key, book.value && book.selectedOptions[0].text) }));
    const priority = ["prohibited", "required", "conflicting", "unknown", "conditional", "allowed"];
    // Bundling implies storage. Lead with distribution when the two decisions tie.
    const first = rows.reduce((a, b) => a.status === b.status && b.key === "redistribution" ? b
      : priority.indexOf(a.status) <= priority.indexOf(b.status) ? a : b);
    const headline = !requested ? routes[0].title.replace(/^(Fast|Standard) route: /, "")
      : edition === "niv" ? "You’ll need permission from Biblica." : edition === "bsb" ? "The BSB is public domain."
      : first.status === "allowed" ? `API.Bible permits ${first.label.toLowerCase()}.`
      : edition === "esv" && first.status === "required" ? "You’ll need permission from Crossway."
      : first.status === "prohibited" ? `${answers ? "Crossway" : "API.Bible"} prohibits ${first.label.toLowerCase()}.`
      : `${!answers ? "API.Bible · " : edition === "kjv" ? "UK rights · " : ""}${first.label}: ${verdicts[first.status].toLowerCase()}`;
    publisher.append(text("h2", headline[0].toUpperCase() + headline.slice(1)));
    for (const { key, label, status: verdict, reason, sources } of rows) {
      const term = text("dt", key === "redistribution" ? "Bundle text" : label);
      term.prepend(useIcon(key));
      const result = text("span", verdicts[verdict]);
      result.dataset.status = verdict;
      term.append(result);
      const detail = text("dd", reason);
      for (const [i, citation] of sources.entries()) {
        const source = document.createElement("a");
        source.href = citation.url;
        source.textContent = citation.label;
        source.setAttribute("aria-label", `${label} ${source.textContent} for ${edition.toUpperCase()}`);
        detail.append(i ? " · " : sources.length > 1 ? document.createElement("br") : " ", source);
      }
      fit.append(term, detail);
      if (requested && key === first.key) {
        publisher.append(text("p", edition === "niv" && bundle
          ? `NIV Express doesn’t cover distributing ${bookName || "the NIV"} with your app.` : reason));
      }
    }
    const showQuotation = !book.value && (!uses.size || (uses.size === 1 && uses.has("commercial") && quotation?.digital));
    for (const route of [...(showQuotation && quotation ? [quotation] : []), ...routes]) {
      if (route.displayOnly && uses.size) continue;
      const p = document.createElement("p");
      p.append(route.description);
      const links = document.createElement("span");
      links.className = "route-links";
      for (const [name, url] of route.links) {
        const link = document.createElement("a");
        link.href = url;
        link.textContent = name;
        links.append(link);
      }
      p.append(links);
      if (!requested && route === routes[0]) {
        publisher.querySelector("h2")!.after(p);
      } else if (route === quotation) {
        const quote = document.createElement("details");
        quote.append(text("summary", route.title), p);
        publisher.append(quote);
      } else {
        policy.append(text("strong", route.title), p);
      }
    }
    if (requested && edition !== "bsb") {
      const action = document.createElement("a");
      action.className = "primary-action";
      const route = routes.find(r => !r.displayOnly)!;
      const [label, url] = edition === "kjv" ? routes[1].links[1] : route.links[0];
      action.href = url;
      action.textContent = edition === "niv" ? "Request permission →" : !answers ? "Review API.Bible licensing →"
        : edition === "kjv" ? "Check Cambridge’s terms →" : first.status === "prohibited" ? "Read Crossway’s policy →" : `${label} →`;
      publisher.querySelector("p")!.after(action);
      if (first.status !== "allowed") action.after(alternatives);
      policy.querySelector(`.route-links a[href="${url}"]`)?.remove();
      policy.querySelector("summary")!.textContent = first.status === "required" ? "Why permission is required" : "Why this answer?";
    }
    if (bookName && !candidates.length) policy.append(text("small", `Confirm ${bookName} coverage with the provider.`));
    if (answers) publisher.append(policy);
    providers.append(text("small", bundle ? "Bundling requires both offline storage and distribution rights." : "A listing doesn’t confirm your app’s license. Check the provider and edition terms."));
    for (const { name, usage, note, status, url } of listings) {
      const terms = document.createElement("details");
      const summary = text("summary", name);
      summary.append(text("small", status));
      const info = text("p", note);
      const source = document.createElement("a");
      source.href = url;
      source.textContent = "Source";
      info.append(" ", source);
      terms.append(summary, info);
      if (usage) {
        const directory = directories.querySelectorAll("a")[usage.provider === "youversion" ? 0 : 1];
        terms.append(directory.cloneNode(true));
        if (!answers && usage.provider === "api-bible") terms.append(...Array.from(policy.children).slice(1));
        requirements(terms, usage, answers ? requested : []);
      }
      providers.append(terms);
    }
    publisher.append(providers);
    guidance.textContent = `Public terms reviewed ${reviewedAt}. Check your own agreement.`;
  } else {
    publisher.append(text("h2", selected?.title ?? (requested ? "Translations for your project" : "Browse translations")));
  }
  if (!candidates.length) {
    if (!guide) status.textContent = versions.length ? "No listings available for this language. Try another language or check the provider libraries."
      : "Live catalogs are unavailable. Reload to retry or check the provider libraries below.";
    else if (requested && family === "bsb") status.textContent = "No live source confirmed. Check the provider terms before using the text.";
    return;
  }
  const bookId = book.value;
  status.ariaBusy = "true";
  status.textContent = `Checking ${candidates.length.toLocaleString("en")} ${candidates.length === 1 ? "edition" : "editions"}…`;
  try {
    const chapters = bookId ? (await client.listChapters({ versionId: "BSB", bookId })).length : 0;
    const results = new Map<BibleVersion, Comparison>();
    // Each edition has its own book catalog. Bound requests and stop stale comparisons.
    for (let i = 0; i < candidates.length && request === generation; i += 5) {
      await Promise.all(candidates.slice(i, i + 5).map(async v => {
        const versionId = v.id;
        try {
          const usage = await catalogs[v.catalog].getUsage({ versionId });
          let coverage = "";
          let count = 0;
          if (bookId && v.catalog === "fetch.bible") {
            coverage = !v.catalogBooks ? "Coverage unknown" : !v.catalogBooks.listed.includes(bookId) ? "Book not listed"
              : v.catalogBooks.partial.includes(bookId) ? "Partial book" : "Book listed. Chapter range unverified.";
          } else if (bookId && v.catalog === "bible-api.com") {
            coverage = "Book not checked.";
          } else if (bookId) {
            try {
              const books = await client.listBooks({ versionId });
              if (!books.some(b => b.id === bookId)) coverage = "Book not listed";
              else {
                const listed = await client.listChapters({ versionId, bookId });
                count = numberedChapters(listed).length;
                if (!coversBook(listed, chapters)) coverage = "Check chapter range";
              }
            } catch { coverage = "Coverage unknown. Retry comparison."; }
          }
          const matches = !!requested && !coverage && allowsUses(usage, requested);
          results.set(v, { version: v, usage, coverage, chapters: count, matches });
        } catch {
          results.set(v, { version: v, coverage: "Terms unavailable. Retry comparison.", chapters: 0, matches: false });
        }
      }));
    }
    if (request !== generation) return;
    for (const lang of languages) {
      const list = candidates.filter(v => v.language === lang);
      if (!list.length) continue;
      const rows = list.map(v => results.get(v)!).sort((a, b) => Number(b.matches) - Number(a.matches)
        || (a.version.family ?? a.version.title).localeCompare(b.version.family ?? b.version.title));
      const name = list[0].languageName || lang;
      const matches = rows.filter(r => r.matches).length;
      if (selected) {
        const best = rows.find(r => r.matches && r.version.catalog === "AO Lab") ?? rows.find(r => r.matches);
        const policy = publisher.querySelector("details") ?? document.createElement("details");
        if (!guide) {
          policy.append(text("summary", "Why this is permitted"));
          publisher.append(text("p", "Edit your project to check specific uses, or review the provider terms below."));
        }
        if (best?.usage) {
          const title = family === "bsb" ? "the BSB" : best.version.title;
          publisher.querySelector("h2")!.textContent = bundle ? `You can bundle ${bookName ? `${bookName} in ` : ""}${title}.`
            : uses.size === 1 && uses.has("offline") ? `You can save ${bookName || title} offline.` : `You can use ${title} for this project.`;
          publisher.querySelector("p")!.textContent = `${family === "bsb" ? "The Berean Standard Bible is public domain. " : ""}${best.version.catalog} permits ${bundle ? "offline storage and redistribution" : "your selected uses"}.`;
          if (best.version.catalog === "AO Lab") acquisition(publisher, best.usage, [...uses], bookId, best.chapters);
          else {
            const action = accessLink(best.version);
            action.className = "primary-action";
            publisher.append(action, text("small", best.usage.attribution));
          }
          policy.querySelector("summary")!.textContent = "Why this is permitted";
          policy.append(text("strong", `${best.version.catalog} · ${best.version.id}`));
          requirements(policy, best.usage, requested);
          providers.querySelector("summary")!.textContent = "Other providers and their restrictions";
          publisher.append(policy);
          alternatives.textContent = "Compare other translations →";
        } else if (requested) {
          publisher.querySelector("h2")!.textContent = "No confirmed source for this project.";
          const lead = publisher.querySelector("p")!;
          lead.textContent = "We couldn’t confirm every requirement. Check the provider terms and book coverage.";
          lead.after(alternatives);
        }
        for (const row of rows) {
          if (row === best) continue;
          const terms = document.createElement("details");
          const summary = text("summary", row.version.catalog);
          summary.append(text("small", row.coverage || (row.matches ? "Matches" : "Listed")));
          const listing = text("p", `${row.version.title} · ${row.version.id}`);
          terms.append(summary, listing);
          if (row.version.catalog !== "AO Lab") terms.append(accessLink(row.version, listing, bookId));
          if (row.usage) requirements(terms, row.usage, requested);
          providers.append(terms);
        }
        if (providers.childElementCount > 1) publisher.append(providers);
        status.textContent = "";
        return;
      }
      const total = requested ? matches : rows.length;
      const count = `${total.toLocaleString("en")} ${requested ? "matching " : ""}source${total === 1 ? "" : "s"}`;
      const group = document.createElement("details");
      group.open = languages.length === 1 || !matches;
      const summary = text("summary", name);
      summary.append(text("small", count));
      group.append(summary);
      if (!matches && requested) {
        const empty = document.createElement("div");
        empty.className = "no-match";
        const first = rows[0];
        const blocked = decisions(first.usage, [...uses]).filter(([, , d]) => d.status !== "allowed");
        const prohibited = blocked.filter(([, , d]) => d.status === "prohibited");
        const reason = rows.length > 1 ? `None of the ${rows.length.toLocaleString("en")} listings confirms every requirement. Some may qualify under specific conditions.`
          : first.coverage || (prohibited.length ? `${first.version.catalog} prohibits ${prohibited.map(([, label]) => label.startsWith("AI") ? label : label.toLowerCase()).join(", ")}.`
            : blocked.every(([, , d]) => d.status === "conditional") ? "This edition has conditions you’ll need to meet."
            : "The available terms don’t confirm every permission you need.");
        empty.append(text("h3", `No confirmed match in ${name}`), text("p", `${reason} Select Why? below for details.`));
        group.append(empty);
      }
      const table = comparisonTable(rows, [...uses], bookId, name);
      group.append(table);
      editions.append(group);
    }
    directories.hidden = false;
    const matched = [...results.values()].filter(r => r.matches).length;
    const listings = `${results.size.toLocaleString("en")} provider listing${results.size === 1 ? "" : "s"}`;
    status.textContent = requested ? `${matched.toLocaleString("en")} of ${listings} match${matched === 1 ? "es" : ""}.` : `${listings}.`;
    guidance.textContent = requested ? "Matches allow every compared use. Other listings appear below them." : "Edit your project to check specific uses and see eligible downloads.";
    guidance.append(" Each provider counts separately. Related translations can differ in revision, coverage and license. Downloads are available only for eligible AO Lab editions.");
    if (bookId) guidance.append(" Chapter ranges use the Berean Standard Bible as a reference. Check verse numbering and completeness.");
  } catch {
    if (request === generation) status.textContent = "Couldn’t check chapter coverage. Try comparing again.";
  } finally {
    if (request === generation) {
      status.ariaBusy = "false";
      button.disabled = false;
    }
  }
}

const initial = new URL(location.href).searchParams.get("translation");
if (initial) search.value = initial;
lookup(!!initial);
void load();
