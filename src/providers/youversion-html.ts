/*! @license YouVersion HTML transform adapted from youversion/platform-sdk-react at 324af21.
 * Copyright 2026 Life.Church Operations, LLC. Apache-2.0. See THIRD_PARTY_NOTICES.md.
 * Bible SDK renders note buttons directly and uses DOMParser or optional server-side jsdom.
 */
import { ScriptureError } from '../data-types.js';
import { matchesVerseOrder } from '../data-helpers.js';

const NON_BREAKING_SPACE = '\u00A0';

const FOOTNOTE_KEY_ATTR = 'data-footnote-key';

const TRANSFORMED_ATTR = 'data-yv-transformed';

const NEEDS_SPACE_BEFORE = /^[^\s.,;:!?)}\]'"'»›]/;

const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';

const ALLOWED_TAGS = new Set([
  'div',
  'p',
  'span',
  'sup',
  'sub',
  'em',
  'strong',
  'i',
  'b',
  'small',
  'br',
  'section',
  'table',
  'thead',
  'tbody',
  'tr',
  'td',
  'th',
]);

const DROP_ENTIRELY_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'template',
  'link',
  'meta',
  'base',
  'noscript',
]);

const ALLOWED_ATTRS = new Set(['class', 'v', 'colspan', 'rowspan', 'dir', 'usfm']);

const FOOTNOTE_ANCHOR_ATTR = 'data-verse-footnote';

const FOOTNOTE_CONTENT_ATTR = 'data-verse-footnote-content';

const FOOTNOTE_DATA_ATTRS = new Set([FOOTNOTE_ANCHOR_ATTR, FOOTNOTE_CONTENT_ATTR]);

type SanitizeMode = 'passage' | 'footnote';

// Other data-* attributes stay because consumers style and query them (for
// example data-slot), and they carry no behavior. SDK-internal names are
// reserved so a passage cannot plant them. Keep the transformed marker to
// avoid wrapping verses twice when a source returns preprocessed HTML.
function isAllowedDataAttr(name: string, mode: SanitizeMode): boolean {
  if (!name.startsWith('data-')) return false;
  if (name === FOOTNOTE_KEY_ATTR) return false;
  if (name.startsWith('data-yv-') && name !== TRANSFORMED_ATTR) return false;
  if (mode === 'footnote' && (FOOTNOTE_DATA_ATTRS.has(name) || name === TRANSFORMED_ATTR)) {
    return false;
  }
  return true;
}

function sanitizeBibleHtmlTree(root: ParentNode, mode: SanitizeMode): void {
  for (const el of Array.from(root.querySelectorAll('*'))) {
    // SVG and MathML elements keep lowercase tag names and their own parsing
    // rules, so anything outside the HTML namespace is dropped with its text.
    if (el.namespaceURI !== HTML_NAMESPACE || DROP_ENTIRELY_TAGS.has(el.localName)) {
      el.remove();
      continue;
    }

    if (!ALLOWED_TAGS.has(el.localName)) {
      // Unwrapping a note would turn its references into Scripture.
      if (el.matches('.yv-n.f')) {
        const note = el.ownerDocument.createElement('span');
        note.className = 'yv-n f';
        note.append(...Array.from(el.childNodes));
        el.replaceWith(note);
      } else if (el.matches('.yv-n')) el.remove();
      else el.replaceWith(...Array.from(el.childNodes));
      continue;
    }

    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
        continue;
      }

      if (!ALLOWED_ATTRS.has(name) && !isAllowedDataAttr(name, mode)) {
        el.removeAttribute(attr.name);
      }
    }

    if (el.hasAttribute(FOOTNOTE_CONTENT_ATTR) && !el.matches('span[data-verse-footnote]')) {
      el.removeAttribute(FOOTNOTE_CONTENT_ATTR);
    }
  }
}

type RenderNote = (verse: string, text: string) => string;

