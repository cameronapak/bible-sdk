import { formatPassageForDisplay, toResolverUrl, tryParsePassage } from "grab-bcv";
import { escapeHtml } from "./data-helpers.js";
import { ScriptureError, type ScriptureErrorCode } from "./data-types.js";
import { english } from "./locales/en.js";
import { youVersionProvider } from "./providers.js";
import { isSingleChapter } from "./verse-links.js";

/** Render per request. The font stylesheet exposes the browser-approved public app key. */
export async function renderYouVersionPassage({ passageId, versionId, yvpPublicAppKey }: {
  passageId: string;
  versionId?: string;
  yvpPublicAppKey: string;
}): Promise<{ html: string; error?: ScriptureErrorCode }> {
  const parsed = tryParsePassage(passageId);
  const single = parsed.ok && isSingleChapter(parsed.value) ? parsed.value : undefined;
  const provider = youVersionProvider({ yvpPublicAppKey }, (reference, text) => {
    // Native popovers need no script. Older browsers show the labeled note inline.
    const id = `bible-sdk-note-${crypto.randomUUID()}`;
    const label = escapeHtml(english["passage.note"].replace("{reference}", () => reference));
    return `<button type="button" popovertarget="${id}" aria-label="${label}" style="cursor:pointer;font:inherit;color:inherit;background:none;border:0;min-width:1.5em">⁎</button>`
      + `<span id="${id}" popover role="note" style="max-width:min(32rem,80vw);overflow-wrap:anywhere;padding:1rem;border:1px solid;border-radius:.5rem"><strong>${label}:</strong> ${escapeHtml(text)}</span>`;
  });
  try {
    const display = await provider.getPassage(versionId ?? provider.defaultVersionId, passageId);
    const { version, stylesheets, containerAttributes, attribution, reference, plainTextFallback } = display;
    const links = stylesheets?.map(({ href }) => `<link rel="stylesheet" href="${escapeHtml(href)}">`).join("") ?? "";
    const attrs = Object.entries(containerAttributes ?? {}).map(([key, value]) => ` ${key}="${escapeHtml(value)}"`).join("");
    const font = plainTextFallback ? "" : ` style="--yv-reader-font-family:'Untitled Serif',serif"`;
    const notice = plainTextFallback ? `<p>${english["passage.plainText"]}</p>` : "";
    const share = single ? `<div style="min-height:3rem"><bible-sdk-share passage-id="${escapeHtml(single.canonical)}"></bible-sdk-share></div>` : "";
    return { html: `${links}<article data-scripture-inline-ignore>`
      + `<header dir="auto"><strong>${escapeHtml(reference || passageId)}</strong> · ${escapeHtml(version.abbreviation || version.title)}</header>`
      + `<div lang="${escapeHtml(version.language ?? "")}" dir="auto"${attrs}${font}>${display.html}</div>`
      + `${notice}<footer dir="auto">${display.attributionHtml ?? escapeHtml(attribution)}</footer>${share}</article>` };
  } catch (error) {
    if (!(error instanceof ScriptureError)) throw error;
    const link = single && error.code !== "invalid_reference"
      ? ` <a href="${escapeHtml(toResolverUrl("https://route.bible", single))}">${escapeHtml(formatPassageForDisplay(single))}</a>` : "";
    return { error: error.code, html: `<p data-scripture-inline-ignore>${escapeHtml(english[error.code])}${link}</p>` };
  }
}
