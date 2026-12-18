import { vi } from "vitest";

/**
 * Answers AO Lab API requests with `route(path)`, where path follows `/api`, such as
 * `/BSB/JHN/3.json`. A Response or pending Promise is returned as is; any other value is
 * served as JSON. Other origins reach the fetch already in place. Returns the requested paths.
 */
export function stubAOLab(route: (path: string, signal: AbortSignal | undefined) => unknown) {
  // Spying on a fetch that is already a mock reuses that mock, so keep its implementation instead.
  const current = globalThis.fetch;
  const fallback = (vi.isMockFunction(current) ? current.getMockImplementation() : undefined) ?? current;
  const paths: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.origin !== "https://bible.helloao.org") return fallback(input, init);
    const path = url.pathname.replace(/^\/api/, "");
    paths.push(path);
    const result = await route(path, init?.signal ?? undefined);
    return result instanceof Response ? result : Response.json(result);
  });
  return paths;
}
