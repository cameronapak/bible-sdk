/*! @license YouVersion HTML transform adapted from youversion/platform-sdk-react at 324af21 and ecc9a6d.
 * Copyright 2026 Life.Church Operations, LLC. Apache-2.0. See THIRD_PARTY_NOTICES.md.
 * Bible SDK shares the passage rules across native browser and parse5 trees.
 */
import { ScriptureError } from "../data-types.js";
import { matchesVerseOrder } from "../data-helpers.js";
import { browserTree, serverTree, type PassageTree } from "./youversion-tree.js";

const allowed = new Set("div p span sup sub em strong i b small br section table thead tbody tr td th".split(" "));
const drop = new Set("#foreign script style iframe object embed svg math form input button textarea select template link meta base noscript".split(" "));
const attributes = new Set(["class", "v", "colspan", "rowspan", "dir", "usfm"]);
const blocks = new Set("p d q q1 q2 q3 q4 qm qm1 qm2 qm3 qm4 qr qc m mi pi pi1 pi2 pi3 pi4 pc pr pm pmo pmc pmr li li1 li2 li3 li4".split(" "));
const headings = new Set("yv-h s1 s2 s3 s4 ms ms1 ms2 ms3 ms4 mr sp sr qa r".split(" "));
const transformed = "data-yv-transformed";
const anchor = "data-verse-footnote";
const embedded = "data-verse-footnote-content";
const needsSpace = /^[^\s.,;:!?)}\]'"»›]/;
type RenderNote = (verse: string, text: string) => string;

