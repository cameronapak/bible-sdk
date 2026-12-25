// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import page from "./index.html?raw";

vi.mock("@faith-tools/sensible-ui/code", () => ({}));
vi.mock("../docs/code", () => ({ showCode: vi.fn() }));
vi.mock("../src/data", () => ({
  ScriptureError: class extends Error {},
  createScriptureClient: () => ({
    getUsage: async () => ({ commercial: { status: "allowed", reason: "The edition is public domain." } }),
    getPassage: async () => ({
      reference: "John 3:16", version: { title: "Edition", abbreviation: "ED" }, text: "Words", display: {},
      attribution: { text: "Noncommercial only", urls: ["https://example.org/license"] },
      licenses: [{ restrictions: { commercialUse: "allowed", derivatives: "not-allowed" } }],
      instructions: [],
    }),
  }),
}));

it("keeps the chapter notice and restrictions without announcing catalog permission", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  document.documentElement.innerHTML = page.replace("<!--ssg:ExplorerVerse-->", "<blockquote></blockquote>");
  await import("./explorer");
  document.querySelector<HTMLFormElement>("#reference")!.requestSubmit();
  const credit = document.querySelector("#reading p")!;
  await vi.waitFor(() => expect(credit.textContent).toContain("Noncommercial only"));
  expect(credit.querySelector("a")?.href).toBe("https://example.org/license");
  const guidance = document.querySelector("#license")!.textContent;
  expect(guidance).toContain("Adaptations are not allowed.");
  expect(guidance).not.toMatch(/public domain|commercial use:|commercial use is allowed/i);
});
