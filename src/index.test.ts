// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { linkReferences, scriptureInline } from "./index";

// MutationObserver callbacks run as a microtask after the change.
const settle = () => new Promise((resolve) => setTimeout(resolve));

it("links new prose without intercepting clicks and restores it on stop", async () => {
  document.body.innerHTML = "<main>John 3:16</main>";
  const root = document.querySelector("main")!;
  const finder = linkReferences({ root });
  root.append(" and Psalm 23");
  await settle();
  expect(finder.links).toHaveLength(2);
  expect(finder.links[0].href).toBe("https://route.bible/jhn.3.16");
  expect(finder.links[0].dispatchEvent(new Event("click", { bubbles: true, cancelable: true }))).toBe(true);
  finder.stop();
  expect(root.innerHTML).toBe("John 3:16 and Psalm 23");
});

it("tracks a directly restored reference once and unwraps it on stop", async () => {
  document.body.innerHTML = "<main>John 3:16</main>";
  const root = document.querySelector("main")!;
  const finder = linkReferences({ root });
  const { links } = finder;
  const clone = links[0].cloneNode(true);
  root.append(clone);
  await settle();
  expect(links).toEqual([root.firstElementChild, clone]);
  root.append(" and Psalm 23", " and Romans 8:28");
  await settle();
  expect(links).toEqual([...root.querySelectorAll("a")]);
  finder.stop();
  expect(root.innerHTML).toBe("John 3:16John 3:16 and Psalm 23 and Romans 8:28");
});

it("leaves a clone moved outside the watched article before observer delivery alone", async () => {
  document.body.innerHTML = "<article>John 3:16</article><aside></aside>";
  const root = document.querySelector("article")!;
  const outside = document.querySelector("aside")!;
  const finder = linkReferences({ root });
  const clone = finder.links[0].cloneNode(true);
  root.append(clone);
  outside.append(clone);
  await settle();
  finder.stop();
  expect(root.innerHTML).toBe("John 3:16");
  expect(outside.firstChild).toBe(clone);
  expect(finder.links).toHaveLength(1);
});

it("ignores a delayed hover after the reference leaves the document", async () => {
  document.body.innerHTML = "<main><p>John 3:16</p></main>";
  const root = document.querySelector("main")!;
  let requests = 0;
  const finder = scriptureInline({ root, trigger: "hover", provider: {
    id: "fixture", defaultVersionId: "ED",
    async getPassage() { requests++; throw new Error("Detached reference"); },
  } });
  try {
    finder.links[0].dispatchEvent(Object.assign(new Event("pointerover", { bubbles: true }), { pointerType: "mouse" }));
    root.replaceChildren();
    await new Promise(resolve => setTimeout(resolve, 400));
    expect(document.querySelector("scripture-card")).toBeNull();
    expect(requests).toBe(0);
  } finally {
    finder.stop();
  }
});

it("dismisses the previous preview when its replacement disappears during hover", async () => {
  Object.defineProperty(document, "fonts", { value: { ready: Promise.resolve() }, configurable: true });
  document.body.innerHTML = "<main><p>John 3:16</p><p>Romans 8:28</p></main>";
  const getPassage = vi.fn(async () => ({ html: "Words", attribution: "Owner", version: { id: "ED", title: "Edition", abbreviation: "ED" } }));
  const finder = scriptureInline({ root: document.querySelector("main")!, trigger: "hover", provider: { id: "fixture", defaultVersionId: "ED", getPassage } });
  const pointer = (type: string) => Object.assign(new Event(type, { bubbles: true }), { pointerType: "mouse" });
  const dialog = () => document.querySelector("scripture-card")?.shadowRoot!.querySelector('[role="dialog"]');
  try {
    const [first, second] = finder.links;
    first.dispatchEvent(pointer("pointerover"));
    await vi.waitFor(() => expect(dialog()?.ariaLabel).toBe("John 3:16"));
    first.dispatchEvent(pointer("pointerout"));
    second.dispatchEvent(pointer("pointerover"));
    second.parentElement!.remove();
    await vi.waitFor(() => expect(dialog()).toBeNull());
    expect(getPassage).toHaveBeenCalledTimes(1);
  } finally {
    finder.stop();
  }
});

