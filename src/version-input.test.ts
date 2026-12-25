// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { Effect } from "effect";
import { createScriptureClient, ScriptureError } from "./data";
import { definePassageInput } from "./passage-input";
import { createAOLabProvider, type BibleProvider, type BibleVersion } from "./providers";
import { defineVersionInput } from "./version-input";

// jsdom does not implement form-associated internals. Real-browser checks cover forms.
const setFormValue = vi.fn();
HTMLElement.prototype.attachInternals = () => ({ labels: [], setFormValue, setValidity() {} }) as unknown as ElementInternals;
defineVersionInput();
definePassageInput();
afterEach(() => { document.body.replaceChildren(); defineVersionInput({ provider: "helloao", bibleVersionId: undefined }); });

const versions: BibleVersion[] = [
  { id: "ENGWEBP", title: "World English Bible", abbreviation: "WEB", language: "en", languageName: "English" },
  { id: "BSB", title: "Berean Standard Bible", abbreviation: "BSB", language: "en", languageName: "English" },
  { id: "spa_rv", title: "Reina Valera", abbreviation: "RV", language: "es", languageName: "Spanish" },
];
const provider = (listVersions: () => Promise<BibleVersion[]>): BibleProvider => ({
  id: "custom", defaultVersionId: "BSB", listVersions, async getPassage() { throw new Error("Unused"); },
});
function nextEvent(element: HTMLElement, name = "scripture-versions-load"): Promise<CustomEvent> {
  return new Promise((resolve) => element.addEventListener(name, (event) => resolve(event as CustomEvent), { once: true }));
}

it("follows only the linked picker, sharing book discovery and preserving the passage across resets and stale replies", async () => {
  const source = createAOLabProvider();
  let finish!: () => void;
  const late = new Promise<{ id: string; title: string }[]>(resolve => {
    finish = () => resolve([{ id: "JHN", title: "Late" }]);
  });
  const listBooks = vi.fn((id: string) => id === "ENGWEBP" ? Effect.promise(() => late)
    : Effect.succeed([{ id: "JHN", title: id === "spa_rv" ? "Juan" : "John" }]));
  const provider = { ...source, effects: { ...source.effects, listBooks, listVersions: () => Effect.succeed(versions) } };
  const picker = document.createElement("bible-sdk-version-input");
  const field = document.createElement("bible-sdk-passage-input");
  field.id = "passage";
  field.value = "JHN.3.16";
  const changed = vi.fn();
  field.addEventListener("change", changed);
  const input = field.shadowRoot!.querySelector("input")!;
  picker.bibleProvider = provider;
  picker.setAttribute("passage-input-id", field.id);
  const loaded = nextEvent(picker);
  document.body.append(picker, field);
  await loaded;
  await vi.waitFor(() => expect(field.books?.[0].title).toBe("John"));
  picker.value = "ENGWEBP";
  await vi.waitFor(() => expect(listBooks).toHaveBeenCalledWith("ENGWEBP"));
  picker.value = "spa_rv";
  await vi.waitFor(() => expect(input.value).toBe("Juan 3:16"));
  finish();
  await createScriptureClient({ provider }).listBooks({ versionId: "spa_rv" });
  expect(input.value).toBe("Juan 3:16");
  picker.formResetCallback();
  await vi.waitFor(() => expect(field.books?.[0].title).toBe("John"));
  expect(listBooks).toHaveBeenCalledTimes(3);
  expect(field.value).toBe("JHN.3.16");
  expect(changed).not.toHaveBeenCalled();
  picker.removeAttribute("passage-input-id");
  picker.value = "spa_rv";
  expect(field.books).toBeUndefined();
});