function wrapVerseContent(doc: Document): void {
  const verseBlockSelector =
    '.p, p, .d, .q, .q1, .q2, .q3, .q4, .qm, .qm1, .qm2, .qm3, .qm4, .qr, .qc, .m, .mi, .pi, .pi1, .pi2, .pi3, .pi4, .pc, .pr, .pm, .pmo, .pmc, .pmr, .li, .li1, .li2, .li3, .li4';
  function wrapParagraphContent(doc: Document, paragraph: Element, verseNum: string): void {
    const children = Array.from(paragraph.childNodes);
    if (children.length === 0) return;

    const wrapper = doc.createElement('span');
    wrapper.className = 'yv-v';
    wrapper.setAttribute('v', verseNum);

    const firstChild = children[0];
    if (firstChild) {
      paragraph.insertBefore(wrapper, firstChild);
    }
    children.forEach((child) => {
      wrapper.appendChild(child);
    });
  }

  function wrapParagraphsUntilBoundary(
    doc: Document,
    verseNum: string,
    startParagraph: Element | null,
    endParagraph?: Element | null,
  ): void {
    if (!startParagraph) return;

    let currentParagraph: Element | null = startParagraph.nextElementSibling;

    while (currentParagraph && currentParagraph !== endParagraph) {
      const isHeading =
        currentParagraph.classList.contains('yv-h') ||
        currentParagraph.matches(
          '.s1, .s2, .s3, .s4, .ms, .ms1, .ms2, .ms3, .ms4, .mr, .sp, .sr, .qa, .r',
        );
      if (isHeading) {
        currentParagraph = currentParagraph.nextElementSibling;
        continue;
      }

      if (currentParagraph.querySelector('.yv-v[v]')) break;

      if (currentParagraph.matches(verseBlockSelector)) {
        wrapParagraphContent(doc, currentParagraph, verseNum);
      }

      currentParagraph = currentParagraph.nextElementSibling;
    }
  }

  function handleParagraphWrapping(
    doc: Document,
    currentParagraph: Element | null,
    nextParagraph: Element | null,
    verseNum: string,
  ): void {
    if (!currentParagraph) return;

    if (!nextParagraph) {
      wrapParagraphsUntilBoundary(doc, verseNum, currentParagraph);
      return;
    }

    if (currentParagraph !== nextParagraph) {
      wrapParagraphsUntilBoundary(doc, verseNum, currentParagraph, nextParagraph);
    }
  }

  function processVerseMarker(marker: Element, index: number, markers: Element[]): void {
    const verseNum = marker.getAttribute('v');
    if (!verseNum) return;

    const nextMarker = markers[index + 1];

    const nodesToWrap = collectNodesBetweenMarkers(marker, nextMarker);
    if (nodesToWrap.length === 0) return;

    const currentParagraph = marker.closest(verseBlockSelector);
    const nextParagraph = nextMarker?.closest(verseBlockSelector) || null;
    const doc = marker.ownerDocument;

    wrapNodesInVerse(marker, verseNum, nodesToWrap);
    handleParagraphWrapping(doc, currentParagraph, nextParagraph, verseNum);
  }

  function wrapNodesInVerse(marker: Element, verseNum: string, nodes: Node[]): void {
    const wrapper = marker.ownerDocument.createElement('span');
    wrapper.className = 'yv-v';
    wrapper.setAttribute('v', verseNum);

    const firstNode = nodes[0];
    if (firstNode) {
      marker.parentNode?.insertBefore(wrapper, firstNode);
    }

    nodes.forEach((node) => {
      wrapper.appendChild(node);
    });
    marker.remove();
  }

  function asElement(node: Node): Element | null {
    // SAFETY: nodeType 1 is an Element. TypeScript's Node union does not narrow
    // on nodeType, and instanceof Element fails across JSDOM/window realms.
    return node.nodeType === 1 ? (node as Element) : null;
  }

  function shouldStopCollecting(node: Node, endMarker: Element | undefined): boolean {
    if (node === endMarker) return true;
    const element = asElement(node);
    if (endMarker && element?.contains(endMarker)) return true;
    return false;
  }

  function shouldSkipNode(node: Node): boolean {
    return asElement(node)?.classList.contains('yv-h') === true;
  }

  function collectNodesBetweenMarkers(
    startMarker: Element,
    endMarker: Element | undefined,
  ): Node[] {
    const nodes: Node[] = [];
    let current: Node | null = startMarker.nextSibling;

    while (current && !shouldStopCollecting(current, endMarker)) {
      if (shouldSkipNode(current)) {
        current = current.nextSibling;
        continue;
      }
      nodes.push(current);
      current = current.nextSibling;
    }

    return nodes;
  }

  const verseMarkers = Array.from(doc.querySelectorAll('.yv-v[v]'));
  verseMarkers.forEach(processVerseMarker);
}

const footnoteSelector = '.yv-n.f, span[data-verse-footnote][data-verse-footnote-content]';

