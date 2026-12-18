import { vi } from "vitest";

/**
 * Answers YouVersion API requests on any `*.youversion.com` or `api.example.test` origin with
 * `route(path, url)`, where path follows `/v1`, such as `/bibles/3034`. A Response or pending
 * Promise is returned as is; `undefined` answers 204; any other value is served as JSON. Other
 * origins reach the fetch already in place. Returns each request's URL and headers.
 */
export function stubYouVersion(route: (path: string, url: URL, signal: AbortSignal | undefined) => unknown) {
  const current = globalThis.fetch;
  const fallback = (vi.isMockFunction(current) ? current.getMockImplementation() : undefined) ?? current;
  const requests: { url: URL; headers: Headers }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname !== "api.youversion.com" && url.hostname !== "api.example.test") return fallback(input, init);
    requests.push({ url, headers: new Headers(init?.headers) });
    const result = await route(url.pathname.replace(/^\/v1/, ""), url, init?.signal ?? undefined);
    return result instanceof Response ? result : result === undefined ? new Response(null, { status: 204 }) : Response.json(result);
  });
  return requests;
}
