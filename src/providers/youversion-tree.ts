import type { DefaultTreeAdapterTypes as P } from "parse5";

// The passage rules operate on nodes, never a window. Keep HTML parsing, fragment
// contexts and serialization with the same platform that constructed the tree.
export interface PassageTree<N> {
  root: N;
  children(node: N): N[];
  parent(node: N): N | null;
  tag(node: N): string | undefined;
  attributes(node: N): { name: string; value: string }[];
  removeAttribute(node: N, name: string): void;
  set(node: N, name: string, value: string): void;
  span(): N;
  text(value: string): N;
  isText(node: N): boolean;
  content(node: N): string;
  replace(node: N, replacements: N[]): void;
  append(node: N, children: N[]): void;
  fragment(html: string): N;
  serialize(): string;
}

export function browserTree(root: HTMLElement | DocumentFragment): PassageTree<Node> {
  const doc = root.ownerDocument;
  return {
    root,
    children: node => Array.from(node.childNodes),
    parent: node => node.parentNode,
    tag: node => node.nodeType !== 1 ? undefined : (node as Element).namespaceURI === "http://www.w3.org/1999/xhtml" ? (node as Element).localName : "#foreign",
    attributes: node => Array.from((node as Element).attributes),
    removeAttribute: (node, name) => (node as Element).removeAttribute(name),
    set: (node, name, value) => (node as Element).setAttribute(name, value),
    span: () => doc.createElement("span"),
    text: value => doc.createTextNode(value),
    isText: node => node.nodeType === 3,
    content: node => node.textContent ?? "",
    replace: (node, replacements) => (node as ChildNode).replaceWith(...replacements),
    append: (node, children) => (node as ParentNode).append(...children),
    fragment(html) {
      const template = doc.createElement("template");
      template.innerHTML = html;
      return template.content;
    },
    serialize: () => "innerHTML" in root ? root.innerHTML : "",
  };
}

export async function serverTree(source: string): Promise<PassageTree<P.Node>> {
  const { parse, parseFragment, serialize, defaultTreeAdapter: adapter, html } = await import("parse5");
  const doc = parse(`<!DOCTYPE html><html><body>${source}</body></html>`, { scriptingEnabled: false });
  const root = doc.childNodes.find(adapter.isElementNode)!.childNodes.find(n => adapter.isElementNode(n) && n.tagName === "body");
  if (!root || !adapter.isElementNode(root)) throw new Error("Missing passage body");
  function content(node: P.Node): string {
    if (adapter.isTextNode(node)) return node.value;
    if (adapter.isCommentNode(node)) return node.data;
    return "childNodes" in node ? node.childNodes.filter(n => !adapter.isCommentNode(n)).map(content).join("") : "";
  }
  return {
    root, content,
    children: node => "childNodes" in node ? [...node.childNodes] : [],
    parent: node => "parentNode" in node ? node.parentNode : null,
    tag: node => !adapter.isElementNode(node) ? undefined : node.namespaceURI === html.NS.HTML ? node.tagName : "#foreign",
    attributes: node => adapter.isElementNode(node) ? [...node.attrs] : [],
    removeAttribute(node, name) {
      if (adapter.isElementNode(node)) node.attrs = node.attrs.filter(a => a.name !== name);
    },
    set(node, name, value) {
      if (!adapter.isElementNode(node)) return;
      const attr = node.attrs.find(a => a.name === name);
      if (attr) attr.value = value;
      else node.attrs.push({ name, value });
    },
    span: () => adapter.createElement("span", html.NS.HTML, []),
    text: value => adapter.createTextNode(value),
    isText: adapter.isTextNode,
    replace(node, replacements) {
      if (!("parentNode" in node) || !node.parentNode) return;
      for (const child of replacements) {
        if (!("parentNode" in child)) continue;
        adapter.detachNode(child);
        adapter.insertBefore(node.parentNode, child, node);
      }
      adapter.detachNode(node);
    },
    append(node, children) {
      if (!("childNodes" in node)) return;
      for (const child of children) {
        if (!("parentNode" in child)) continue;
        adapter.detachNode(child);
        adapter.appendChild(node, child);
      }
    },
    fragment: input => parseFragment(input, { scriptingEnabled: false }),
    serialize: () => serialize(root),
  };
}