function renderFootnotes(doc: Document, renderNote: RenderNote): void {
  for (const note of doc.body.querySelectorAll(footnoteSelector)) {
    const embedded = note.getAttribute(FOOTNOTE_CONTENT_ATTR);
    const verse = note.getAttribute(FOOTNOTE_ANCHOR_ATTR) ?? note.closest('.yv-v[v]')?.getAttribute('v') ?? '';
    let content: Element | DocumentFragment = note;
    if (embedded !== null) {
      // Previously transformed passages already contain the separator and an HTML note.
      const template = doc.createElement('template');
      template.innerHTML = embedded;
      sanitizeBibleHtmlTree(template.content, 'footnote');
      content = template.content;
    } else if (/\S$/.test(note.previousSibling?.textContent ?? '') && NEEDS_SPACE_BEFORE.test(note.nextSibling?.textContent ?? '')) {
      note.before(' ');
    }
    content.querySelectorAll('.fr').forEach((reference) => reference.remove());
    const text = (content.textContent ?? '').replace(/\s+/g, ' ').replace(/ ([,.;:!?])/g, '$1').trim();
    note.outerHTML = text ? renderNote(verse, text) : '';
  }
}

function addNbspToVerseLabels(doc: Document): void {
  doc.querySelectorAll('.yv-vlbl, .va').forEach((label) => {
    const text = label.textContent || '';
    if (!text.endsWith(NON_BREAKING_SPACE)) {
      label.textContent = text + NON_BREAKING_SPACE;
    }
  });
}

function fixIrregularTables(doc: Document): void {
  doc.querySelectorAll('table').forEach((table) => {
    const rows = table.querySelectorAll('tr');
    if (rows.length === 0) return;

    let maxColumns = 0;
    rows.forEach((row) => {
      let count = 0;
      row.querySelectorAll('td, th').forEach((cell) => {
        count += parseInt(cell.getAttribute('colspan') || '1', 10);
      });
      maxColumns = Math.max(maxColumns, count);
    });

    if (maxColumns > 1) {
      rows.forEach((row) => {
        const cells = row.querySelectorAll('td, th');
        if (cells.length === 1) {
          const existing = parseInt(cells[0]!.getAttribute('colspan') || '1', 10);
          if (existing < maxColumns) {
            cells[0]!.setAttribute('colspan', maxColumns.toString());
          }
        }
      });
    }
  });
}

function transformDocument(doc: Document, renderNote: RenderNote, expected?: readonly number[]): string {
  sanitizeBibleHtmlTree(doc.body, 'passage');
  // A reference inside a note must neither prove coverage nor start a verse wrapper.
  for (const marker of doc.body.querySelectorAll('.yv-v[v]')) {
    if (marker.closest(footnoteSelector) || marker.closest('.yv-n')) marker.removeAttribute('v');
  }
  if (expected) {
    const markers = Array.from(doc.body.querySelectorAll('.yv-v[v]'), (el) => Number(el.getAttribute('v')));
    if (!matchesVerseOrder(markers, expected)) {
      throw new ScriptureError({ code: 'unavailable', message: 'YouVersion HTML did not cover the requested verses.' });
    }
  }
  const roots = Array.from(doc.body.children);
  if (!roots.length || !roots.every((el) => el.hasAttribute(TRANSFORMED_ATTR))) {
    wrapVerseContent(doc);
    fixIrregularTables(doc);
  }
  addNbspToVerseLabels(doc);
  renderFootnotes(doc, renderNote);
  for (const el of doc.body.children) el.setAttribute(TRANSFORMED_ATTR, '');
  return doc.body.innerHTML;
}

const JSDOM_MODULE = "jsdom";

/**
 * Transforms YouVersion passage HTML with the browser's DOMParser, or with jsdom where no
 * DOMParser exists, as YouVersion's SDK does. jsdom stays an optional install for servers.
 */
export async function transformYouVersionHtml(html: string, renderNote: RenderNote, expected?: readonly number[]): Promise<string> {
  if (globalThis.DOMParser) {
    return transformDocument(new DOMParser().parseFromString(html, "text/html"), renderNote, expected);
  }
  let jsdom: { JSDOM: new (html: string) => { window: { document: Document; close(): void } } };
  try {
    jsdom = await import(/* webpackIgnore: true */ /* @vite-ignore */ JSDOM_MODULE);
  } catch (cause) {
    throw new ScriptureError({ code: "unsupported", message: 'YouVersion HTML display on a server needs the "jsdom" package. Install it, or use getPassage data instead.', cause });
  }
  const { window } = new jsdom.JSDOM(`<!DOCTYPE html><html><body>${html}</body></html>`);
  try {
    return transformDocument(window.document, renderNote, expected);
  } finally {
    window.close();
  }
}
