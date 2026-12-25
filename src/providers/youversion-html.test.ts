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
