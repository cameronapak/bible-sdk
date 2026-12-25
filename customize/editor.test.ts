// @vitest-environment jsdom
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import html from "./index.html?raw";
import { cdn } from "../docs/examples";
import type { Preview } from "./editor";

let preview: Preview;
const click = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!.click();
function visit(fragment: string) {
  history.replaceState(null, "", `/customize/${fragment}`);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

beforeAll(async () => {
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
  document.querySelector("iframe")!.contentWindow!.addEventListener("preview", event => {
    preview = (event as CustomEvent<Preview>).detail;
  });
  vi.stubGlobal("ResizeObserver", class { observe() {} });
  await import("./editor");
});
beforeEach(() => visit(""));

it("chooses readable page text even for shared designs with an old ink color", () => {
  visit("#pageTheme=custom&page=%23777777&ink=%23777777");
  expect(preview.ink).toBe("#000000");
  visit("#pageTheme=custom&page=%23757575&ink=%23757575");
  expect(preview.ink).toBe("#ffffff");
});

it("shares custom underlines and resets them when choosing a preset", () => {
  click('[value="Shadcn"]');
  expect(preview.pageFont).toBe("system-ui, sans-serif");
  expect(preview.css).toContain("--bible-sdk-card-background:");
  expect(preview.css).toContain("--bible-sdk-passage-font-size:");
  expect(preview.css).not.toContain("--scripture-");
  expect(preview.low).toEqual([]);
  click('[name="matchLink"]');
  for (const [name, value] of Object.entries({ decoration: "#fafafa", thickness: "2.5", offset: "0.35" })) {
    const input = document.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
    input.value = value;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
  const hash = location.hash;
  click("#reset-all");
  visit(hash);
  expect(preview.css).toContain("--bible-sdk-link-decoration-color: #fafafa");
  expect(preview.css).toContain("--bible-sdk-link-decoration-thickness: 2.5px");
  expect(preview.css).toContain("--bible-sdk-link-underline-offset: 0.35em");
  expect(preview.low).toEqual(["Underline 1.00:1"]);
  click("#improve");
  expect(preview.css).toContain("--bible-sdk-link-decoration-color: currentColor");
  click('[value="Night"]');
  expect(location.hash).toBe("#preset=Night");
  expect(preview.css).toContain("--bible-sdk-link-decoration-thickness: 1.5px");
  expect(preview.css).toContain("--bible-sdk-link-underline-offset: 0.2em");
});

it("checks the actual page contrast without exporting the preview page", () => {
  click('[value="Night"]');
  const css = preview.css;
  const page = document.querySelector<HTMLSelectElement>('[name="pageTheme"]')!;
  page.value = "light";
  page.dispatchEvent(new Event("change", { bubbles: true }));
  expect(preview.page).toBe("#ffffff");
  expect(preview.css).toBe(css);
  expect(preview.low).toEqual(["Link 1.44:1"]);
  expect(document.querySelector("dialog .warning")?.textContent).toContain("1.44:1");
  click("#improve");
  expect(preview.low).toEqual([]);
  expect(preview.options.theme).toBe("dark");
  const corrected = preview.css;
  const hash = location.hash;
  click('[value="Journal"]');
  click("#undo");
  expect(preview.css).toBe(corrected);
  expect(location.hash).toBe(hash);
  click("#reset-all");
  visit(hash);
  expect(preview.css).toBe(corrected);
  expect(preview.page).toBe("#ffffff");
});

it("keeps catalog selections in embeds and shared designs before checking preview rights", () => {
  const picker = document.querySelector("bible-sdk-version-input")!;
  const install = document.querySelector<HTMLDialogElement>("#install")!;
  install.showModal = vi.fn();
  document.querySelector<HTMLDialogElement>("#catalog")!.close = vi.fn();
  const bibleVersion = { id: "spa_r09", title: "Reina Valera 1909" };
  picker.dispatchEvent(new CustomEvent("change", { detail: { bibleVersion } }));
  expect(location.hash).toBe("#version=spa_r09");
  expect(document.querySelector("#version-title")!.textContent).toBe(bibleVersion.title);
  expect(preview.options.bibleVersionId).toBe("BSB");
  expect(document.querySelector("#sample")!.textContent).toContain("spa_r09");
  click("#undo");
  expect(location.hash).toBe("");
  expect(document.querySelector("#version-title")!.textContent).toBe("Berean Standard Bible");
  visit("#version=spa_r09");
  click(".install");
  expect(install.textContent).toContain(`src="${cdn}"`);
  expect(install.textContent).toContain('data-bible-version-id="spa_r09"');
  visit("#version=BSB%22%20onload%3D%22bad");
  click(".install");
  expect(install.textContent).toContain('data-bible-version-id="BSB"');
});

it("requires fresh interaction and closes old install instructions when following another design", () => {
  const install = document.querySelector<HTMLDialogElement>("#install")!;
  install.showModal = () => { install.open = true; };
  install.close = () => { install.open = false; };
  document.querySelector<HTMLDialogElement>("#catalog")!.close = vi.fn();
  visit("#trigger=hover");
  click('#quick-picks button[title="American Standard Version"]');
  expect(preview.options.bibleVersionId).toBe("eng_asv");
  click(".install");
  expect(install.open).toBe(true);
  visit("#version=eng_asv&trigger=click");
  expect(preview.autoOpen).toBe(false);
  expect(install.open).toBe(false);
});

it("only previews reviewed editions whose catalog rights still match", async () => {
  const license = { publicDomain: true, commercialUse: "allowed", derivatives: "allowed", attribution: "not-required", copyleft: false };
  const translations = [
    { id: "spa_r09", name: "Santa Biblia — Reina Valera 1909", language: "spa", languageName: "español", languageEnglishName: "Spanish", license, licenseUrl: "https://ebible.org/Scriptures/details.php?id=spaRV1909" },
    { id: "fra_lsg", name: "Louis Segond 1910", language: "fra", languageEnglishName: "Spanish", license, licenseUrl: "https://ebible.org/Scriptures/details.php?id=fraLSG" },
    { id: "deu_l12", name: "Lutherbibel 1912", language: "deu", license: { ...license, publicDomain: false }, licenseUrl: "https://ebible.org/Scriptures/details.php?id=deu1912" },
  ];
  const fetch = vi.fn(async () => Response.json({ translations }));
  vi.stubGlobal("fetch", fetch);
  const picker = document.querySelector("bible-sdk-version-input")!;
  document.querySelector<HTMLDialogElement>("#catalog")!.close = vi.fn();
  visit("#version=spa_r09");
  expect(preview.options.bibleVersionId).toBe("BSB");
  const versions = [
    { id: "BSB", title: "Berean Standard Bible" },
    { id: "eng_asv", title: "American Standard Version" },
    ...translations.map(({ id, name }) => ({ id, title: name })),
  ];
  picker.dispatchEvent(new CustomEvent("scripture-versions-load", { detail: { versions } }));
  await vi.waitFor(() => expect(preview.options.bibleVersionId).toBe("spa_r09"));
  expect(preview.autoOpen).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(Array.from(document.querySelectorAll("#quick-picks button"), button => button.textContent)).toEqual(["BSB", "ASV", "Español"]);
  click("#quick-picks button:last-child");
  expect(preview.autoOpen).toBe(true);
  for (const id of ["fra_lsg", "deu_l12"]) {
    visit(`#version=${id}`);
    expect(preview.options.bibleVersionId).toBe("BSB");
  }
  const install = document.querySelector<HTMLDialogElement>("#install")!;
  install.showModal = vi.fn();
  visit("#version=retired_edition");
  click(".install");
  expect(document.getElementById("install-code")!.hidden).toBe(true);
  expect(document.getElementById("edition-warning")!.textContent).toContain("retired_edition");
  visit("#version=fra_lsg");
  click(".install");
  expect(document.getElementById("install-code")!.hidden).toBe(false);
  expect(install.textContent).toContain('data-bible-version-id="fra_lsg"');
});

it("only restores known settings and waits for interaction before loading a shared translation", () => {
  visit("#preset=constructor&font=invalid&trigger=invalid&link=invalid&notes=off&version=eng_asv");
  expect(preview.options).toMatchObject({ bibleVersionId: "eng_asv", trigger: "click", notes: false });
  expect(preview.css).not.toContain("invalid");
  expect(preview.autoOpen).toBe(false);
  visit("#trigger=hover");
  expect(preview.autoOpen).toBe(false);
  click("#reset-all");
  expect(preview.autoOpen).toBe(true);
});
