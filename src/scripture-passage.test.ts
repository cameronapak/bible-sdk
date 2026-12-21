// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { createAOLabProvider, type BibleProvider } from "./providers";
import { createScriptureClient } from "./data";
import { createBibleApiProvider } from "./providers/bible-api";
import { BIBLE_TOKENS, defineScripturePassage } from "./scripture-passage";
import { stubAOLab } from "./test/ao-lab-fetch";

// YouVersion's Bible CSS. Its path is a compatibility major, not a package version.
const BIBLE_CSS_STYLESHEET_URL = "https://cdn.youversion.com/platform/1/bible.css";

defineScripturePassage();

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  defineScripturePassage({ provider: "helloao", bibleVersionId: undefined, yvpPublicAppKey: undefined, yvpBibleVersionId: undefined });
});

// Keep animation/font timing out of these component contract checks.
Object.defineProperty(document, "fonts", { value: { ready: Promise.resolve() } });
HTMLElement.prototype.animate = () => ({ finished: Promise.resolve() }) as unknown as Animation;

function nextEvent(element: HTMLElement, name = "scripture-load"): Promise<CustomEvent> {
  return new Promise((resolve) => element.addEventListener(name, (event) => resolve(event as CustomEvent), { once: true }));
}

it.each(["heading", "quote"])("isolates publisher classes and language from the %s UI", async (layout) => {
  const passage = document.createElement("bible-sdk-passage");
  passage.lang = "ar";
  passage.setAttribute("reference", layout);
  passage.setAttribute("passage-id", "JHN.3.16");
  passage.bibleProvider = {
    id: "fixture", defaultVersionId: "test",
    async getPassage() { return {
      html: '<div class="scripture-attribution"><span class="scripture-credit">Words</span></div>',
      version: { id: "test", title: "English", abbreviation: "E", language: "en" },
      containerAttributes: layout === "quote" ? { lang: "en-GB" } : undefined,
      attribution: "English via Source",
      credit: { editionHtml: "English", providerHtml: '<a href="/terms" aria-description="Publisher terms">Source</a>', inline: true },
    }; },
  };
  document.body.append(passage);
  const root = passage.shadowRoot!;
  const credit = () => root.querySelector('[part="attribution"]')?.textContent;
  await vi.waitFor(() => expect(credit()).toBe("English · Source"));
  const description = () => root.querySelector('[part="attribution"] a')?.getAttribute("aria-description");
  expect(description()).toBe("Publisher terms");
  passage.lang = "ja";
  await vi.waitFor(() => expect(root.querySelector(".scripture-root")?.getAttribute("lang")).toBe("ja"));
  expect(credit()).toBe("English · Source");
  expect(description()).toBe("Publisher terms");
  expect(root.querySelector("section")?.textContent).toBe("Words");
  expect(root.querySelector("section")?.lang).toBe(layout === "quote" ? "en-GB" : "en");
});

it("reports a malformed YouVersion host instead of leaving the passage busy", async () => {
  const passage = document.createElement("bible-sdk-passage");
  passage.setAttribute("provider", "youversion");
  passage.setAttribute("yvp-public-app-key", "test");
  passage.setAttribute("yvp-api-host", "bad host");
  passage.setAttribute("passage-id", "JHN.3.16");
  const failed = nextEvent(passage, "scripture-error");
  document.body.append(passage);
  expect((await failed).detail).toMatchObject({ _tag: "ScriptureError", retryable: false });
  expect(passage.hasAttribute("aria-busy")).toBe(false);
});

