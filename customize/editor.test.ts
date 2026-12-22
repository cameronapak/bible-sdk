// @vitest-environment jsdom
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import html from "./index.html?raw";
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