it("binds late and replaced inputs and retries failed book discovery without showing English names", async () => {
  const source = createAOLabProvider();
  const error = new ScriptureError({ code: "network", message: "Offline" });
  const listBooks = vi.fn().mockReturnValueOnce(Effect.fail(error)).mockReturnValue(Effect.succeed([{ id: "JHN", title: "Juan" }]));
  const picker = document.createElement("bible-sdk-version-input");
  picker.bibleProvider = { ...source, effects: { ...source.effects, listBooks, listVersions: () => Effect.succeed(versions) } };
  picker.setAttribute("value", "spa_rv");
  picker.setAttribute("passage-input-id", "reading");
  const host = document.createElement("div");
  document.body.append(host);
  const root = host.attachShadow({ mode: "open" });
  const loaded = nextEvent(picker);
  root.append(picker);
  await loaded;
  const field = document.createElement("bible-sdk-passage-input");
  field.id = "reading";
  field.value = "JHN.3.16";
  const failed = vi.fn();
  field.addEventListener("scripture-error", failed);
  root.append(field);
  await vi.waitFor(() => expect(failed).toHaveBeenCalledTimes(1));
  expect(field.shadowRoot!.querySelector("input")!.value).toBe("JHN 3:16");
  picker.formResetCallback();
  await vi.waitFor(() => expect(field.books?.[0].title).toBe("Juan"));
  const replacement = document.createElement("si-passage-input");
  replacement.id = field.id;
  field.replaceWith(replacement);
  await vi.waitFor(() => expect(replacement.books?.[0].title).toBe("Juan"));
  expect(field.books).toBeUndefined();
  replacement.id = "other";
  await vi.waitFor(() => expect(replacement.books).toBeUndefined());
  expect(listBooks).toHaveBeenCalledTimes(2);
  root.replaceChildren();
});

it("uses English plural rules for missing catalogs while keeping overrides", async () => {
  const picker = document.createElement("bible-sdk-version-input");
  picker.bibleProvider = provider(async () => []);
  picker.lang = "fr";
  picker.messages = { "versionInput.search": "Find" };
  picker.setAttribute("value", "");
  const loaded = nextEvent(picker);
  document.body.append(picker);
  await loaded;
  expect(picker.shadowRoot!.querySelector("input")!.placeholder).toBe("Find");
  expect(picker.shadowRoot!.querySelector('[role="status"]')!.textContent).toBe("0 translations available");
  expect(picker.shadowRoot!.querySelector(".root")?.getAttribute("lang")).toBe("en");
});

it("localizes counts and controls without changing the filter, query, submitted value or active option", async () => {
  const list = vi.fn(async () => versions);
  const picker = document.createElement("bible-sdk-version-input");
  picker.bibleProvider = provider(list);
  picker.setAttribute("language", "en");
  picker.setAttribute("aria-label", "Host label");
  picker.lang = "ar-EG";
  const loaded = nextEvent(picker);
  document.body.append(picker);
  await loaded;
  const root = picker.shadowRoot!;
  const input = root.querySelector("input")!;
  const status = root.querySelector('[role="status"]')!;
  await vi.waitFor(() => expect(status.textContent).toBe("ترجمتان متاحتان"));
  input.value = "World";
  input.dispatchEvent(new Event("input"));
  const active = input.getAttribute("aria-activedescendant");
  const activeOption = () => root.getElementById(active ?? "");
  expect(activeOption()?.getAttribute("role")).toBe("option");
  expect(activeOption()?.textContent).toContain("World English Bible");
  setFormValue.mockClear();
  picker.lang = "es";
  await vi.waitFor(() => expect(status.textContent).toBe("1 traducción"));
  expect(input.placeholder).toBe("Buscar traducciones");
  expect(input.getAttribute("aria-label")).toBe("Host label");
  expect(input.getAttribute("aria-activedescendant")).toBe(active);
  expect(activeOption()?.textContent).toContain("World English Bible");
  expect(input.value).toBe("World");
  expect(root.querySelector("select")?.value).toBe("en");
  expect(picker.value).toBe("BSB");
  expect(setFormValue).not.toHaveBeenCalled();
  expect(list).toHaveBeenCalledTimes(1);
});