it("renders Bible API credits without SDK commentary and preserves verse boundaries with numbers hidden", async () => {
  const text = "“Primera línea.”\nSegunda: e\u0301 & <literal>.";
  const license = "CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/); © Invented rights holder";
  vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({
    translation: { identifier: "vbl", name: "Invented Spanish fixture", language: "Spanish", language_code: "spa", license },
    verses: [
      { book_id: "PSA", book: "Salmos", chapter: 23, verse: 1, text },
      { book_id: "PSA", book: "Salmos", chapter: 23, verse: 2, text: "Otra línea distinta." },
    ],
  }));
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = createBibleApiProvider();
  passage.setAttribute("bible-version-id", "vbl");
  passage.setAttribute("passage-id", "PSA.23.1-2");
  const loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  const root = passage.shadowRoot!;
  expect(root.querySelector('[part="text"]')?.textContent).toContain(text);
  expect(root.querySelector('[part="text"] literal')).toBeNull();
  expect(root.querySelector('[part="text"]')?.textContent).not.toContain("Plain-text extract:");
  const attribution = root.querySelector('[part="attribution"]')!;
  expect(attribution.textContent).toContain(license);
  expect(attribution.textContent).toMatch(/Imported source\/rights bible-api\.com$/);
  expect(attribution.querySelector(".scripture-edition")?.hasAttribute("data-notice")).toBe(true);
  expect(attribution.textContent).not.toContain("Psalm superscriptions");
  expect(root.querySelector('[part="text"] br')).not.toBeNull();
  passage.setAttribute("verse-numbers", "hide");
  expect(root.querySelector('[part="text"] br')).not.toBeNull();
  expect(root.querySelector('[part="text"]')?.textContent).toContain(text);
  expect(root.querySelector('[part="text"]')?.textContent).toContain("Otra línea distinta.");
  expect([...attribution.querySelectorAll("a")].map(a => a.href)).toEqual([
    "https://creativecommons.org/licenses/by-sa/4.0/",
    "https://github.com/seven1m/open-bibles#translation-details",
    "https://bible-api.com/",
  ]);
});

it("exposes reporting only after a styled display loads, including cached displays, without reporting layout changes", async () => {
  const reporting = { kind: "api-bible-fums" as const, token: "invented-view-token" };
  const provider: BibleProvider = {
    id: "api-bible", defaultVersionId: "edition",
    async getPassage() { return {
      html: '<p class="q2"><span class="v">1</span>Invented poetry</p>',
      version: { id: "edition", title: "Test Bible", abbreviation: "TB" },
      attribution: "Owner", reporting, cache: { expiresAt: Date.now() + 60_000 },
      containerAttributes: { class: "scripture-bible api-bible scripture-styles" },
      stylesheets: [{ kind: "bible", href: "https://example.com/scripture.css" }],
    }; },
  };
  for (const tag of ["bible-sdk-passage", "bible-sk-passage", "si-passage"] as const) {
    const passage = document.createElement(tag);
    passage.bibleProvider = provider;
    passage.setAttribute("passage-id", "PSA.3.1");
    passage.setAttribute("theme", "dark");
    const observed: CustomEvent[] = [];
    passage.addEventListener("scripture-load", (event) => observed.push(event as CustomEvent));
    const loaded = nextEvent(passage);
    document.body.append(passage);
    await vi.waitFor(() => expect(passage.shadowRoot?.querySelector("link")).not.toBeNull());
    expect(observed).toHaveLength(0);
    passage.shadowRoot!.querySelector("link")!.dispatchEvent(new Event("load"));
    expect((await loaded).detail).toMatchObject({ provider: "api-bible", reporting, cache: { expiresAt: expect.any(Number) } });
    expect(passage.shadowRoot!.querySelector(".api-bible")?.getAttribute("data-color-mode")).toBe("dark");
    expect(passage.shadowRoot!.querySelector(".q2")?.textContent).toBe("1Invented poetry");
    passage.setAttribute("theme", "light");
    passage.setAttribute("reference", "none");
    expect(passage.shadowRoot!.querySelector(".api-bible")?.getAttribute("data-color-mode")).toBe("light");
    expect(passage.shadowRoot!.querySelector('[part="attribution"]')?.textContent).toBe("Owner");
    expect(observed).toHaveLength(1);
  }
});

