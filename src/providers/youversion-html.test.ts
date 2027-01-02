// @vitest-environment jsdom
import { expect, it } from "vitest";
import { transformYouVersionHtml } from "./youversion-html.js";

const first = '<span class="yv-v" v="1"></span>First';
const second = '<span class="yv-v" v="2"></span>Second';

it.each([
  [`<p>${first}${second}</p><p>Continuation</p>`, "2"],
  [`<p>${first}</p><p>Continuation</p><p>${second}</p>`, "1"],
  [`<p>${first}</p><p>Continuation</p>`, "1"],
  [`<div>${first}</div><p>Continuation</p>`, undefined],
])("respects YouVersion paragraph boundaries in %s", async (html, verse) => {
  const root = document.createElement("section");
  root.innerHTML = await transformYouVersionHtml(html, () => "");
  const continuation = root.children[1];
  expect(continuation.textContent).toBe("Continuation");
  expect(continuation.querySelector(".yv-v")?.getAttribute("v")).toBe(verse);
});

it("renders endnotes through the same note pipeline as footnotes", async () => {
  const root = document.createElement("section");
  root.innerHTML = await transformYouVersionHtml(
    '<p><span class="yv-v" v="1"></span>Text<span class="yv-n fe">Endnote</span></p>',
    (key, text) => `<button data-note="${key}">${text}</button>`,
  );
  expect(root.querySelector("button")?.textContent).toBe("Endnote");
  expect(root.textContent).toBe("TextEndnote");
});
