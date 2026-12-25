import { afterEach, expect, vi } from "vitest";
import { it } from "@effect/vitest";
import { Effect, Fiber, Tracer } from "effect";
import { Fetch, RequestInit } from "effect/http/FetchHttpClient";
import { ScriptureError } from "./data-types.js";
import { httpGetJson, RequestPolicy } from "./runtime.js";

afterEach(() => { vi.unstubAllGlobals(); });

const dropped = () => new Response(new ReadableStream({ start(controller) {
  controller.enqueue(new TextEncoder().encode('{"partial"'));
  controller.error(new TypeError("terminated"));
} }));
const fast = { timeout: "1 second", retries: 2 } as const;
const run = (effect: Effect.Effect<unknown, ScriptureError>) => Effect.runPromise(Effect.flip(effect.pipe(Effect.provideService(RequestPolicy, fast))));

it.effect("sends search terms and page tokens to fetch but not the application tracer", () => Effect.gen(function*() {
  const spans: Tracer.Span[] = [];
  const tracer = Tracer.make({ span(options) { const span = Tracer.nativeTracer.span(options); spans.push(span); return span; } });
  const transport = vi.fn(async () => Response.json({}));
  vi.stubGlobal("fetch", transport);
  const path = "https://example.test/search-bible";
  const url = `${path}?query=sentinel-search&page_token=sentinel-token`;
  yield* httpGetJson("youversion.search", url).pipe(Effect.withTracer(tracer));
  expect(transport).toHaveBeenCalledWith(url, expect.anything());
  expect(spans.find((span) => span.name === "http.client GET")?.attributes.get("url.full")).toBe(path);
  expect(JSON.stringify(spans.map((span) => [...span.attributes]))).not.toContain("sentinel-");
}));

it("retries a body dropped after 200 headers as network, but not malformed JSON", async () => {
  const transport = vi.fn(async () => dropped());
  vi.stubGlobal("fetch", transport);
  await expect(run(httpGetJson("test", "https://example.com/a"))).resolves.toMatchObject({ code: "network" });
  expect(transport).toHaveBeenCalledTimes(3);
  transport.mockClear();
  await expect(run(httpGetJson("test", "https://example.com/a", { retry: false }))).resolves.toMatchObject({ code: "network" });
  expect(transport).toHaveBeenCalledTimes(1);
  transport.mockClear();
  transport.mockImplementation(async () => new Response("{not json"));
  await expect(run(httpGetJson("test", "https://example.com/a"))).resolves.toMatchObject({ code: "invalid_response" });
  expect(transport).toHaveBeenCalledTimes(1);
  transport.mockImplementation(async () => Response.json({ ok: true }));
  expect(await Effect.runPromise(httpGetJson("test", "https://example.com/a"))).toEqual({ ok: true });
});

it("lets check fail a 2xx response by its lowercase headers before JSON parsing", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("<!doctype html>", { status: 200, headers: { "Content-Type": "text/html" } })));
  const missing = new ScriptureError({ code: "unavailable", message: "Missing file." });
  const check = ({ status, headers }: { status: number; headers: Readonly<Record<string, string>> }) =>
    status === 200 && headers["content-type"]?.startsWith("text/html") ? missing : undefined;
  await expect(run(httpGetJson("test", "https://example.com/a", { check }))).resolves.toBe(missing);
  await expect(run(httpGetJson("test", "https://example.com/a"))).resolves.toMatchObject({ code: "invalid_response" });
});

it("uses a provided Fetch and RequestInit, and interruption aborts a body that is still streaming", async () => {
  let signal!: AbortSignal;
  const stalled = vi.fn(async (_url: string | URL | Request, init?: globalThis.RequestInit) => {
    signal = init!.signal!;
    return new Response(new ReadableStream({ start(controller) {
      controller.enqueue(new TextEncoder().encode("{"));
      signal.addEventListener("abort", () => controller.error(signal.reason));
    } }));
  });
  const fiber = Effect.runFork(httpGetJson("test", "https://example.com/a").pipe(
    Effect.provideService(Fetch, stalled as typeof fetch),
    Effect.provideService(RequestInit, { credentials: "omit", method: "POST", body: "ignored" }),
  ));
  await vi.waitFor(() => expect(signal).toBeDefined());
  expect(stalled.mock.calls[0]![1]).toMatchObject({ method: "GET", credentials: "omit", body: undefined });
  expect([...new Headers(stalled.mock.calls[0]![1]?.headers)]).toEqual([]);
  await Effect.runPromise(Fiber.interrupt(fiber));
  expect(signal.aborted).toBe(true);
});

it("replaces RequestInit headers case-insensitively instead of joining them", async () => {
  const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: globalThis.RequestInit) => Response.json({}));
  await Effect.runPromise(httpGetJson("test", "https://example.test/", { setHeaders: (headers) => headers.set("X-Key", "ours") }).pipe(
    Effect.provideService(Fetch, fetchImpl as typeof fetch),
    Effect.provideService(RequestInit, { headers: [["x-key", "host"], ["x-other", "kept"]] }),
  ));
  const sent = new Headers(fetchImpl.mock.calls[0]![1]!.headers);
  expect(sent.get("x-key")).toBe("ours");
  expect(sent.get("x-other")).toBe("kept");
});
