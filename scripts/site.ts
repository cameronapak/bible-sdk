import { readFileSync } from "node:fs";
import { Effect, Schema } from "effect";
import type { View } from "effect/ui";
import { Html, HtmlServer } from "effect/ui/html";
import { JSDOM } from "jsdom";
import { highlight } from "sugar-high";
import { lang } from "sugar-high/lang";
import { build, type Plugin } from "vite";
import { formatPassageForDisplay, parsePassage } from "grab-bcv";
import { examples, hope, inputCode, john316, passageCode, psalmCode, versionCode } from "../docs/examples.ts";
import { renderAttribution } from "../src/attribution.ts";
import { correctionLinks } from "../permissions/corrections.ts";
import { nivExpress, providerListings, publisherAnswer, publisherGuides } from "../src/publisher-guidance.ts";
import { aoTerms, apiBibleMetadataDays, apiBibleUsage, usageDecisions, usageLabels, usageRows, youVersionUsage } from "../src/usage.ts";
import { starsBadge } from "./docs-worker.ts";

const Group = Html.customElement({ tag: "sensible-button-group" });
const Code = Html.customElement({ tag: "sensible-code" });

const views = {
  ...Object.fromEntries([apiBibleUsage(), youVersionUsage()].flatMap(provider =>
    Object.entries(usageDecisions(provider)).map(([key, decision]) => [
      `${provider.provider}-${key}`, (h: Html.H<never>) => h.span(decision.reason, " (",
        ...decision.sources.flatMap(({ label, url }, i) => [i ? ", " : "", h.a.attr("href", url).children(label)]), ")"),
    ]))),
  NivExpress: (h: Html.H<never>) => h.span(nivExpress),
  NivCommercial: (h: Html.H<never>) => h.span(apiBibleUsage(undefined, "niv").commercial.reason),
  UsageExample: (h: Html.H<never>) => h.textarea.value(JSON.stringify(usageDecisions(aoTerms(
    { id: "BSB", title: publisherGuides.bsb.title, abbreviation: "BSB", language: "en" },
    { licenseUrl: "https://berean.bible/", license: { publicDomain: true, commercialUse: "allowed", attribution: "not-required", derivatives: "allowed", copyleft: false } }, true,
  ).usage).commercial, null, 2)),
  Publishers: (h: Html.H<never>) => h.div.attr("id", "guidance").children(...Object.entries(publisherGuides).map(([id, guide]) => {
    const { report, contribute } = correctionLinks(`Publisher guide · ${id.toUpperCase()}`, "src/publisher-guidance.ts");
    const paragraph = (route: typeof guide.routes[number]) => h.p(h.strong(route.title), h.br, route.description,
      h.span.attr("class", "route-links").children(...route.links.map(([label, url]) => h.a.attr("href", url).children(label))));
    return h.section.attr("data-edition", id).children(h.h3(guide.title),
      h.dl.attr("class", "availability").children(...providerListings(guide).flatMap(listing => [
        h.dt(h.a.attr("href", listing.url).children(listing.name), h.strong(listing.status)),
        h.dd(listing.note),
      ])), ...guide.routes.map(paragraph),
      h.details(h.summary(`App permissions · ${guide.scope}`),
        ...usageRows().map(([key, label]) => {
          const { status, reason, sources } = publisherAnswer(id, key);
          return h.p(h.strong(`${label}: ${usageLabels[status]}. `), reason,
            ...sources.flatMap(s => [" ", h.a.attr("href", s.url).children(s.label)]));
        }), h.small(`Public terms reviewed ${guide.reviewedAt}. Check your own agreement.`)),
      ...(guide.quotation ? [paragraph(guide.quotation)] : []),
      h.small(h.a.attr("href", report).children("Report incorrect data"), " · ", h.a.attr("href", contribute).children("Contribute on GitHub")));
  })),
  InputCode: (h: Html.H<never>) => h.textarea.value(inputCode().join("\n")),
  VersionCode: (h: Html.H<never>) => h.textarea.value(versionCode().join("\n")),
  SearchResults: (h: Html.H<never>) => h.ul(...hope.map(id => h.li(formatPassageForDisplay(parsePassage(id))))),
  Pages: (h: Html.H<never>) => h.g(...[0, 1, 2].map(layer =>
    h.path.attr("d", Array.from({ length: 8 }, (_, i) => {
      const row = layer * 8 + i;
      return `M${80 - row * 3} ${106 + row * 4}C${143 - row * 3} ${78 + row * 4} 192 ${126 + row * 3} 248 ${176 + row * 2.8}`;
    }).join("")).attr("stroke-width", String(.8 + layer * .5)).attr("opacity", String(.55 + layer * .22)),
  )),
  // “Come to the waters… without price” (Isaiah 55:1).
  Jar: (h: Html.H<never>) => h.svg.attr("class", "art").attr("viewBox", "0 0 500 250")
    .attr("fill", "none").attr("stroke", "currentColor").attr("aria-hidden", "true").children(
      // Each ripple is two arcs: a faint far edge and a heavier near edge.
      h.g(...[false, true].map(near => h.path.attr("d", Array.from({ length: 14 }, (_, i) => {
        const rx = 10 + i * 13 + i * i * .25, ry = rx * .22;
        return `M${230 - rx} 198a${rx} ${ry.toFixed(2)} 0 0 ${near ? 0 : 1} ${rx * 2} 0`;
      }).join("")).attr("stroke-width", near ? "1.5" : ".6").attr("opacity", near ? ".9" : ".45"))),
      h.path.attr("stroke-width", "1.2").attr("d", "M254 99C239 112 230 142 227 197M258 101C243 115 234 145 230 198M262 104C247 118 238 148 233 197"),
      h.g.attr("fill", "currentColor").attr("stroke", "none").children(
        ...[[208, 180, 2.8], [253, 177, 2.4], [196, 168, 1.8], [266, 164, 1.6], [221, 160, 1.3]].map(([x, y, r]) =>
          h.circle.attr("cx", String(x)).attr("cy", String(y)).attr("r", String(r))),
      ),
      h.g.attr("transform", "translate(260 95) rotate(-125) scale(1.1)").children(
        h.path.attr("stroke-width", "3.2").attr("d", "M9 12q22 0 21 26M-9 12q-22 0-21 26"),
        h.path.attr("fill", "currentColor").attr("stroke", "none").attr("d", "M-18-1Q0-6 18-1L13 6Q9 10 9 20Q36 30 37 52Q37 84 16 106L19 114H-19L-16 106Q-37 84-37 52Q-36 30-9 20Q-9 10-13 6Z"),
        h.path.attr("stroke", "var(--background)").attr("stroke-width", "1.2").attr("d", "M-9 15Q0 17 9 15M-35 42Q0 50 35 42M-37 49Q0 57 37 49M-37 56Q0 64 37 56M-27 90Q0 97 27 90"),
      ),
    ),
  Hills: (h: Html.H<never>) => h.g.attr("clip-path", "url(#cut)").children(
    h.circle.attr("cx", "310").attr("cy", "80").attr("r", "33").attr("fill", "currentColor"),
    // Draw the rays as one path instead of styling 72 rotated elements on first paint.
    h.path.attr("d", Array.from({ length: 72 }, (_, i) => {
      const angle = i * Math.PI / 36;
      const point = (r: number) => `${(310 + r * Math.cos(angle)).toFixed(2)} ${(80 + r * Math.sin(angle)).toFixed(2)}`;
      return `M${point(39)}L${point(i % 2 ? 96 : 87)}`;
    }).join("")).attr("stroke", "currentColor").attr("opacity", ".48").attr("stroke-width", ".65"),
    // Relative curves let all 38 contour lines share one SVG path per hill.
    ...[
      { y: 120, curve: "q70 -80 155 -35t175 17t180 -42" },
      { y: 92, curve: "q84 -25 186 19t198 -6t126 -13" },
      { y: 166, curve: "q110 -74 264 -34t246 -27" },
      { y: 127, curve: "q100 5 200 37t310 -25" },
    ].map(({ y, curve }, j) => h.g(
      h.path.attr("d", `M0 ${y}${curve}V250H0Z`).attr("fill", "var(--background)"),
      h.path.attr("d", Array.from({ length: 38 }, (_, k) => `M0 ${(y + k * 3.35).toFixed(2)}${curve}`).join(""))
        .attr("stroke", "currentColor").attr("stroke-width", String(0.6 + j * 0.32)).attr("opacity", String(0.44 + j * 0.17)),
    )),
    h.path.attr("fill", "var(--background)").attr("d", "M292 123C160 164 424 140 215 225H305C440 135 200 159 292 123Z"),
  ),
  ExampleProviders: (h: Html.H<never>) => Group(h).class("choices").attr("role", "group").attr("aria-label", "Example provider").children(
    ...Object.entries(examples).map(([id, source]) => h.button.attr("value", id).attr("data-variant", "ghost")
      .attr("aria-pressed", id === "ao-lab" ? "true" : "false").disabled(true).children(source.name)),
  ),
  ExplorerVerse: (h: Html.H<never>) => h.blockquote(john316.join("")),
  ExplorerCode: (h: Html.H<never>) => h.pre(h.code(passageCode("JHN.3.16", "BSB", false).join("\n"))),
  PsalmCode: (h: Html.H<never>) => h.div.id("example-code").children(
    ...(Object.keys(examples) as (keyof typeof examples)[]).map(id => Code(h).attr("data-sample", id)
      .attr("inert", id === "ao-lab" ? undefined : "")
      .attr("language", "javascript").attr("data-toolbar", "copy").attr("data-wrap", "true")
      .children(h.pre(h.code(psalmCode(id))))),
  ),
  Passage: (h: Html.H<never>) => h.div.id("initial-passage").children(
    h.div("John 3:16 ", h.span("BSB")),
    h.p(h.sup("16"), " ", h.span.class("red-letter").children(john316[0]), john316[1],
      h.button.attr("type", "button").attr("popovertarget", "initial-note").attr("aria-label", "Note for John 3:16").children("∗"), john316[2]),
    h.div.id("initial-note").attr("popover", "auto").children("Or only begotten or unique; also in verse 18"),
    h.small(h.a.attr("href", "https://berean.bible/terms.htm").children("Berean Standard Bible"), " · ",
      h.a.attr("href", "https://bible.helloao.org/docs/").children("Free Use Bible API")),
    h.small.id("passage-status").attr("role", "status").children(""),
  ),
  Share: (h: Html.H<never>) => h.a.attr("href", "https://route.bible/rom.8.28-30").attr("rel", "noreferrer").children("Open Romans 8:28-30 ↗"),
  Romans: (h: Html.H<never>) => h.input.attr("aria-label", "Passage").disabled(true).value("Romans 8:28-30"),
  John: (h: Html.H<never>) => h.input.attr("aria-label", "Passage").disabled(true).value("John 3:16"),
  Input: (h: Html.H<never>) => h.input.attr("aria-label", "Passage").disabled(true).attr("placeholder", "Romans 8 or John 3:16"),
  Translation: (h: Html.H<never>) => h.div.class("initial-translation").children(
    h.span("Berean Standard Bible (BSB)"),
    h.button.attr("type", "button").attr("data-variant", "outline").disabled(true).children("Change translation"),
    h.small.attr("role", "status").children("Loads translations from the Free Use Bible API"),
  ),
};