it("resets to the configured page version while keeping same-ID providers isolated", async () => {
  defineVersionInput({ provider: provider(async () => versions), bibleVersionId: "ENGWEBP" });
  const picker = document.createElement("si-version-input");
  let loaded = nextEvent(picker);
  document.body.append(picker);
  await loaded;
  expect(picker.value).toBe("ENGWEBP");
  picker.value = "BSB";
  picker.formResetCallback();
  expect(picker.value).toBe("ENGWEBP");

  const isolated = document.createElement("si-version-input");
  isolated.bibleProvider = provider(async () => versions.filter((version) => version.id === "BSB"));
  loaded = nextEvent(isolated);
  document.body.append(isolated);
  await loaded;
  expect(isolated.value).toBe("BSB");
  expect(isolated.shadowRoot!.querySelector("input")!.getAttribute("aria-invalid")).toBe("false");
  isolated.setAttribute("value", "BSB");
  isolated.value = "";
  isolated.formResetCallback();
  expect(isolated.value).toBe("BSB");

  picker.setAttribute("value", "spa_rv");
  picker.value = "BSB";
  picker.formResetCallback();
  expect(picker.value).toBe("spa_rv");
});

it("applies the same language fallbacks after loading the catalog", async () => {
  const picker = document.createElement("bible-sdk-version-input");
  picker.bibleProvider = provider(async () => versions);
  const loaded = nextEvent(picker);
  document.body.append(picker);
  await loaded;
  const language = picker.shadowRoot!.querySelector("select")!;
  picker.value = "spa_rv";
  picker.setAttribute("language", "fr");
  expect(language.value).toBe("all");
  picker.focus();
  expect(picker.shadowRoot!.querySelector("[role=option]")!.textContent).toContain("English");
  picker.removeAttribute("language");
  expect(language.value).toBe("es");
  expect(picker.value).toBe("spa_rv");
});

it("keeps the suggestions built on focus and leaves composing keys to the IME", async () => {
  const picker = document.createElement("bible-sdk-version-input");
  picker.bibleProvider = provider(async () => versions);
  const loaded = nextEvent(picker);
  document.body.append(picker);
  await loaded;
  const root = picker.shadowRoot!;
  const input = root.querySelector("input")!;
  const language = root.querySelector("select")!;
  let first: Element | null = null;
  input.addEventListener("focus", () => { first = root.querySelector("[role=option]"); });
  language.focus();
  language.value = "es";
  language.dispatchEvent(new Event("change"));
  expect(root.activeElement).toBe(input);
  expect(root.querySelector("[role=option]") === first).toBe(true);
  for (const key of ["Enter", "ArrowUp", "Escape"]) {
    expect(input.dispatchEvent(new KeyboardEvent("keydown", { key, isComposing: true, cancelable: true }))).toBe(true);
  }
  expect(picker.value).toBe("BSB");
  expect(input.getAttribute("aria-expanded")).toBe("true");
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  expect(picker.value).toBe("spa_rv");
});

it.each(["bible-sdk-version-input", "si-version-input", "bible-sk-version-input"] as const)("%s filters names and languages, committing only a picked translation with provider-scoped metadata", async (tag) => {
  const picker = document.createElement(tag);
  picker.bibleProvider = provider(async () => versions);
  const loaded = nextEvent(picker);
  document.body.append(picker);
  await loaded;
  const input = picker.shadowRoot!.querySelector("input")!;
  const language = picker.shadowRoot!.querySelector("select")!;
  expect(picker.value).toBe("BSB");
  expect(language.value).toBe("en");
  input.focus();
  expect(picker.shadowRoot!.querySelectorAll("[role=option]")).toHaveLength(2);
  input.value = "web";
  input.dispatchEvent(new Event("input"));
  expect(picker.value).toBe("BSB");
  expect(picker.shadowRoot!.querySelector("[role=option]")?.textContent).toBe("World English Bible (WEB)");
  let changed = nextEvent(picker, "change");
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  expect((await changed).detail).toMatchObject({ provider: "custom", bibleVersionId: "ENGWEBP", bibleVersion: { title: "World English Bible" } });
  expect(picker.value).toBe("ENGWEBP");
  language.value = "es";
  language.dispatchEvent(new Event("change"));
  expect(picker.value).toBe("ENGWEBP");
  expect(picker.shadowRoot!.querySelectorAll("[role=option]")).toHaveLength(1);
  changed = nextEvent(picker, "change");
  picker.shadowRoot!.querySelector<HTMLElement>("[role=option]")!.click();
  expect((await changed).detail.bibleVersionId).toBe("spa_rv");
  input.value = "not a translation";
  input.dispatchEvent(new Event("input"));
  expect(picker.shadowRoot!.querySelector("[role=status]")!.textContent).toContain("No matching translations");
  input.dispatchEvent(new Event("blur"));
  expect(input.value).toBe("Reina Valera (RV)");
  expect(picker.value).toBe("spa_rv");
});

