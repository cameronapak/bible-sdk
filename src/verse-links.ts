import { toResolverUrl, tryParsePassage, type ParsedPassage } from "grab-bcv";

export function isSingleChapter({ start, end }: ParsedPassage): boolean {
  return start.book === end.book && start.chapter === end.chapter;
}

const skip = [
  "a", "button", "[role=link]", "[role=button]", "[hidden]", "[inert]", "[aria-hidden=true]",
  ".scripture-attribution", ".scripture-citation", ".fb-attribution", ".scripture-note", "[role=note]",
  ".yv-n", "[data-verse-footnote]", ".fb-note", ".fb-x", ".f", ".x",
].join(",");

/** Decorate the digits inside the original label so its visibility and poetry layout still apply. */
export function linkVerseNumbers(root: HTMLElement, passageId: string, provider: string): void {
  const passage = tryParsePassage(passageId);
  if (!passage.ok) return;
  const { start, end } = passage.value;
  if (!isSingleChapter(passage.value)) return;

  let selector: string;
  switch (provider) {
    case "helloao":
    case "ao-lab":
    case "bible-api": selector = "sup.scripture-verse-number"; break;
    case "youversion": selector = "span.yv-v[v] > span.yv-vlbl"; break;
    case "fetch-bible": selector = "sup[data-v]"; break;
    case "api-bible": selector = "span[data-verse-id] > span.v"; break;
    default: return;
  }

  for (const label of root.querySelectorAll(selector)) {
    if (label.childNodes.length !== 1 || label.firstChild?.nodeType !== 3 || label.closest(skip)) continue;
    const text = label.textContent;
    const digits = text.trim();
    if (!/^[1-9]\d*$/.test(digits)) continue;
    if (start.verse !== undefined && (Number(digits) < start.verse || Number(digits) > end.verse!)) continue;

    const id = `${start.book}.${start.chapter}.${digits}`;
    if (provider === "youversion" && label.parentElement!.getAttribute("v") !== digits) continue;
    if (provider === "fetch-bible") {
      const chapter = label.closest(".fb-chapter")?.getAttribute("data-c");
      if (chapter != null && chapter !== String(start.chapter)) continue;
      if (label.getAttribute("data-v") !== `${start.chapter}:${digits}`) continue;
    }
    if (provider === "api-bible") {
      // data-verse-org-ids uses the source versification, which can differ from the displayed Psalm.
      if (label.parentElement!.getAttribute("data-verse-id") !== id) continue;
      if (label.hasAttribute("data-number") && label.getAttribute("data-number") !== digits) continue;
      if (label.hasAttribute("data-sid") && label.getAttribute("data-sid") !== `${start.book} ${start.chapter}:${digits}`) continue;
    }

    const verse = tryParsePassage(id);
    if (!verse.ok) continue;
    const link = root.ownerDocument.createElement("a");
    link.className = "scripture-verse-link";
    link.href = toResolverUrl("https://route.bible", verse.value);
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute("aria-label", `${start.chapter}:${digits}`);
    link.textContent = digits;
    // YouVersion appends a nonbreaking space. Keep it outside the clickable area.
    const offset = text.indexOf(digits);
    label.replaceChildren(text.slice(0, offset), link, text.slice(offset + digits.length));
  }
}
