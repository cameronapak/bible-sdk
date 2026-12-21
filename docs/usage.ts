import { createScriptureClient, type VersionUsage } from "../src/data";
import { aoLabProvider } from "../src/providers/ao-lab";
import { createBibleApiProvider } from "../src/providers/bible-api";
import { createFetchBibleProvider } from "../src/providers/fetch-bible";
import { apiBibleUsage, youVersionUsage } from "../src/usage";
import { defineVersionInput } from "../src/version-input";

const provider = document.querySelector<HTMLSelectElement>("#usage-provider")!;
const edition = document.getElementById("usage-edition")!;
const status = document.getElementById("usage-status")!;
const result = document.getElementById("usage-result")!;
const fetchBible = createFetchBibleProvider({ usage: { commercial: false } });
const bibleApi = createBibleApiProvider();
const labels = {
  allowed: "Allowed", conditional: "Conditional", prohibited: "Prohibited",
  unknown: "Review required", conflicting: "Conflicting guidance · Review required",
};

function render(usage: Omit<VersionUsage, "version">) {
  const list = document.createElement("dl");
  function row(question: string, answer: string | VersionUsage["commercial"]) {
    const entry = document.createElement("div");
    const term = document.createElement("dt");
    const description = document.createElement("dd");
    term.textContent = question;
    if (typeof answer === "string") description.textContent = answer;
    else {
      const label = document.createElement("strong");
      label.dataset.status = answer.status;
      label.textContent = labels[answer.status];
      description.append(label, `. ${answer.reason}`);
    }
    entry.append(term, description);
    list.append(entry);
  }
  row("Commercial display", usage.commercial);
  row("Offline storage", usage.offline);
  row("Cache lifetime", usage.cache);
  row("AI prompts", usage.ai.prompt);
  row("AI training", usage.ai.training);
  row("Attribution", usage.attribution);
  row("Usage reporting", usage.reporting.text);
  row("Reader privacy", usage.privacy);
  const sources = document.createElement("p");
  sources.append(`Guidance reviewed ${usage.reviewedAt}`);
  for (const { url, label } of usage.sources) {
    const link = document.createElement("a");
    link.href = url;
    link.textContent = label;
    sources.append(" · ", link);
  }
  result.replaceChildren(list, sources);
}

function selectProvider() {
  result.replaceChildren();
  edition.replaceChildren();
  const name = provider.value;
  if (name === "YouVersion" || name === "API.Bible") {
    status.textContent = `${name} · These terms cover the provider. Check your account and translation for additional restrictions.`;
    edition.textContent = name === "YouVersion" ? "To check a translation, call getUsage with a client configured with your public app key." : "Run getUsage on your server. Keep your private key there.";
    render(name === "YouVersion" ? youVersionUsage() : apiBibleUsage());
    return;
  }
  const selected = name === "fetch.bible" ? fetchBible : name === "bible-api.com" ? bibleApi : aoLabProvider;
  const client = createScriptureClient<string>({ provider: selected });
  const picker = document.createElement("bible-sdk-version-input");
  picker.id = "usage-version";
  picker.bibleProvider = selected;
  const label = document.createElement("label");
  label.htmlFor = picker.id;
  label.textContent = "Translation";
  status.textContent = "Loading translations…";
  const failed = () => {
    result.replaceChildren();
    status.textContent = "We couldn’t check this translation. Review the provider’s terms and the translation’s license before using it.";
  };
  async function update() {
    const versionId = picker.value;
    result.replaceChildren();
    if (!versionId) {
      status.textContent = "Choose a translation to see how you can use it.";
      return;
    }
    status.textContent = "Checking how you can use this translation…";
    try {
      const usage = await client.getUsage({ versionId });
      if (!picker.isConnected || picker.value !== versionId) return;
      status.textContent = `${usage.version.title} · ${versionId}${name === "fetch.bible" ? " · Noncommercial catalog" : ""}`;
      render(usage);
    } catch {
      if (picker.isConnected && picker.value === versionId) failed();
    }
  }
  picker.addEventListener("scripture-versions-load", update);
  picker.addEventListener("change", update);
  picker.addEventListener("scripture-error", failed);
  edition.append(label, picker);
}

export function initUsage() {
  if (edition.hasChildNodes()) return;
  defineVersionInput();
  provider.addEventListener("change", selectProvider);
  selectProvider();
}