it.each(["bible-sdk-passage", "si-passage", "bible-sk-passage"] as const)("%s loads AO Lab/BSB without a key and emits provider-neutral metadata", async (tag) => {
  stubAOLab(() => ({
    translation: { id: "BSB", shortName: "BSB", name: "Berean Standard Bible", language: "eng", textDirection: "ltr", licenseUrl: "https://berean.bible/" },
    book: { name: "John" },
    numberOfVerses: 36,
    chapter: { number: 3, content: [{ type: "verse", number: 16, content: ["For God so loved the world"] }] },
  }));
  const passage = document.createElement(tag);
  passage.setAttribute("passage-id", "JHN.3.16");
  // A leftover key must not implicitly opt the page into YouVersion.
  passage.setAttribute("yvp-public-app-key", "old-key");
  const loaded = nextEvent(passage);
  document.body.append(passage);
  expect((await loaded).detail).toMatchObject({ provider: "helloao", bibleVersionId: "BSB", passageId: "JHN.3.16" });
  expect(passage.shadowRoot?.querySelector('[part="text"]')?.textContent).toContain("For God so loved the world");
  const attribution = passage.shadowRoot!.querySelector('[part="attribution"]')!;
  expect(attribution.textContent).toBe("Berean Standard Bible · AO Lab");
  expect([...attribution.querySelectorAll("a")].map((a) => [a.textContent, a.href])).toEqual([
    ["Berean Standard Bible", "https://berean.bible/"],
    ["AO Lab", "https://bible.helloao.org/docs/"],
  ]);
  expect(passage.shadowRoot?.querySelector("link")).toBeNull();
});

it("reorders safe credits and relabels notes across shadow hosts without another load", async () => {
  const paths = stubAOLab(() => ({
    translation: { id: "BSB", name: "Edition", language: "eng", textDirection: "ltr", licenseUrl: "https://example.org/", website: "https://example.org/" },
    book: { name: "Juan <img>" }, numberOfVerses: 36,
    chapter: { number: 3, content: [{ type: "verse", number: 16, content: ["Text", { noteId: 1 }] }], footnotes: [{ noteId: 1, text: "Original" }] },
  }));
  const host = document.createElement("div");
  host.lang = "es-MX";
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = createAOLabProvider();
  passage.setAttribute("passage-id", "JHN.3.16");
  const loads = vi.fn();
  passage.addEventListener("scripture-load", loads);
  host.attachShadow({ mode: "open" }).append(passage);
  document.body.append(host);
  const root = passage.shadowRoot!;
  const credit = () => root.querySelector('[part="attribution"]')?.textContent;
  const description = () => root.querySelector(".scripture-provider a")?.getAttribute("aria-description");
  await vi.waitFor(() => expect(description()).toBe("Proveedor del texto bíblico"));
  expect(credit()).toBe("Edition · AO Lab");
  const note = root.querySelector("button")!;
  expect(note.getAttribute("aria-label")).toBe("Nota sobre Juan <img> 3:16");
  host.lang = "ja";
  await vi.waitFor(() => expect(description()).toBe("聖書本文の提供元"));
  expect(root.querySelector("button")).toBe(note);
  expect(note.getAttribute("aria-label")).toBe("Juan <img> 3:16の注釈");
  expect(root.querySelector('[part="citation"]')?.textContent).toBe("Juan <img> 3:16 BSB");
  expect(root.querySelector('[role="note"]')?.textContent).toBe("Original");
  passage.lang = "ar";
  passage.messages = { "attribution.via": "{provider} {provider}" };
  await vi.waitFor(() => expect(description()).toBe("مزوّد النص الكتابي"));
  expect(credit()).toBe("Edition · AO Lab");
  expect(root.querySelector(".scripture-root")?.getAttribute("dir")).toBe("rtl");
  expect(root.querySelector("section")?.dir).toBe("ltr");
  passage.messages = { "attribution.via": "{provider} <img> {translation}" };
  await vi.waitFor(() => expect(credit()).toBe("AO Lab <img> Edition"));
  expect(root.querySelector("img")).toBeNull();
  expect([...root.querySelectorAll("a")].map(a => a.href)).toEqual(["https://bible.helloao.org/docs/", "https://example.org/"]);
  expect(paths).toHaveLength(1);
  expect(loads).toHaveBeenCalledTimes(1);
});

