// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { renderAttribution, wrapReferences } from "./index";

it("keeps the notice verbatim and only links distinct absolute web destinations", () => {
  const footer = document.createElement("footer");
  const text = "© John 3:16 <img src=x>\nאזהרה";
  renderAttribution(footer, { text, urls: [
    "https://A.example", "https://a.example/", "javascript:alert(1)", "data:text/html,x",
    "/relative", "//example.org", "https://user:pass@bad.example", "https://[", "http://a.example/license#terms",
  ] });
  expect(wrapReferences(footer)).toEqual([]);
  expect(footer.querySelector("bdi")?.textContent).toBe(text);
  expect(footer.querySelector("img")).toBeNull();
  expect([...footer.querySelectorAll("a")].map(a => a.href)).toEqual(["https://a.example/", "http://a.example/license#terms"]);
});

it("links a supplied URL in place without rewriting the notice or inferring other destinations", () => {
  const footer = document.createElement("footer");
  const text = "© Edition. https://example.org/ · Translation website\nhttps://elsewhere.example/";
  renderAttribution(footer, { text, urls: ["https://example.org", "https://example.org/", "https://source.example/"] });
  expect(footer.querySelector("bdi")?.textContent).toBe(text);
  expect(footer.querySelector("bdi a")?.textContent).toBe("https://example.org/");
  expect([...footer.querySelectorAll("a")].map(a => a.href)).toEqual(["https://example.org/", "https://source.example/"]);
});

it("replaces stale links and clears without fetching", () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  const element = document.createElement("footer");
  try {
    renderAttribution(element, { text: "Edition", urls: ["https://example.org"] });
    expect(element.querySelector("a")?.href).toBe("https://example.org/");
    renderAttribution(element, { text: "Publisher notice", urls: [] });
    expect(element.textContent).toBe("Publisher notice");
    expect(element.querySelector("a, br")).toBeNull();
    renderAttribution(element, null);
    expect(element.childNodes).toHaveLength(0);
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    fetch.mockRestore();
  }
});
