import { toResolverUrl } from "grab-bcv";
import { findReferences } from "./find";

export const REF_CLASS = "scripture-inline-ref";

// Text inside these is never rewritten: it is code, a control, already a link, or Scripture we render.
const SKIP_SELECTOR = [
  "a",
  "button",
  "script",
  "style",
  "noscript",
  "template",
  "textarea",
  "input",
  "select",
  "option",
  "code",
  "pre",
  "kbd",
  "samp",
  "svg",
  "math",
  "[contenteditable]",
  // Our own components render Bible text and passage suggestions that must stay plain.
  "si-passage",
  "si-passage-input",
  "bible-sk-passage",
  "bible-sk-passage-input",
  "bible-sdk-passage",
  "bible-sdk-passage-input",
  "si-version-input",
  "bible-sk-version-input",
  "bible-sdk-version-input",
  "bible-sdk-share",
  // Interleaf reads its light DOM as .leaf source, even without a pre element.
  "interleaf-passage",
  "[data-scripture-inline-ignore]",
].join(",");

/**
 * Wraps every Bible reference under `root` in an `<a>` to its route.bible
 * page. Returns the links it created. Safe to run more than once.
 */
export function wrapReferences(root: Node): HTMLAnchorElement[] {
  const doc = root.ownerDocument ?? (root as Document);
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.parentElement && !node.parentElement.closest(SKIP_SELECTOR) && /\d/.test(node.nodeValue ?? "")
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT,
  });

  // Collect first: replacing nodes while walking would skip siblings.
  const textNodes: Text[] = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode as Text);

  const links: HTMLAnchorElement[] = [];
  for (const node of textNodes) {
    const text = node.nodeValue ?? "";
    const refs = findReferences(text);
    if (refs.length === 0) continue;

    const fragment = doc.createDocumentFragment();
    let cursor = 0;
    for (const ref of refs) {
      fragment.append(text.slice(cursor, ref.start));
      const link = doc.createElement("a");
      link.className = REF_CLASS;
      link.href = toResolverUrl("https://route.bible", ref.passage);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.dataset.passage = ref.passage.canonical;
      link.textContent = ref.text;
      fragment.append(link);
      links.push(link);
      cursor = ref.end;
    }
    fragment.append(text.slice(cursor));
    node.replaceWith(fragment);
  }

  return links;
}

/** Turns links from wrapReferences back into the plain text they replaced. */
export function unwrapReferences(links: HTMLAnchorElement[]): void {
  const parents = new Set<Node>();
  for (const link of links) {
    const parent = link.parentNode;
    if (!parent) continue;
    link.replaceWith(link.textContent ?? "");
    parents.add(parent);
  }
  // Merge the text back into one node, as it was before wrapping.
  for (const parent of parents) parent.normalize();
}

const linkStyles = `
.${REF_CLASS} {
  /* Lay out exactly like the text it replaced, whatever the host styles links as,
     so linking a reference never reflows the line. Only paint-only styles below. */
  display: inline !important;
  font: inherit !important;
  letter-spacing: inherit !important;
  word-spacing: inherit !important;
  margin: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  color: var(--bible-sdk-link-color, var(--scripture-link-color, inherit));
  text-decoration-line: underline;
  text-decoration-style: var(--bible-sdk-link-decoration-style, var(--scripture-link-decoration-style, dotted));
  text-decoration-color: var(--bible-sdk-link-decoration-color, var(--scripture-link-decoration-color, currentColor));
  text-decoration-thickness: var(--bible-sdk-link-decoration-thickness, var(--scripture-link-decoration-thickness, 1.5px));
  text-underline-offset: var(--bible-sdk-link-underline-offset, var(--scripture-link-underline-offset, 0.2em));
  cursor: pointer;
}
.${REF_CLASS}:hover { text-decoration-style: var(--bible-sdk-link-decoration-style, var(--scripture-link-decoration-style, solid)); }`;

/** Link references to route.bible without bundling the Scripture card or its providers. */
export function linkReferences({ root, watch = true }: { root?: Node; watch?: boolean } = {}) {
  return scan(root, watch);
}

export function scan(root: Node | undefined, watch: boolean, afterScan?: () => void) {
  if (!document.getElementById("scripture-inline-styles")) {
    const style = document.createElement("style");
    style.id = "scripture-inline-styles";
    style.textContent = linkStyles;
    document.head.append(style);
  }

  const links = wrapReferences(root ?? document.body);

  const observer = new MutationObserver((records) => {
    // Resolve the current body after a router swap. Added nodes may already have moved out.
    const boundary = root ?? document.body;
    const scopes = new Set<Node>();
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (!node.isConnected || !boundary?.contains(node)) continue;
        // A tree walker never visits its own root, so scan a new text node from its parent.
        const scope = node.nodeType === Node.TEXT_NODE ? node.parentNode : node;
        if (scope) scopes.add(scope);
      }
    }
    const tracked = new Set(links);
    for (const scope of scopes) {
      for (const link of wrapReferences(scope)) tracked.add(link);
      // Turbo can restore either an already wrapped link or a page containing links.
      if (scope instanceof HTMLAnchorElement && scope.classList.contains(REF_CLASS)) tracked.add(scope);
      if (scope instanceof Element) {
        for (const link of scope.querySelectorAll<HTMLAnchorElement>(`a.${REF_CLASS}`)) tracked.add(link);
      }
    }
    // Drop the mutations the wrapping just made, so they don't trigger another pass.
    observer.takeRecords();
    // Keep the public array live without retaining links from old pages.
    links.length = 0;
    for (const link of tracked) if (link.isConnected && boundary?.contains(link)) links.push(link);
    afterScan?.();
  });
  if (watch) observer.observe(root ?? document.documentElement, { childList: true, subtree: true });
  return {
    links,
    stop() {
      observer.disconnect();
      unwrapReferences(links);
    },
  };
}
