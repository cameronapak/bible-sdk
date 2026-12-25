// @vitest-environment jsdom
import { expect, it } from "vitest";
import { tryParsePassage } from "grab-bcv";
import { transformYouVersionHtml } from "./providers/youversion-html";
import { linkVerseNumbers } from "./verse-links";

function scripture(html: string) {
  const root = document.createElement("section");
  root.innerHTML = html;
  return root;
}

const number = (label: string) => `<sup class="scripture-verse-number">${label}</sup>`;

it.each(["helloao", "ao-lab", "bible-api"])("links only individual verses in the requested %s range", provider => {
  const root = scripture([15, 16, 18, 19].map(n => `<span class="scripture-verse">${number(String(n))} Text.</span>`).join(" "));
  const text = root.textContent;
  const passage = tryParsePassage("JHN.3.16-18");
  linkVerseNumbers(root, passage, provider);
  linkVerseNumbers(root, passage, provider);
  expect(root.textContent).toBe(text);
  const links = [...root.querySelectorAll<HTMLAnchorElement>("a.scripture-verse-link")];
  expect(links.map(link => link.href)).toEqual(["https://route.bible/jhn.3.16", "https://route.bible/jhn.3.18"]);
  expect(links[0]).toMatchObject({ target: "_blank", rel: "noopener noreferrer", textContent: "16" });
  expect(links[0].getAttribute("aria-label")).toBe("3:16");
});

it("keeps the original hanging number first in the poetry line, including when CSS hides it", () => {
  const root = scripture(`<span class="scripture-poetry" style="--indent:2">${number("100")} Line</span>`);
  const label = root.querySelector("sup");
  linkVerseNumbers(root, tryParsePassage("PSA.119"), "helloao");
  expect(root.querySelector(".scripture-poetry > .scripture-verse-number:first-child")).toBe(label);
  expect(root.querySelector("a")?.parentElement).toBe(label);
  expect(root.firstElementChild?.getAttribute("style")).toBe("--indent:2");
  expect(root.querySelector("a")?.href).toBe("https://route.bible/psa.119.100");
});

it("leaves YouVersion's nonbreaking space, note, alternate and omitted numbers outside links", async () => {
  const root = scripture(await transformYouVersionHtml('<div class="p"><span class="yv-v" v="23"></span><span class="yv-vlbl">23</span><span class="va">22</span>Text<span class="yv-n f">Note</span><span class="yv-v" v="24"></span><span class="yv-vlbl">[24]</span></div>', () => '<button>Note</button>'));
  const before = root.innerHTML;
  linkVerseNumbers(root, tryParsePassage("ROM.16"), "youversion");
  const link = root.querySelector(".yv-vlbl > a")!;
  expect(link.getAttribute("href")).toBe("https://route.bible/rom.16.23");
  expect(link.textContent).toBe("23");
  expect(link.nextSibling?.textContent).toBe("\u00a0");
  link.replaceWith("23");
  expect(root.innerHTML).toBe(before);
});

it("uses fetch.bible's matching chapter and verse, never its chapter heading or notes", () => {
  const root = scripture('<div class="fb-chapter" data-c="3"><h3 data-c="3">3</h3><p class="fb-d"><sup data-v="3:1">1</sup>Title</p><span class="fb-note"><sup data-v="3:2">2</sup></span><sup data-v="4:3">3</sup><sup data-v="3:4">5</sup></div><div class="fb-chapter" data-c="2"><sup data-v="3:6">6</sup></div>');
  linkVerseNumbers(root, tryParsePassage("PSA.3"), "fetch-bible");
  expect([...root.querySelectorAll("a")].map(a => a.href)).toEqual(["https://route.bible/psa.3.1"]);
  expect(root.querySelector("sup[data-v] > a")).not.toBeNull();
});

it("uses API.Bible's displayed Psalm numbering and ignores continuation spans", () => {
  const root = scripture('<span class="verse-span" data-verse-id="PSA.3.1" data-verse-org-ids="PSA.3.2"><span data-number="1" data-sid="PSA 3:1" class="v">1</span></span><span class="verse-span" data-verse-id="PSA.3.1">Text</span>');
  linkVerseNumbers(root, tryParsePassage("PSA.3.1"), "api-bible");
  expect(root.querySelector(".v > a")?.getAttribute("href")).toBe("https://route.bible/psa.3.1");
  expect(root.lastElementChild?.innerHTML).toBe("Text");
});

it.each([
  ["api-bible", '<span data-verse-id="JHN.3.16"><span class="v" data-number="16-17">16</span><span class="v" data-sid="JHN 4:16">16</span><span class="v">17</span></span>'],
  ["api-bible", '<span data-verse-id="1JN.3.16"><span class="v">16</span></span>'],
  ["youversion", '<span class="yv-v" v="17"><span class="yv-vlbl">16</span></span><span class="yv-vlbl">17</span>'],
  ["fetch-bible", '<sup data-v="3:16-17">16</sup><sup>17</sup>'],
  ["custom", number("16")],
  ["helloao", ["0", "016", "16a", "16–17", "١٦", "37", "<em>16</em>", '<a href="/original">16</a>'].map(number).join("")],
])("leaves ambiguous or unsupported %s labels untouched", (provider, html) => {
  const root = scripture(html);
  linkVerseNumbers(root, tryParsePassage("JHN.3"), provider);
  expect(root.innerHTML).toBe(html);
});

it("never nests links or changes hidden numbers, notes or credits", () => {
  const root = scripture(["a href='/original'", "button", "span hidden", "span aria-hidden='true'", "span class='scripture-attribution'", "span class='scripture-note'"].map(tag => `<${tag}>${number("16")}</${tag.split(" ")[0]}>`).join(""));
  const before = root.innerHTML;
  linkVerseNumbers(root, tryParsePassage("JHN.3.16"), "helloao");
  expect(root.innerHTML).toBe(before);
});

it.each(["invalid", "TOB.1", "JHN.3.18-16", "JHN.3.16-4.2", "JHN.3.17"])("doesn't guess a verse for %s", id => {
  const root = scripture(number("16"));
  linkVerseNumbers(root, tryParsePassage(id), "helloao");
  expect(root.innerHTML).toBe(number("16"));
});
