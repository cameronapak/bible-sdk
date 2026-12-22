import { Effect, Schema } from "effect";
import { Html, HtmlServer } from "effect/ui/html";
import type { Plugin } from "vite";
import { examples, psalmCode, sources } from "../docs/examples.ts";

const Group = Html.customElement({ tag: "sensible-button-group" });
const providers = (label: string, choices: Record<string, { name: string }>) => (h: Html.H<never>) =>
  Group(h).class("choices").attr("role", "group").attr("aria-label", label).children(
    ...Object.entries(choices).map(([id, source]) => h.button.attr("value", id).attr("data-variant", "ghost")
      .attr("aria-pressed", id === "ao-lab" ? "true" : "false").disabled(true).children(source.name)),
  );

const views = {
  Hills: (h: Html.H<never>) => h.g.attr("clip-path", "url(#cut)").children(
    h.circle.attr("cx", "310").attr("cy", "80").attr("r", "33").attr("fill", "currentColor"),
    ...Array.from({ length: 72 }, (_, i) => h.path.attr("d", `M349 80h${i % 2 ? 57 : 48}`)
      .attr("transform", `rotate(${i * 5} 310 80)`).attr("stroke", "currentColor").attr("opacity", ".48").attr("stroke-width", ".65")),
    ...[
      "M0 120 Q70 40 155 85 T330 102 T510 60",
      "M0 92 Q84 67 186 111 T384 105 T510 92",
      "M0 166 Q110 92 264 132 T510 105",
      "M0 127 Q100 132 200 164 T510 139",
    ].map((d, j) => h.g(
      h.path.attr("d", `${d}V250H0Z`).attr("fill", "var(--background)"),
      ...Array.from({ length: 38 }, (_, k) => h.path.attr("d", d).attr("transform", `translate(0 ${k * 3.35})`)
        .attr("stroke", "currentColor").attr("stroke-width", String(0.6 + j * 0.32)).attr("opacity", String(0.44 + j * 0.17))),
    )),
    h.path.attr("fill", "var(--background)").attr("d", "M292 123C160 164 424 140 215 225H305C440 135 200 159 292 123Z"),
  ),
  PassageProviders: providers("Passage provider", sources),
  ExampleProviders: providers("Example provider", examples),
  Editions: (h: Html.H<never>) => h.select.attr("aria-label", "Translation for Psalm 119:105").attr("aria-describedby", "privacy")
    .disabled(true).children(...sources["ao-lab"].editions.map(([id, name]) => h.option.attr("value", id).children(name))),
  PsalmCode: (h: Html.H<never>) => h.pre(h.code(psalmCode("ao-lab"))),
};

export const site: Plugin = {
  name: "bible-sdk-static-examples",
  transformIndexHtml: {
    order: "post",
    async handler(html, { bundle }) {
      for (const [name, view] of Object.entries(views)) {
        const marker = `<!--ssg:${name}-->`;
        if (!html.includes(marker)) continue;
        const Example = Html.component({ name, model: Schema.Struct({}), message: Schema.Never }).make({
          init: () => ({}), update: $ => $.model, view: h => view(h),
        });
        const rendered = await Effect.runPromise(HtmlServer.renderToHtml(Example, {}));
        html = html.replaceAll(marker, () => rendered.html);
      }
      if (html.includes("<!--ssg:")) throw new Error("Unknown static example");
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