it("removes the spinner before showing Scripture, even while the entrance animation is running", async () => {
  vi.spyOn(HTMLElement.prototype, "animate").mockImplementation(() => ({
    finished: new Promise(() => {}), cancel() {},
  }) as unknown as Animation);
  let finish!: (value: Awaited<ReturnType<BibleProvider["getPassage"]>>) => void;
  const passage = document.createElement("si-passage");
  passage.bibleProvider = { id: "delayed", defaultVersionId: "delayed", getPassage: () => new Promise((resolve) => { finish = resolve; }) };
  passage.setAttribute("passage-id", "JHN.3.16");
  const loaded = nextEvent(passage);
  document.body.append(passage);
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  expect(passage.getAttribute("aria-busy")).toBe("true");
  expect(passage.shadowRoot?.querySelector('[role="status"]')).not.toBeNull();
  finish({ html: "Loaded Scripture", version: { id: "delayed", title: "Delayed", abbreviation: "D" }, attribution: "Owner" });
  await loaded;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  expect(passage.hasAttribute("aria-busy")).toBe(false);
  expect(passage.shadowRoot?.querySelector('[part="text"]')?.textContent).toBe("Loaded Scripture");
  expect(passage.shadowRoot?.querySelector('[role="status"]')).toBeNull();
});

it("does not resurrect cleared Scripture when display attributes change", async () => {
  const passage = document.createElement("si-passage");
  passage.bibleProvider = { id: "fixture", defaultVersionId: "fixture", async getPassage() { return { html: "Previous text", version: { id: "fixture", title: "Fixture", abbreviation: "F" }, attribution: "Owner" }; } };
  passage.setAttribute("passage-id", "JHN.3.16");
  const loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  passage.removeAttribute("passage-id");
  await new Promise((resolve) => setTimeout(resolve));
  expect(passage.shadowRoot?.querySelector('[role="alert"]')?.textContent).toContain("Set passage-id");
  passage.setAttribute("reference", "quote");
  passage.setAttribute("dir", "rtl");
  expect(passage.shadowRoot?.querySelector('[role="alert"]')?.textContent).toContain("Set passage-id");
  expect(passage.shadowRoot?.textContent).not.toContain("Previous text");
});

it("switches same-ID providers without reusing another provider's cached passage or version default", async () => {
  const makeProvider = (id: string): BibleProvider => ({
    id: "custom", defaultVersionId: `${id}-default`,
    async getPassage(versionId) {
      return { html: `<p>${id} ${versionId}</p>`, version: { id: versionId, abbreviation: id, title: id }, attribution: `${id} license` };
    },
  });
  const first = makeProvider("first");
  const second = makeProvider("second");
  defineScripturePassage({ provider: first, bibleVersionId: "page-version" });
  const passage = document.createElement("si-passage");
  passage.setAttribute("passage-id", "ROM.8.28");
  let loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  expect(passage.shadowRoot?.querySelector('[part="text"]')?.textContent).toBe("first page-version");
  loaded = nextEvent(passage);
  passage.bibleProvider = second;
  expect((await loaded).detail).toMatchObject({ provider: "custom", bibleVersionId: "second-default" });
  expect(passage.shadowRoot?.querySelector('[part="text"]')?.textContent).toBe("second second-default");
});

it.each(["bible-sdk-passage", "si-passage", "bible-sk-passage"] as const)("%s prefers generic page versions over legacy defaults, while component attributes override page settings", async (tag) => {
  const provider: BibleProvider = {
    id: "youversion", defaultVersionId: "3034",
    async getPassage(id) { return { html: id, version: { id, abbreviation: id, title: id }, attribution: "License" }; },
  };
  defineScripturePassage({ provider, bibleVersionId: "111", yvpBibleVersionId: 3034 });
  const passage = document.createElement(tag);
  passage.setAttribute("passage-id", "JHN.3.16");
  let loaded = nextEvent(passage);
  document.body.append(passage);
  expect((await loaded).detail.bibleVersionId).toBe("111");
  loaded = nextEvent(passage);
  passage.setAttribute("yvp-bible-version-id", "12");
  expect((await loaded).detail.bibleVersionId).toBe("12");
  loaded = nextEvent(passage);
  passage.setAttribute("bible-version-id", "59");
  expect((await loaded).detail.bibleVersionId).toBe("59");
});