it("ignores stale catalogs and never guesses an equivalent ID after switching providers", async () => {
  let finish!: (versions: BibleVersion[]) => void;
  const picker = document.createElement("si-version-input");
  picker.value = "BSB";
  picker.bibleProvider = provider(() => new Promise((resolve) => { finish = resolve; }));
  document.body.append(picker);
  await Promise.resolve();
  const loaded = nextEvent(picker);
  picker.bibleProvider = provider(async () => [{ id: "3034", abbreviation: "BSB", title: "Berean Standard Bible" }]);
  await loaded;
  finish(versions);
  await new Promise((resolve) => setTimeout(resolve));
  expect(picker.value).toBe("");
  expect(picker.shadowRoot!.querySelector("input")!.getAttribute("aria-invalid")).toBe("true");
  picker.value = "3034";
  expect(picker.value).toBe("3034");
  expect(picker.shadowRoot!.querySelector("input")!.getAttribute("aria-invalid")).toBe("false");
});

it("withdraws the old form value immediately and keeps an unavailable ID invalid across reconnects", async () => {
  const picker = document.createElement("bible-sdk-version-input");
  picker.bibleProvider = provider(async () => versions);
  let loaded = nextEvent(picker);
  document.body.append(picker);
  await loaded;
  expect(setFormValue).toHaveBeenLastCalledWith("BSB");

  loaded = nextEvent(picker);
  picker.bibleProvider = { ...provider(async () => versions.filter(v => v.id === "spa_rv")), defaultVersionId: "spa_rv" };
  expect.soft(setFormValue).toHaveBeenLastCalledWith(null);
  await loaded;
  expect(picker.value).toBe("");
  picker.remove();
  loaded = nextEvent(picker);
  document.body.append(picker);
  await loaded;
  expect(picker.value).toBe("");
  expect(setFormValue).toHaveBeenLastCalledWith(null);
  expect(picker.shadowRoot!.querySelector("input")!.getAttribute("aria-invalid")).toBe("true");
  picker.formResetCallback();
  expect(picker.value).toBe("spa_rv");
});

it("resets to the incoming provider's default while its catalog is loading", async () => {
  const picker = document.createElement("bible-sdk-version-input");
  picker.bibleProvider = provider(async () => versions);
  let loaded = nextEvent(picker);
  document.body.append(picker);
  await loaded;

  loaded = nextEvent(picker);
  picker.bibleProvider = { ...provider(async () => versions), defaultVersionId: "ENGWEBP" };
  await Promise.resolve();
  picker.formResetCallback();
  await loaded;
  expect(picker.value).toBe("ENGWEBP");
  expect(setFormValue).toHaveBeenLastCalledWith("ENGWEBP");
});

it("retries a failed catalog and applies value updates made while loading", async () => {
  let attempts = 0;
  const picker = document.createElement("si-version-input");
  picker.bibleProvider = provider(async () => { if (++attempts === 1) throw new Error("Offline"); return versions; });
  const failed = nextEvent(picker, "scripture-error");
  document.body.append(picker);
  await failed;
  const retry = picker.shadowRoot!.querySelector("button")!;
  expect(retry.hidden).toBe(false);
  picker.toggleAttribute("disabled", true);
  picker.toggleAttribute("disabled", false);
  expect(picker.shadowRoot!.querySelector("input")!.disabled).toBe(true);
  const loaded = nextEvent(picker);
  retry.click();
  await Promise.resolve();
  picker.value = "spa_rv";
  await loaded;
  expect(picker.value).toBe("spa_rv");
  expect(retry.hidden).toBe(true);
  expect(picker.shadowRoot!.querySelector("input")!.disabled).toBe(false);
});