const origin = "https://bible-sdk.com";

function socialPreview(html: string) {
  const head = JSDOM.fragment(html.slice(0, html.indexOf("</head>")));
  const title = head.querySelector("title")!.textContent;
  const description = head.querySelector<HTMLMetaElement>('meta[name="description"]')!.content;
  const url = head.querySelector<HTMLLinkElement>('link[rel="canonical"]')!.href;
  const { image, alt } = {
    [`${origin}/why/`]: {
      image: `${origin}/why.png`,
      alt: "Why Bible SDK exists. A clay jar pours water into widening ripples.",
    },
    [`${origin}/docs/cli/`]: {
      image: `${origin}/cli.png`,
      alt: 'Bible SDK CLI. The command bible-sdk passage "John 3:16" above an ASCII sunrise and a winding path through hills.',
    },
  }[url] ?? {
    image: `${origin}/og.png`,
    alt: "Bible SDK: Bring Scripture to your app. The sun rises over a winding path through rolling hills.",
  };
  const tags = {
    "og:type": "website",
    "og:url": url,
    "og:title": title,
    "og:description": description,
    "og:image": image,
    "og:image:width": "1200",
    "og:image:height": "630",
    "og:image:alt": alt,
    "twitter:card": "summary_large_image",
    "twitter:title": title,
    "twitter:description": description,
    "twitter:image": image,
    "twitter:image:alt": alt,
  };
  const metadata = Object.entries(tags).map(([key, content]) => {
    const meta = head.ownerDocument.createElement("meta");
    meta.setAttribute(key.startsWith("og:") ? "property" : "name", key);
    meta.content = content;
    return meta.outerHTML;
  });
  return html.replace("</head>", () => `${metadata.join("\n    ")}\n  </head>`);
}

