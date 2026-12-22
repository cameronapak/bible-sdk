import { expect, it, vi } from "vitest";
import worker from "./docs-worker";

const env = { ASSETS: { fetch: async (request: Request) => new Response(`Asset: ${new URL(request.url).pathname}`, { headers: { "Content-Type": "text/plain" } }) } };

it("shows the GitHub star count without embedding upstream markup or errors", async () => {
  using upstream = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ message: "1.2k" }))
    .mockResolvedValueOnce(Response.json({ message: "<script/>" }))
    .mockRejectedValueOnce(new Error("offline"));
  const badge = () => worker.fetch(new Request("https://bible-sdk.com/github-stars.svg"), env);
  const response = await badge();
  expect(upstream).toHaveBeenCalledWith("https://img.shields.io/github/stars/cameronapak/bible-sdk.json", expect.anything());
  expect(response.headers.get("Content-Type")).toContain("image/svg+xml");
  expect(await response.text()).toContain(">1.2k</text>");
  const fallback = await (await badge()).text();
  expect(fallback).not.toContain("<script");
  expect(fallback).toContain("Star on GitHub");
  expect(await (await badge()).text()).toBe(fallback);
});

it("serves the homepage a validated count and retries unavailable counts sooner", async () => {
  using upstream = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ message: "0" }))
    .mockResolvedValueOnce(Response.json({ message: "unavailable" }));
  const stars = () => worker.fetch(new Request("https://bible-sdk.com/github-stars.json"), env);
  const response = await stars();
  expect(await response.json()).toEqual({ count: "0" });
  expect(response.headers.get("Cache-Control")).toBe("public, max-age=900");
  const fallback = await stars();
  expect(await fallback.json()).toEqual({ count: "" });
  expect(fallback.headers.get("Cache-Control")).toBe("public, max-age=60");
});

it.each(["scripture-inline.cameronandrewpak.workers.dev", "www.bible-sdk.com"])("permanently redirects %s while preserving paths and queries", async (hostname) => {
  const response = await worker.fetch(new Request(`https://${hostname}/assets/site.js?version=2&value=a%2Fb`), env);
  expect(response.status).toBe(308);
  expect(response.headers.get("Location")).toBe("https://bible-sdk.com/assets/site.js?version=2&value=a%2Fb");
});

it.each(["bible-sdk.com", "rebrand-bible-sdk-scripture-inline.cameronandrewpak.workers.dev"])("serves assets without redirect loops on %s", async (hostname) => {
  const response = await worker.fetch(new Request(`https://${hostname}/assets/site.js`), env);
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("Asset: /assets/site.js");
  expect(response.headers.get("Location")).toBeNull();
});