it("discards late results after a provider change and retries rejected requests", async () => {
  let finish!: (value: Awaited<ReturnType<BibleProvider["getPassage"]>>) => void;
  const old: BibleProvider = { id: "old", defaultVersionId: "old", getPassage: () => new Promise((resolve) => { finish = resolve; }) };
  let attempts = 0;
  const current: BibleProvider = {
    id: "current", defaultVersionId: "current",
    async getPassage() {
      if (++attempts === 1) throw new Error("Temporary outage");
      return { html: "Current text", version: { id: "current", abbreviation: "C", title: "Current" }, attribution: "Current license" };
    },
  };
  const passage = document.createElement("si-passage");
  passage.bibleProvider = old;
  passage.setAttribute("passage-id", "PSA.23.1");
  document.body.append(passage);
  await vi.waitFor(() => expect(finish).toBeDefined());
  const failed = nextEvent(passage, "scripture-error");
  passage.bibleProvider = current;
  await failed;
  const alert = passage.shadowRoot?.querySelector('[role="alert"]');
  expect(alert?.textContent).toContain("Check your connection");
  expect(alert?.textContent).not.toContain("Temporary outage");
  const loaded = nextEvent(passage);
  passage.bibleProvider = current;
  await loaded;
  finish({ html: "Stale text", version: { id: "old", abbreviation: "O", title: "Old" }, attribution: "Old license" });
  await new Promise((resolve) => setTimeout(resolve));
  expect(passage.shadowRoot?.querySelector('[part="text"]')?.textContent).toBe("Current text");
});

it("removes expired mounted text before refreshing and never restores a stale replacement on layout changes", async () => {
  const expiresAt = Date.now() + 180;
  let finish!: (value: Awaited<ReturnType<BibleProvider["getPassage"]>>) => void;
  let first = true;
  const display = { html: "Expiring text", version: { id: "edition", title: "Test", abbreviation: "T" }, attribution: "Old notice", cache: { expiresAt } };
  const provider: BibleProvider = { id: "expiry", defaultVersionId: "edition", async getPassage() {
    if (first) { first = false; return display; }
    return new Promise((resolve) => { finish = resolve; });
  } };
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = provider;
  passage.setAttribute("passage-id", "JHN.3.16");
  const loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  expect(passage.shadowRoot!.textContent).toContain("Expiring text");
  await vi.waitFor(() => expect(finish).toBeDefined());
  expect(passage.shadowRoot!.querySelector('[part="text"]')).toBeNull();
  expect(passage.shadowRoot!.querySelector('[part="loader"]')).not.toBeNull();
  const failed = nextEvent(passage, "scripture-error");
  // Neither the expired host response nor its retry may bring the old text back.
  provider.getPassage = async () => display;
  finish(display);
  await failed;
  passage.setAttribute("reference", "quote");
  expect(passage.shadowRoot!.querySelector('[role="alert"]')).not.toBeNull();
  expect(passage.shadowRoot!.textContent).not.toContain("Expiring text");
});

it("purges mounted zero-TTL displays without refetching and drops detached content before fresh reconnection", async () => {
  let text = "Original active text";
  let requests = 0;
  const provider: BibleProvider = { id: "uncached", defaultVersionId: "edition", cacheTimeToLive: 0, async getPassage() {
    requests += 1;
    return { html: text, version: { id: "edition", title: "Test", abbreviation: "T" }, attribution: "Owner" };
  } };
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = provider;
  passage.setAttribute("passage-id", "JHN.3.16");
  let loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  await createScriptureClient({ provider }).clearCache();
  expect(requests).toBe(1);
  passage.setAttribute("reference", "none");
  expect(passage.shadowRoot!.textContent).not.toContain("Original active text");
  expect(passage.shadowRoot!.querySelector('[role="alert"]')?.textContent).toContain("cleared");
  text = "New authorized text";
  passage.remove();
  expect(passage.shadowRoot!.querySelector(".scripture-root")!.textContent).toBe("");
  loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  expect(passage.shadowRoot!.querySelector('[part="text"]')?.textContent).toBe(text);
  passage.remove();
  expect(passage.shadowRoot!.querySelector(".scripture-root")!.textContent).toBe("");
  text = "Fresh after detach";
  loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  expect(passage.shadowRoot!.querySelector('[part="text"]')?.textContent).toBe(text);
  expect(requests).toBe(3);
});