function transform<N extends object>(tree: PassageTree<N>, renderNote: RenderNote, expected?: readonly number[], inRange?: (marker: string) => boolean, lightDom = false, validateOnly = false) {
  const { root, children, parent, tag, set, replace, append, content, removeAttribute } = tree;
  const attr = (node: N, name: string) => tree.attributes(node).find(a => a.name === name)?.value;
  const classes = (node: N) => attr(node, "class")?.split(/[\t\n\f\r ]+/) ?? [];
  const verse = (node: N) => classes(node).includes("yv-v") && attr(node, "v") !== undefined;
  const block = (node: N) => tag(node) === "p" || classes(node).some(c => blocks.has(c));
  const noteClass = (node: N) => classes(node).includes("yv-n") && (classes(node).includes("f") || classes(node).includes("fe"));
  const footnote = (node: N) => noteClass(node) ||
    (tag(node) === "span" && attr(node, anchor) !== undefined && attr(node, embedded) !== undefined);

  // Snapshot in document order before mutating. Don't recurse on untrusted nesting depth.
  function elements(start: N) {
    const found: N[] = [];
    const stack = children(start).reverse();
    while (stack.length) {
      const node = stack.pop()!;
      if (!tag(node)) continue;
      found.push(node);
      const nodes = children(node);
      for (let i = nodes.length - 1; i >= 0; i--) stack.push(nodes[i]);
    }
    return found;
  }
  function closest(node: N, matches: (el: N) => boolean) {
    // HTML parsers can merge publisher-supplied body attributes onto the document root.
    for (let el: N | null = node; el && el !== root && tag(el); el = parent(el)) if (matches(el)) return el;
    return null;
  }
  function hasReadableContent() {
    // Rendered publisher notes count: some editions supply a note instead of a verse.
    const stack = children(root);
    while (stack.length) {
      const node = stack.pop()!;
      if (tree.isText(node) && content(node).trim()) return true;
      if (!tag(node) || classes(node).some(c => headings.has(c) || c === "yv-vlbl" || c === "va" || c === "yv-n")) continue;
      for (const child of children(node)) stack.push(child);
    }
    return false;
  }
  function sanitize(start: N) {
    for (const el of elements(start)) {
      const name = tag(el)!;
      if (drop.has(name)) {
        replace(el, []);
      } else if (!allowed.has(name)) {
        // Keep notes and headings distinct from Scripture even when removing their tags.
        if (footnote(el) || /^h[1-6]$/.test(name)) {
          const span = tree.span();
          set(span, "class", footnote(el) ? (classes(el).includes("fe") && noteClass(el) ? "yv-n fe" : "yv-n f") : "yv-h");
          append(span, children(el));
          replace(el, [span]);
        } else replace(el, classes(el).includes("yv-n") ? [] : children(el));
      } else {
        for (const { name: key } of tree.attributes(el)) {
          if (attributes.has(key)) continue;
          const data = key.startsWith("data-") && key !== "data-footnote-key" && (!key.startsWith("data-yv-") || key === transformed);
          // A host app may interpret arbitrary data-* as commands outside the shadow root.
          if (!data || (lightDom && ![anchor, embedded, transformed, "data-slot"].includes(key)) ||
            (start !== root && [anchor, embedded, transformed].includes(key)) ||
            (key === embedded && (name !== "span" || attr(el, anchor) === undefined))) removeAttribute(el, key);
        }
      }
    }
  }
  function wrap(nodes: N[], number: string) {
    if (!nodes.length) return;
    const wrapper = tree.span();
    set(wrapper, "class", "yv-v");
    set(wrapper, "v", number);
    replace(nodes[0], [wrapper]);
    append(wrapper, nodes);
  }
  function wrapVerses(markers: N[]) {
    for (const [index, marker] of markers.entries()) {
      const number = attr(marker, "v");
      if (!number) continue;
      const next = markers[index + 1];
      const siblings = children(parent(marker)!);
      const nodes: N[] = [];
      for (let i = siblings.indexOf(marker) + 1; i < siblings.length; i++) {
        const node = siblings[i];
        if (next && closest(next, el => el === node)) break;
        if (!tag(node) || !classes(node).includes("yv-h")) nodes.push(node);
      }
      if (!nodes.length) continue;
      const start = closest(marker, block);
      const end = next && closest(next, block);
      wrap(nodes, number);
      replace(marker, []);
      if (!start || start === end || !parent(start)) continue;
      const paragraphs = children(parent(start)!);
      for (let i = paragraphs.indexOf(start) + 1; i < paragraphs.length; i++) {
        const p = paragraphs[i];
        if (p === end) break;
        if (!tag(p) || classes(p).some(c => headings.has(c))) continue;
        if (elements(p).some(verse)) break;
        if (block(p)) wrap(children(p), number);
      }
    }
  }
  function fixTables() {
    const width = (cell: N) => parseInt(attr(cell, "colspan") || "1", 10);
    for (const table of elements(root).filter(n => tag(n) === "table")) {
      const rows = elements(table).filter(n => tag(n) === "tr").map(row => elements(row).filter(n => tag(n) === "td" || tag(n) === "th"));
      const columns = rows.reduce((max, row) => Math.max(max, row.reduce((sum, cell) => sum + width(cell), 0)), 0);
      for (const row of rows) if (columns > 1 && row.length === 1 && width(row[0]) < columns) set(row[0], "colspan", String(columns));
    }
  }
  function renderFootnotes() {
    for (const note of elements(root).filter(footnote)) {
      const marker = closest(note, verse);
      const number = attr(note, anchor) ?? (marker && attr(marker, "v")) ?? "";
      const html = attr(note, embedded);
      const source = html === undefined ? note : tree.fragment(html);
      const replacements: N[] = [];
      if (source !== note) sanitize(source);
      else {
        const siblings = children(parent(note)!);
        const i = siblings.indexOf(note);
        if (i > 0 && siblings[i + 1] && /\S$/.test(content(siblings[i - 1])) && needsSpace.test(content(siblings[i + 1]))) replacements.push(tree.text(" "));
      }
      for (const ref of elements(source)) if (classes(ref).includes("fr")) replace(ref, []);
      const text = content(source).replace(/\s+/g, " ").replace(/ ([,.;:!?])/g, "$1").trim();
      if (text) replacements.push(...children(tree.fragment(renderNote(number, text))));
      replace(note, replacements);
    }
  }

  sanitize(root);
  const markers = elements(root).filter(verse).filter(marker => {
    if (closest(marker, el => footnote(el) || classes(el).includes("yv-n"))) {
      removeAttribute(marker, "v");
      return false;
    }
    if (inRange && !inRange(attr(marker, "v")!)) throw new ScriptureError({ code: "invalid_response", message: "YouVersion HTML included a verse outside the requested passage." });
    return true;
  });
  if (expected && !matchesVerseOrder(markers.map(el => Number(attr(el, "v"))), expected)) {
    throw new ScriptureError({ code: "unavailable", message: "YouVersion HTML did not cover the requested verses." });
  }
  if (validateOnly) return "";
  // Only presentation failures can request independent text. Never swallow a failed marker check.
  try {
    const roots = children(root).filter(tag);
    if (!roots.length || !roots.every(el => attr(el, transformed) !== undefined)) {
      wrapVerses(markers);
      fixTables();
    }
    for (const el of elements(root)) {
      if (!classes(el).some(c => c === "yv-vlbl" || c === "va")) continue;
      const text = content(el);
      if (text.endsWith("\u00a0")) continue;
      for (const child of children(el)) replace(child, []);
      append(el, [tree.text(text + "\u00a0")]);
    }
    renderFootnotes();
    if (!hasReadableContent()) {
      if (expected) throw new ScriptureError({ code: "invalid_response", message: "YouVersion returned an empty chapter in the requested range." });
      return "";
    }
    for (const el of children(root).filter(tag)) set(el, transformed, "");
    return tree.serialize();
  } catch (error) {
    if (error instanceof ScriptureError) throw error;
    return "";
  }
}

export async function transformYouVersionHtml(html: string, renderNote: RenderNote, expected?: readonly number[], inRange?: (marker: string) => boolean, lightDom = false): Promise<string> {
  if (!__BIBLE_SDK_BROWSER__ && !globalThis.DOMParser) return transform(await serverTree(html), renderNote, expected, inRange, lightDom);
  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(html, "text/html");
  } catch {
    const template = document.createElement("template");
    template.innerHTML = html;
    return transform(browserTree(template.content), renderNote, expected, inRange, lightDom, true);
  }
  return transform(browserTree(doc.body), renderNote, expected, inRange, lightDom);
}