it("changes the open card and its passage in place and remembers the palette for the next card", async () => {
  Object.defineProperty(document, "fonts", { value: { ready: Promise.resolve() }, configurable: true });
  document.body.innerHTML = "<p>John 3:16 and Psalm 23:1</p>";
  let requests = 0;
  const finder = scriptureInline({
    theme: "dark",
    provider: {
      id: "fixture", defaultVersionId: "ED",
      async getPassage() {
        requests++;
        return { html: "Words", attribution: "Publisher", version: { id: "ED", title: "Edition", abbreviation: "ED" } };
      },
    },
  });
  try {
    finder.links[0].click();
    const shadow = document.querySelector("scripture-card")!.shadowRoot!;
    const passage = shadow.querySelector("si-passage")!;
    const content = passage.shadowRoot!;
    expect(shadow.querySelector('[role="dialog"]')?.getAttribute("data-theme")).toBe("dark");
    expect(content.querySelector("[data-theme]")?.getAttribute("data-theme")).toBe("dark");
    await new Promise(resolve => passage.addEventListener("scripture-load", resolve, { once: true }));
    const share = content.querySelector("bible-sdk-share")!;
    expect(share.getAttribute("theme")).toBe("dark");
    finder.links[0].getBoundingClientRect = () => new DOMRect(20, 48, 72, 20);
    finder.setTheme("light");
    await settle();
    expect(shadow.querySelector<HTMLElement>('[role="dialog"]')!.style.top).toBe("76px");
    expect(shadow.querySelector('[role="dialog"]')?.getAttribute("data-theme")).toBe("light");
    expect(share.isConnected).toBe(true);
    expect(share.getAttribute("theme")).toBe("light");
    expect(requests).toBe(1);
    finder.links[1].click();
    expect(shadow.querySelector("si-passage")?.getAttribute("theme")).toBe("light");
    finder.setTheme("auto");
    const system = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    expect(shadow.querySelector("si-passage")?.getAttribute("theme")).toBe(system);
  } finally {
    finder.stop();
  }
});

it("offers a translation-neutral link and sharing in cards unless disabled", async () => {
  Object.defineProperty(document, "fonts", { value: { ready: Promise.resolve() }, configurable: true });
  document.body.innerHTML = "<p>Rom 8:28-30</p>";
  const provider = {
    id: "fixture", defaultVersionId: "private-version-id",
    async getPassage() {
      return { html: "Words", attribution: "Publisher", version: { id: "private-version-id", title: "Edition", abbreviation: "ED" } };
    },
  };
  for (const disabled of [false, true]) {
    const inline = scriptureInline(disabled ? { provider, share: false, referenceLink: "none" } : { provider });
    try {
      inline.links[0].click();
      const passage = document.querySelector("scripture-card")!.shadowRoot!.querySelector("si-passage")!;
      await new Promise(resolve => passage.addEventListener("scripture-load", resolve, { once: true }));
      const root = passage.shadowRoot!;
      expect(root.querySelector<HTMLAnchorElement>('[part="citation"] a')?.href).toBe(disabled ? undefined : "https://route.bible/rom.8.28-30");
      expect(root.querySelector("bible-sdk-share")?.getAttribute("passage-id")).toBe(disabled ? undefined : "ROM.8.28-30");
      expect(root.querySelector('[part="attribution"]')?.textContent).toBe("Publisher");
    } finally {
      inline.stop();
    }
  }
});

it("links surrounding prose without rewriting Interleaf source before or after insertion", async () => {
  document.body.innerHTML = `<p>Romans 8:1</p><interleaf-passage>See John 3:16</interleaf-passage>`;
  const inline = scriptureInline({ mode: "link" });
  try {
    const note = document.querySelector("interleaf-passage")!;
    expect(note.innerHTML).toBe("See John 3:16");
    document.body.insertAdjacentHTML("beforeend", `<interleaf-passage><span>Psalm 23</span></interleaf-passage><p>Genesis 1:1</p>`);
    note.append(" and John 3:17");
    await settle();
    expect(note.innerHTML).toBe("See John 3:16 and John 3:17");
    expect(document.querySelector("interleaf-passage span")!.innerHTML).toBe("Psalm 23");
    expect(inline.links.map((a) => a.textContent)).toEqual(["Romans 8:1", "Genesis 1:1"]);
  } finally {
    inline.stop();
  }
});

it("keeps linking references and opening cards after a router swaps the body, as Turbo does", async () => {
  document.body.innerHTML = `<p>Home: John 3:16</p>`;
  const inline = scriptureInline();
  expect(inline.links).toHaveLength(1);

  // Turbo Drive caches a clone of the page, replaces <body> with the next page's body, and merges its <head>.
  const cached = document.body.cloneNode(true) as HTMLElement;
  const next = document.createElement("body");
  next.innerHTML = `<article><p>Post: Rom 8:28-30</p></article>`;
  document.documentElement.replaceChild(next, document.body);
  document.title = "Romans 8";
  await settle();

  const link = next.querySelector("a.scripture-inline-ref") as HTMLAnchorElement;
  expect(link?.textContent).toBe("Rom 8:28-30");
  expect(document.head.querySelector("a")).toBeNull();
  // The old page's link is forgotten, so only the new page's link remains.
  expect(inline.links).toEqual([link]);

  // Content a script adds later, as plain text, is linked too.
  next.querySelector("p")!.append(" and Gen 1:1");
  await settle();
  expect(inline.links.map((a) => a.textContent)).toEqual(["Rom 8:28-30", "Gen 1:1"]);

  // The click opens a card instead of following the link to route.bible.
  const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
  link.dispatchEvent(click);
  expect(click.defaultPrevented).toBe(true);

  // Going back restores the cached clone, whose link is already wrapped. stop() still unwraps it.
  document.documentElement.replaceChild(cached, next);
  await settle();
  expect(inline.links).toEqual([cached.querySelector("a.scripture-inline-ref")]);

  inline.stop();
  expect(cached.innerHTML).toBe("<p>Home: John 3:16</p>");
  cached.append("Ps 23");
  await settle();
  expect(cached.querySelector("a")).toBeNull();
});