async function render(name: string, view: (h: Html.H<never>) => View.Content<never>) {
  const Example = Html.component({ name, model: Schema.Struct({}), message: Schema.Never }).make({
    init: () => ({}), update: $ => $.model, view: h => view(h),
  });
  return (await Effect.runPromise(HtmlServer.renderToHtml(Example, {}))).html;
}

function pageOutline(section: HTMLElement) {
  const headings = section.querySelectorAll<HTMLElement>(":scope > :is(h2,h3,details), :scope > div > h2");

  const document = section.ownerDocument;
  const nav = document.createElement("nav");
  nav.className = "page-outline";
  nav.setAttribute("aria-label", "On this page");
  const label = document.createElement("strong");
  label.textContent = "On this page";
  nav.append(label);
  for (const heading of [section, ...headings]) {
    const link = document.createElement("a");
    const title = heading.querySelector(":scope > summary") ?? heading;
    link.textContent = heading === section ? "Overview" : title.textContent.trim();
    if (!heading.id) {
      const slug = link.textContent.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "");
      let id = slug;
      for (let n = 2; section.querySelector(`[id="${id}"]`); n++) id = `${slug}-${n}`;
      heading.id = id;
    }
    link.href = `#${heading.id}`;
    if (heading.tagName === "H3") link.className = "subsection";
    nav.append(link);
  }
  return nav;
}

