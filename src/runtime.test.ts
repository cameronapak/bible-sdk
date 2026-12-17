import { afterEach, expect, vi } from "vitest";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { ScriptureError } from "./data-types.js";
import { httpGetJson, RequestPolicy } from "./runtime.js";

afterEach(() => { vi.unstubAllGlobals(); });

const dropped = () => new Response(new ReadableStream({ start(controller) {
  controller.enqueue(new TextEncoder().encode('{"partial"'));
  controller.error(new TypeError("terminated"));
} }));
const fast = { timeout: "1 second", retries: 2 } as const;
const run = (effect: Effect.Effect<unknown, ScriptureError>) => Effect.runPromise(Effect.flip(effect.pipe(Effect.provideService(RequestPolicy, fast))));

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