it.each(["connection", "attribute change"])("does not revive queued passage work after a purge during %s", async (when) => {
  let requests = 0;
  const provider: BibleProvider = { id: "queued", defaultVersionId: "edition", cacheTimeToLive: 0, async getPassage() {
    requests += 1;
    return { html: "Authorized fixture", version: { id: "edition", title: "Test", abbreviation: "T" }, attribution: "Owner" };
  } };
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = provider;
  passage.setAttribute("passage-id", "JHN.3.16");
  const loaded = nextEvent(passage);
  document.body.append(passage);
  if (when === "attribute change") {
    await loaded;
    passage.setAttribute("passage-id", "JHN.3.17");
  }
  await createScriptureClient({ provider }).clearCache();
  await new Promise((resolve) => setTimeout(resolve));
  expect(requests).toBe(when === "connection" ? 0 : 1);
  expect(passage.shadowRoot!.querySelector('[part="text"]')).toBeNull();
  expect(passage.shadowRoot!.querySelector('[role="alert"]')?.textContent).toContain("cleared");
  passage.remove();
  const reloaded = nextEvent(passage);
  document.body.append(passage);
  await reloaded;
  expect(passage.shadowRoot!.querySelector('[part="text"]')?.textContent).toBe("Authorized fixture");
});

it("discards pending staged zero-TTL text on detach and reconnects with a fresh display", async () => {
  let finishFonts!: () => void;
  Object.assign(document.fonts, { ready: new Promise<void>((resolve) => { finishFonts = resolve; }) });
  let text = "Withdrawn staged text";
  const provider: BibleProvider = { id: "staged", defaultVersionId: "edition", cacheTimeToLive: 0, async getPassage() {
    return { html: text, version: { id: "edition", title: "Test", abbreviation: "T" }, attribution: "Owner" };
  } };
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = provider;
  passage.setAttribute("passage-id", "JHN.3.16");
  try {
    document.body.append(passage);
    await vi.waitFor(() => expect(passage.shadowRoot!.querySelector('.scripture-stage')?.textContent).toContain(text));
    passage.remove();
    expect(passage.shadowRoot!.querySelector('.scripture-root')!.textContent).toBe("");
    finishFonts();
    text = "Fresh after staged detach";
    const loaded = nextEvent(passage);
    document.body.append(passage);
    await loaded;
    expect(passage.shadowRoot!.querySelector('[part="text"]')?.textContent).toBe(text);
    expect(passage.shadowRoot!.textContent).not.toContain("Withdrawn staged text");
  } finally {
    finishFonts();
    Object.assign(document.fonts, { ready: Promise.resolve() });
  }
});

it("copies every token bible.css declares on :root, :host, with the same default", async (context) => {
  // A CDN outage says nothing about drift, so it skips instead of failing.
  const css = await fetch(BIBLE_CSS_STYLESHEET_URL)
    .then((response) => (response.ok ? response.text() : null))
    .catch(() => null);
  if (css === null) return context.skip(`Could not fetch ${BIBLE_CSS_STYLESHEET_URL}`);

  const rule = /:root,\s*:host\s*\{([^}]*)\}/.exec(css);
  expect(rule, "bible.css no longer has a :root, :host rule").not.toBeNull();
  const live = Object.fromEntries(
    rule![1]
      .split(";")
      .map((declaration) => declaration.trim())
      .filter(Boolean)
      .map((declaration) => {
        const colon = declaration.indexOf(":");
        return [declaration.slice(0, colon).trim().replace(/^--yv-/, ""), declaration.slice(colon + 1).trim()];
      }),
  );
  expect(BIBLE_TOKENS).toEqual(live);
});

it("renders publisher notes as labeled buttons outside the Scripture text", async () => {
  const { noteHtml } = await import("./providers");
  const passage = document.createElement("bible-sdk-passage");
  passage.bibleProvider = { id: "notes", defaultVersionId: "notes", getPassage: async () => ({
    html: `His one and only${noteHtml("Note for John 3:16", "Or unique")} Son`,
    version: { id: "notes", title: "Notes", abbreviation: "N" }, attribution: "Owner",
  }) };
  passage.setAttribute("passage-id", "JHN.3.16");
  const loaded = nextEvent(passage);
  document.body.append(passage);
  await loaded;
  // jsdom has no popover API; the popover itself is verified in a browser.
  const button = passage.shadowRoot!.querySelector<HTMLButtonElement>(".scripture-note-button")!;
  expect(button.getAttribute("aria-label")).toBe("Note for John 3:16");
  expect(button.getAttribute("aria-expanded")).toBe("false");
  expect(passage.shadowRoot!.querySelector('[role="note"]')?.textContent).toBe("Or unique");
});