// The documentation source is one outline. Resolve fragments against the whole
// outline before detaching sections so nested links keep their owning page.
export async function docsPages(html: string, requested?: string) {
  const dom = new JSDOM(html, { url: `${origin}/docs/` });
  const { document } = dom.window;
  function sample(id: string, language: string, source: string) {
    const block = document.createElement("sensible-code");
    block.setAttribute("language", language);
    block.dataset.wrap = "true";
    const textarea = document.createElement("textarea");
    textarea.textContent = source;
    block.append(textarea);
    document.getElementById(id)!.append(block);
  }
  const prompt = readFileSync("public/docs/cli/agents.md", "utf8").trim();
  const rules = prompt.indexOf("## Reading Scripture with Bible SDK");
  if (rules < 0) throw new Error("Missing CLI reading rules");
  document.getElementById("agent-prompt")!.textContent = prompt;
  sample("cli-reading-rules", "text", prompt.slice(rules));
  const reader = document.querySelector("#reader-form")!.innerHTML.trim().replace(/^ {10}/gm, "");
  function audioSample(id: string, setup: string, version: string, output: string) {
    sample(id, "js", `import { createScriptureClient } from "@faith-tools/bible-sdk/data";
${setup}
const ref = { versionId: ${version}, passageId: "JHN.3" };

const [first] = await client.listRecordings(ref);
if (first) {
  const audio = await client.getAudio({
    ...ref, recordingId: first.recordingId,
  });
  const { title, copyright, scope, delivery } = audio;
  console.log(JSON.stringify({
    title, copyright: copyright ?? null, scope, ${output}
  }, null, 2));
} else {
  console.log("No recording available.");
}`);
  }
  audioSample("ao-call", "\nconst client = createScriptureClient();", '"BSB"', "delivery,");
  audioSample("yv-call", `import { createYouVersionProvider } from "@faith-tools/bible-sdk/providers/youversion";

const provider = createYouVersionProvider({
  yvpPublicAppKey: process.env.YVP_PUBLIC_APP_KEY,
});
const client = createScriptureClient({ provider });`, '"3034"', `kind: delivery.kind,
    formats: delivery.sources.map(source => source.format),`);
  audioSample("private-call", `import { createApiBibleProvider } from "@faith-tools/bible-sdk/providers/api-bible";

const edition = process.env.API_BIBLE_VERSION_ID;
if (!edition) throw new Error("Set API_BIBLE_VERSION_ID");
const provider = createApiBibleProvider({
  apiKey: process.env.API_DOT_BIBLE_API_KEY,
  defaultVersionId: edition,
});
const client = createScriptureClient({ provider });`, "edition", `kind: delivery.kind,
    expiresAt: delivery.expiresAt,
    reportingKind: audio.reporting.kind,`);
  sample("audio-markup", "html", document.getElementById("audio-demo")!.innerHTML.trim().replace(/^ {10}/gm, ""));
  sample("audio-code", "js", readFileSync("docs/audio.js", "utf8").trim().replace("../src/data", "@faith-tools/bible-sdk/data"));
  const script = document.querySelector("#getting-started textarea")!.textContent.split("\n")[0];
  sample("reader-code", "html", [
    reader, "", script, "<script>", readFileSync("docs/reader.js", "utf8").trim().replace(/^export /, ""),
    'document.querySelectorAll("form[data-reader]").forEach(initReader);', "</script>",
  ].join("\n"));
  sample("custom-markup", "html", document.getElementById("custom-passage")!.innerHTML.trim().replace(/^ +/gm, ""));
  sample("custom-code", "javascript", readFileSync("docs/attribution.js", "utf8").trim()
    .replace("../src/data", "@faith-tools/bible-sdk/data").replace("../src/index", "@faith-tools/bible-sdk") + "\n\nshowPassage();");
  const reference = document.getElementById("reference")!;
  reference.textContent = "John 3:16 · BSB";
  reference.removeAttribute("aria-busy");
  document.getElementById("verse")!.textContent = john316.join("");
  renderAttribution(document.getElementById("credits")!, {
    text: "Berean Standard Bible · Free Use Bible API", urls: ["https://berean.bible/terms.htm", "https://bible.helloao.org/docs/"],
  });
  const comparison = document.querySelector<HTMLTemplateElement>("#compare-search")!;
  const table = comparison.content.querySelector("table")!;
  for (const link of table.querySelectorAll("a")) {
    const section = document.querySelector(link.hash)!;
    const copy = table.cloneNode(true) as HTMLTableElement;
    const column = link.closest("th")!.cellIndex;
    for (const row of copy.rows) row.cells[column].classList.add("current");
    const current = copy.querySelector(".current a")!;
    current.removeAttribute("href");
    current.setAttribute("aria-current", "page");
    section.querySelector("p")!.after(copy);
  }
  comparison.remove();
  const sections = [...document.querySelectorAll<HTMLElement>("main > section")];
  const routes = new Map<string, string>();
  for (const section of sections) {
    if (!/^[a-z0-9-]+$/.test(section.id)) throw new Error(`Invalid docs slug: ${section.id}`);
    const path = section.id === "data-sdk" ? "/docs/" : `/docs/${section.id}/`;
    routes.set(section.id, path);
    for (const { id } of section.querySelectorAll("[id]")) routes.set(id, `${path}#${id}`);
  }
  const links = [...document.querySelectorAll<HTMLAnchorElement>("#contents nav a")];
  const pages = links.filter(link => sections.some(section => link.hash === `#${section.id}`));
  if (pages.length !== sections.length) throw new Error("Every docs page needs a sidebar link");
  for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]:not(.skip-link)')) {
    const path = routes.get(link.hash.slice(1));
    if (!path) throw new Error(`Unknown docs link: ${link.hash}`);
    link.href = path;
  }
  for (const section of sections) section.remove();

  const result = new Map<string, string>();
  const pager = document.getElementById("pager")!;
  for (const [index, link] of pages.entries()) {
    const path = link.pathname;
    if (requested && requested !== path) continue;
    const section = sections.find(item => routes.get(item.id) === path)!;
    const heading = section.querySelector("h1,h2")!;
    const title = document.createElement("h1");
    title.textContent = heading.textContent;
    heading.replaceWith(title);
    document.title = `${title.textContent} | Bible SDK`;
    document.querySelector<HTMLLinkElement>('link[rel="canonical"]')!.href = origin + path;
    document.querySelector<HTMLMetaElement>('meta[name="description"]')!.content = section.querySelector("p")!.textContent.trim();
    for (const group of document.querySelectorAll("#contents nav details")) group.toggleAttribute("open", group.contains(link));
    link.setAttribute("aria-current", "page");
    const prev = pages[index - 1], next = pages[index + 1];
    pager.innerHTML = await render("Pager", h => h.div(
      ...(prev ? [h.a.attr("rel", "prev").attr("href", prev.pathname).children(`← ${prev.textContent}`)] : []),
      ...(next ? [h.a.attr("rel", "next").attr("href", next.pathname).children(`${next.textContent} →`)] : []),
    ));
    pager.replaceChildren(...pager.querySelectorAll("a"));
    for (const table of section.querySelectorAll(".table-scroll table")) {
      const headers = table.querySelectorAll("thead th");
      for (const cell of table.querySelectorAll<HTMLTableCellElement>("td:not(:first-child)")) cell.dataset.column = headers[cell.cellIndex].textContent;
    }
    for (const block of section.querySelectorAll<HTMLElement>("sensible-code")) {
      const source = block.querySelector("textarea")!.textContent;
      block.dataset.toolbar = "copy";
      block.innerHTML = await render("Code", h => h.pre(h.code(source)));
      const code = block.querySelector("code")!;
      code.innerHTML = highlight(source, { lang: lang(block.getAttribute("language") ?? "") ?? "plaintext" });
      // Whitespace needs no styling, and adjacent punctuation shares a color.
      for (const token of code.querySelectorAll(".sh__line > span")) {
        if (token.classList.contains("sh__token--space")) token.replaceWith(token.textContent);
        else if (token.previousSibling instanceof dom.window.Element && token.previousSibling.className === token.className) {
          token.previousSibling.append(token.textContent);
          token.remove();
        }
      }
      if (code.textContent !== source) throw new Error(`Highlighting changed a code sample on ${path}`);
    }
    pager.before(section);
    const outline = pageOutline(section);
    document.getElementById("content")!.before(outline);
    // Old bookmarks use /docs/#section. Redirect in the head, before the first
    // page can paint, and keep query strings and nested disclosure targets.
    const redirect = path === "/docs/" ? `<script>
      function followBookmark() {
        const routes = new Map(${JSON.stringify([...routes]).replaceAll("<", "\\u003c")});
        const route = routes.get(location.hash.slice(1));
        if (!route) return;
        const url = new URL(route, location.origin);
        if (url.pathname === "/docs/") return;
        url.search = location.search;
        document.documentElement.hidden = true;
        location.replace(url);
      }
      followBookmark();
      addEventListener("hashchange", followBookmark);
    </script>` : "";
    result.set(path, socialPreview(dom.serialize().replace("<!--legacy-bookmarks-->", () => redirect)));
    outline.remove();
    section.remove();
    link.removeAttribute("aria-current");
  }
  dom.window.close();
  return result;
}

