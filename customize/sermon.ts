import { scriptureInline } from "../src/index";
import { publisherNote, type BibleProvider } from "../src/providers";
import { john316 } from "../docs/examples";
import type { Preview } from "./editor";

// Use the docs example until a reader explicitly requests another translation.
const sample: BibleProvider = {
  id: "example", defaultVersionId: "BSB",
  async getPassage() {
    const note = publisherNote("John 3:16", "Or only begotten or unique; also in verse 18");
    return {
      html: `<span class="scripture-verse" data-scripture-passage-id="JHN.3.16"><sup class="scripture-verse-number">16</sup> <span class="scripture-jesus">${john316[0]}</span>${john316[1]}${note}${john316[2]}</span>`,
      containerAttributes: { class: "scripture-bible", lang: "en" },
      version: { id: "BSB", abbreviation: "BSB", title: "Berean Standard Bible" },
      attribution: "Berean Standard Bible · Free Use Bible API",
      credit: {
        editionHtml: '<a data-credit="translation" href="https://berean.bible/">Berean Standard Bible</a>',
        providerHtml: '<a data-credit="provider" href="https://bible.helloao.org/docs/">Free Use Bible API</a>', inline: true,
      },
    };
  },
};

let finder: ReturnType<typeof scriptureInline> | undefined;
let previous = "";
function show() {
  // Only reader interaction inside the frame should move focus away from the editor.
  const focused = parent.document.activeElement as HTMLElement | null;
  if (!document.querySelector("scripture-card")?.shadowRoot?.querySelector('.card:not([data-state="closing"])')) finder?.links[0].click();
  focused?.focus({ preventScroll: true });
}

window.addEventListener("preview", event => {
  const { css, page, ink, pageFont, options, autoOpen } = (event as CustomEvent<Preview>).detail;
  document.getElementById("theme")!.textContent = css;
  document.body.style.setProperty("--page", page);
  document.body.style.setProperty("--ink", ink);
  document.body.style.fontFamily = pageFont;
  const { theme, ...reading } = options;
  const key = JSON.stringify(reading);
  if (finder && key === previous) finder.setTheme(theme);
  else {
    finder?.stop();
    finder = scriptureInline({ ...options, root: document.querySelector("article")!, watch: false,
      provider: options.bibleVersionId === "BSB" ? sample : "ao-lab" });
    if (options.trigger === "hover" && options.bibleVersionId !== "BSB") {
      // A design change can put a new link under a stationary pointer. Let the
      // finder's normal hover delay start only once the mouse moves over it.
      for (const link of finder.links) {
        link.onpointerover = event => {
          if (!event.isTrusted || event.pointerType !== "mouse") return;
          event.stopPropagation();
          link.onpointermove = move => {
            if (move.pointerType !== "mouse") return;
            link.onpointermove = null;
            link.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
          };
        };
      }
    }
    previous = key;
  }
  if (autoOpen) show();
});
