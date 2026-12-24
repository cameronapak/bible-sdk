import type { ScripturePassage } from "./data-types";

export type PassageAttribution = ScripturePassage["attribution"];

/** Replace a dedicated footer with the data passage's notice and links. */
export function renderAttribution(container: HTMLElement, attribution: PassageAttribution | null): void {
  if (!attribution) {
    container.replaceChildren();
    return;
  }
  const doc = container.ownerDocument;
  const credit = doc.createElement("small");
  credit.className = "scripture-attribution";
  credit.setAttribute("data-scripture-inline-ignore", "");
  credit.style.cssText = `display:block; max-width:var(--bible-sdk-passage-max-width, var(--scripture-max-width, 32rem)); overflow-wrap:anywhere;
    font:0.8125rem/1.5 var(--yv-font-sans, system-ui, sans-serif); color:var(--bible-sdk-passage-muted, var(--scripture-muted, inherit))`;
  const notice = doc.createElement("bdi");
  notice.style.whiteSpace = "pre-wrap";
  credit.append(notice);

  const links = new Map<string, HTMLAnchorElement>();
  for (const raw of attribution.urls) {
    if (!/^https?:\/\/[^/\\\s]/i.test(raw)) continue;
    let url: URL;
    try { url = new URL(raw); } catch { continue; }
    if (url.username || url.password || links.has(url.href)) continue;
    const link = doc.createElement("a");
    link.href = url.href;
    link.dir = "ltr";
    link.textContent = url.href.slice(url.protocol.length + 2).replace(/\/$/, "");
    link.style.cssText = "color:inherit; text-decoration:underline; text-underline-offset:0.2em";
    links.set(url.href, link);
  }
  // Link an exact URL in place. Other words in a publisher's notice aren't link labels.
  for (const token of attribution.text.split(/(\s+)/)) {
    const link = links.get(token);
    if (link) {
      link.textContent = token;
      notice.append(link);
      links.delete(token);
    } else {
      notice.append(token);
    }
  }
  for (const link of links.values()) {
    credit.append(credit.lastChild === notice ? doc.createElement("br") : " · ", link);
  }
  container.replaceChildren(credit);
}