// Use the same standalone build (including notices) without requiring a prior npm build.
async function downloadScript() {
  const result = await build({ mode: "production", build: { write: false }, logLevel: "error" });
  const output = Array.isArray(result) ? result[0] : result;
  if ("output" in output) {
    const script = output.output.find(file => file.fileName === "bible-sdk.js");
    if (script?.type === "chunk") return script.code;
  }
  throw new Error("Missing browser script");
}

export const site: Plugin = {
  name: "bible-sdk-static-examples",
  configureServer(server) {
    server.middlewares.use("/customize/bible-sdk.js", (_req, res, next) => {
      downloadScript().then(code => {
        res.setHeader("Content-Type", "text/javascript; charset=utf-8");
        res.end(code);
      }, next);
    });
    for (const format of ["svg", "json"] as const) {
      server.middlewares.use(`/github-stars.${format}`, async (_req, res) => {
        const badge = await starsBadge(format);
        res.writeHead(badge.status, Object.fromEntries(badge.headers));
        res.end(await badge.text());
      });
    }
    server.middlewares.use((req, _res, next) => {
      if (req.url?.match(/^\/docs\/[a-z0-9-]+\/?(?:\?|$)/)) req.url = "/docs/index.html";
      next();
    });
  },
  generateBundle: {
    order: "post",
    async handler(_options, bundle) {
      this.emitFile({ type: "asset", fileName: "customize/bible-sdk.js", source: await downloadScript() });
      // Split after Vite resolves the entry's hashed script, CSS and font URLs.
      const entry = bundle["docs/index.html"];
      if (entry?.type !== "asset" || typeof entry.source !== "string") throw new Error("Missing docs entry");
      const pages = await docsPages(entry.source);
      for (const [path, source] of pages) {
        if (path === "/docs/") entry.source = source;
        else this.emitFile({ type: "asset", fileName: `${path.slice(1)}index.html`, source });
      }
      const urls = ["/", ...pages.keys(), "/permissions/", "/why/", "/privacy/", "/playground/", "/customize/"].map(path => `<url><loc>${origin}${path}</loc></url>`);
      this.emitFile({ type: "asset", fileName: "sitemap.xml", source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n` });
    },
  },
  transformIndexHtml: {
    order: "post",
    async handler(html, { bundle, originalUrl, path }) {
      if (html.includes("<!--site-footer-->")) {
        html = html.replace("<!--site-footer-->", readFileSync("src/footer.html", "utf8"));
      }
      html = html.replaceAll("{{apiBibleMetadataDays}}", String(apiBibleMetadataDays));
      for (const [name, view] of Object.entries(views)) {
        const marker = `<!--ssg:${name}-->`;
        if (!html.includes(marker)) continue;
        const rendered = await render(name, view);
        html = html.replaceAll(marker, () => rendered);
      }
      if (html.includes("<!--ssg:")) throw new Error("Unknown static example");
      if (path === "/docs/index.html") {
        if (bundle) return html;
        const url = new URL(originalUrl ?? path, origin);
        const route = url.pathname.replace(/index\.html$/, "").replace(/\/?$/, "/");
        return (await docsPages(html, route)).get(route) ?? "<h1>Page not found</h1>";
      }
      if (["/index.html", "/permissions/index.html", "/why/index.html", "/privacy/index.html", "/playground/index.html", "/customize/index.html"].includes(path)) html = socialPreview(html);
      if (!bundle) return html;
      // These entry styles use root-relative asset URLs, so they work in the document too.
      let styles = "";
      html = html.replace(/<link rel="stylesheet" crossorigin href="\/(assets\/[^"]+\.css)">/g, (_, file) => {
        const css = bundle[file];
        if (css?.type !== "asset" || typeof css.source !== "string") throw new Error(`Missing stylesheet: ${file}`);
        styles += `<style>${css.source}</style>`;
        return "";
      });
      // Let the browser receive the page styles before it starts the module preloads.
      if (!styles || !html.includes('<script type="module"')) throw new Error("Could not inline site styles");
      return html.replace('<script type="module"', () => `${styles}<script type="module"`);
    },
  },
};
