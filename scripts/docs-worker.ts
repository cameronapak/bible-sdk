export async function starsBadge(format: "svg" | "json") {
  let count = "";
  try {
    const response = await fetch("https://img.shields.io/github/stars/cameronapak/bible-sdk.json", {
      signal: AbortSignal.timeout(2500),
    });
    if (response.ok) {
      const { message } = await response.json();
      if (typeof message === "string" && /^\d{1,4}(?:\.\d)?[kM]?$/.test(message)) count = message;
    }
  } catch {
    // Keep the repository link usable when the count is unavailable.
  }

  const headers = { "Cache-Control": count ? "public, max-age=900" : "public, max-age=60" };
  if (format === "json") return Response.json({ count }, { headers });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="174" height="36" viewBox="0 0 174 36">
    <title>Star on GitHub${count ? ` · ${count} stars` : ""}</title>
    <rect x=".5" y=".5" width="173" height="35" rx="17.5" fill="#20211f" stroke="#535450"/>
    <path fill="#ffda80" stroke="#ffda80" stroke-width="1.5" stroke-linejoin="round" d="M22 10.5l2.3 4.8 5.2.7-3.8 3.7.9 5.2-4.6-2.5-4.6 2.5.9-5.2-3.8-3.7 5.2-.7Z"/>
    <g font-family="system-ui,sans-serif" font-weight="600" text-anchor="middle" fill="#fafaf9">
      <text x="84" y="23" font-size="13" textLength="90" lengthAdjust="spacingAndGlyphs">Star on GitHub</text>
      <rect x="136" y="6" width="32" height="24" rx="12" fill="#3b3c39"/>
      <text x="152" y="22.5" font-size="12" ${count.length > 3 ? 'textLength="25" lengthAdjust="spacingAndGlyphs"' : ""}>${count || "↗"}</text>
    </g>
  </svg>`;
  return new Response(svg, { headers: {
    "Content-Type": "image/svg+xml; charset=utf-8",
    ...headers,
  } });
}

export default {
  fetch(request: Request, env: { ASSETS: { fetch(request: Request): Promise<Response> } }) {
    const url = new URL(request.url);
    if (url.hostname === "scripture-inline.cameronandrewpak.workers.dev" || url.hostname === "www.bible-sdk.com") {
      url.protocol = "https:";
      url.hostname = "bible-sdk.com";
      url.port = "";
      return Response.redirect(url.href, 308);
    }
    if (url.pathname === "/github-stars.svg") return starsBadge("svg");
    if (url.pathname === "/github-stars.json") return starsBadge("json");
    return env.ASSETS.fetch(request);
  },
};
