import { Clock, Effect, Schema as S } from "effect";
import { BrowserHost, Html } from "effect/ui/html";
import { mountView, snapshot } from "./views";
import { displayAudio, getAudio, listRecordings } from "./audio";
import { fetchDisplayEffect, componentEdition, type BibleProvider, type PassageDisplay, type ProviderOptions } from "./providers";
import { audioAttributes, audioCredit, BIBLE_SDK_AUDIO_TAG, defineScriptureAudio } from "./scripture-audio";
import { passageRange, providerCache } from "./data-helpers";
import { ScriptureError, ScriptureErrorCode } from "./data-types";
import { LocalizedElement } from "./i18n";
import { BIBLE_SDK_SHARE_TAG, defineShare } from "./share";
import { isSingleChapter, linkVerseNumbers } from "./verse-links";
import { listen, nextFrame, waitForEvent } from "./dom-runtime";
import { formatPassageForDisplay, toResolverUrl, tryParsePassage, type ParsedPassage } from "grab-bcv";

export const SCRIPTURE_PASSAGE_TAG = "si-passage";
/** @deprecated The rebrand omitted the d in SDK. Use BIBLE_SDK_PASSAGE_TAG. */
export const BIBLE_PASSAGE_TAG = "bible-sk-passage";
export const BIBLE_SDK_PASSAGE_TAG = "bible-sdk-passage";

// The tokens bible.css declares on ":root, :host", with its defaults, copied from
// https://cdn.youversion.com/platform/1/bible.css. Inside the shadow root that rule matches
// this element, which would hide the same tokens set on an ancestor, so the host inherits them
// instead. A token can't fall back to itself, so --si-* carries each value to the wrapper.
export const BIBLE_TOKENS: Record<string, string> = {
  "font-sans": "\"Inter\",sans-serif",
  "font-serif": "\"Source Serif 4\",serif",
  "font-mono": "ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,\"Liberation Mono\",\"Courier New\",monospace",
  "color-black": "#000",
  "color-white": "#fff",
  spacing: ".25rem",
  "container-sm": "24rem",
  "container-md": "28rem",
  "container-lg": "32rem",
  "text-xs": ".75rem",
  "text-xs--line-height": "calc(1/.75)",
  "text-sm": ".875rem",
  "text-sm--line-height": "calc(1.25/.875)",
  "text-base": "1rem",
  "text-base--line-height": "calc(1.5/1)",
  "text-lg": "1.125rem",
  "text-lg--line-height": "calc(1.75/1.125)",
  "text-xl": "1.25rem",
  "text-xl--line-height": "calc(1.75/1.25)",
  "text-2xl": "1.5rem",
  "text-2xl--line-height": "calc(2/1.5)",
  "text-3xl": "1.875rem",
  "text-3xl--line-height": "calc(2.25/1.875)",
  "font-weight-normal": "400",
  "font-weight-medium": "500",
  "font-weight-bold": "700",
  "tracking-widest": ".1em",
  "leading-tight": "1.25",
  "leading-snug": "1.375",
  "leading-normal": "1.5",
  "radius-2xl": "1rem",
  "radius-3xl": "1.5rem",
  "ease-out": "cubic-bezier(0,0,.2,1)",
  "animate-spin": "spin 1s linear infinite",
  "animate-pulse": "pulse 2s cubic-bezier(.4,0,.6,1)infinite",
  "blur-sm": "8px",
  "default-transition-duration": ".15s",
  "default-transition-timing-function": "cubic-bezier(.4,0,.2,1)",
};
const tokenNames = Object.keys(BIBLE_TOKENS);
const HOST_TOKENS = tokenNames.map((name) => `--yv-${name}: inherit; --si-${name}: var(--yv-${name}, ${BIBLE_TOKENS[name]});`).join("\n  ");
const ROOT_TOKENS = tokenNames.map((name) => `--yv-${name}: var(--si-${name});`).join("\n  ");

// Shadow DOM, so page CSS can't reach the Bible text. bible.css puts its rules in cascade layers,
// which lose to any unlayered page rule, even a bare * reset. Inside the shadow root, page
// selectors match nothing. The wrapper resets what the host inherits, and page rules can't
// target it. Custom properties still inherit, so --bible-sdk-passage-* and the reader tokens work.
const STYLES = `
/* flow-root keeps the passage's margins inside, so its layout is identical during and after the grow.
   The host takes bible.css's tokens from the page when it sets them, and the wrapper uses them. */
:host {
  display: flow-root;
  position: relative;
  ${HOST_TOKENS}
}
.scripture-root {
  all: initial;
  display: block;
  color: inherit;
  ${ROOT_TOKENS}
}
.scripture-root { --scripture-muted: var(--si-card-muted, #666); --scripture-red: #a52424; --scripture-note-bg: rgb(0 0 0 / 0.05); --scripture-popover-bg: #fff; --scripture-popover-fg: #1c1917; --scripture-popover-border: rgb(0 0 0 / 0.1); }
.scripture-root[data-theme="dark"] { --scripture-muted: var(--si-card-muted, #aaa); --scripture-red: #ff9090; --scripture-note-bg: rgb(255 255 255 / 0.08); --scripture-popover-bg: #262423; --scripture-popover-fg: #f5f5f4; --scripture-popover-border: rgb(255 255 255 / 0.12); }
.scripture-bible {
  font: var(--bible-sdk-passage-font-size, var(--scripture-font-size, 20px))/var(--bible-sdk-passage-line-height, var(--scripture-line-height, 1.625)) var(--bible-sdk-passage-font-family, var(--scripture-font-family, Georgia, serif));
  max-width: var(--bible-sdk-passage-max-width, var(--scripture-max-width, 32rem));
  overflow-wrap: break-word;
}
.scripture-bible .scripture-verse-number, .fetch-bible sup[data-v] { font: 0.65em/1 system-ui, sans-serif; color: var(--bible-sdk-passage-muted, var(--scripture-muted)); }
.fetch-bible sup[data-v] { padding-inline-end: 0.3em; }
.scripture-bible.fetch-bible .fb-wj { color: var(--bible-sdk-passage-red, var(--scripture-red)); }
.scripture-bible .scripture-heading { display: block; margin: 1em 0 0.5em; font: 600 0.85em/1.5 system-ui, sans-serif; }
.scripture-bible > .scripture-heading:first-child { margin-top: 0; }
.scripture-bible .scripture-jesus { color: var(--bible-sdk-passage-red, var(--scripture-red)); }
/* Each poetry level indents 1.5em, AO Lab's 30px at the default size. A verse number hangs in
   the first level's indent, so every line at a level starts at the same edge. */
.scripture-bible .scripture-poetry { display: block; padding-inline-start: calc(var(--indent) * 1.5em); }
:host(:not([verse-numbers="hide"])) .scripture-poetry > .scripture-verse-number:first-child {
  /* inline-flex and nowrap keep a number like 119:100 on one line; a wider number grows into the indent. */
  display: inline-flex; justify-content: flex-end; white-space: nowrap; box-sizing: border-box;
  width: 2.3em; margin-inline: -2.3em -0.38em; padding-inline-end: 0.5em;
}
.scripture-bible .scripture-break { height: 0.625em; }
/* Publisher footnotes show unless notes="hide". Each note opens in a native popover,
   which sits in the top layer, so the Scripture never moves and a card's edges never clip it.
   user-select: none keeps notes out of copied Scripture. */
.scripture-note { display: inline; user-select: none; -webkit-user-select: none; }
:host([notes="hide"]) .scripture-note { display: none; }
.scripture-note-button {
  all: unset; cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
  width: 1.1em; height: 1.1em; margin-inline: 0.1em; vertical-align: 0.35em; border-radius: 0.25em;
  color: var(--bible-sdk-passage-muted, var(--scripture-muted)); font-size: 0.75em;
  transition: transform 150ms cubic-bezier(0.23, 1, 0.32, 1);
}
.scripture-note-button svg { width: 0.75em; height: 0.75em; }
@media (prefers-reduced-motion: no-preference) {
  .scripture-note-button:active:not(:focus-visible) { transform: scale(0.97); transition-duration: 100ms; }
}
.scripture-note-button[aria-expanded="true"] { color: var(--bible-sdk-passage-red, var(--scripture-red)); background: var(--bible-sdk-passage-note-bg, var(--scripture-note-bg)); }
@media (hover: hover) and (pointer: fine) { .scripture-note-button:hover { color: inherit; background: var(--bible-sdk-passage-note-bg, var(--scripture-note-bg)); } }
.scripture-note-button:focus-visible { outline: 2px solid currentColor; outline-offset: 1px; }
.scripture-note-text {
  position: fixed; inset: auto; margin: 0; box-sizing: border-box; max-width: min(20rem, calc(100vw - 16px));
  padding: 0.6rem 0.8rem; border: 1px solid var(--bible-sdk-passage-popover-border, var(--scripture-popover-border)); border-radius: 0.6rem;
  background: var(--bible-sdk-passage-popover-bg, var(--scripture-popover-bg)); color: var(--bible-sdk-passage-popover-fg, var(--scripture-popover-fg));
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.06), 0 8px 24px -6px rgb(0 0 0 / 0.2);
  font: 14px/1.5 system-ui, sans-serif; white-space: normal; overflow-wrap: break-word; overflow: visible;
  /* Grows out of the arrow tip, so the note visibly comes from its marker. */
  transform-origin: var(--tip-x, 50%) var(--origin-y, 100%);
  transition: opacity 200ms ease-out, transform 200ms cubic-bezier(0.23, 1, 0.32, 1), overlay 200ms allow-discrete, display 200ms allow-discrete;
}
/* The arrow: a rotated square with the popover's background and two of its borders. */
.scripture-note-text::before {
  content: ""; position: absolute; left: calc(var(--tip-x, 50%) - 5px); width: 10px; height: 10px;
  box-sizing: border-box; background: inherit; transform: rotate(45deg);
}
.scripture-note-text[data-side="above"]::before { bottom: -5.5px; border-right: inherit; border-bottom: inherit; }
.scripture-note-text[data-side="below"]::before { top: -5.5px; border-left: inherit; border-top: inherit; }
.scripture-note-text:not(:popover-open) { opacity: 0; transform: scale(0.97); transition-duration: 120ms; }
@starting-style { .scripture-note-text:popover-open { opacity: 0; transform: scale(0.96); } }
@media (prefers-reduced-motion: reduce) {
  .scripture-note-text, .scripture-note-text:not(:popover-open) { transform: none; }
  @starting-style { .scripture-note-text:popover-open { transform: none; } }
}
.scripture-bible .scripture-subtitle { display: block; margin: 0 0 0.5em; font-style: italic; color: var(--bible-sdk-passage-muted, var(--scripture-muted)); }
:host([verse-numbers="hide"]) .scripture-verse-number { display: none; }
:host([red-letter="off"]) .scripture-jesus { color: inherit; }
:host([headings="hide"]) .scripture-heading { display: none; }
:host([verse-numbers="hide"]) .fetch-bible sup[data-v] { display: none; }
:host([red-letter="off"]) .fetch-bible .fb-wj { color: inherit; }
:host([headings="hide"]) .fetch-bible :is(.fb-ms, .fb-ms1, .fb-ms2, .fb-ms3, .fb-ms4, .fb-mr, .fb-s, .fb-s1, .fb-s2, .fb-s3, .fb-s4, .fb-sr, .fb-r, .fb-sp, .fb-qa) { display: none; }
/* Keep API.Bible's USX layout and use its stylesheet's defaults unless customized. */
.scripture-bible.api-bible {
  --ss-rem: var(--bible-sdk-passage-font-size, var(--scripture-font-size, 1.125rem));
  --ss-base-line-height: calc(var(--bible-sdk-passage-line-height, var(--scripture-line-height, 1.5)) * var(--ss-rem));
  --ss-font-serif: var(--bible-sdk-passage-font-family, var(--scripture-font-family, "Noto Serif", serif));
  background-color: var(--si-card-background, var(--ss-color-background));
  color: var(--si-card-color, var(--ss-color-text));
  font-size: var(--ss-rem);
  font-family: var(--ss-font-serif);
  line-height: var(--bible-sdk-passage-line-height, var(--scripture-line-height, 1.5));
}
.scripture-bible.api-bible :is(.v, .vp, sup[class^="v"]) { color: var(--si-card-muted, var(--ss-color-text-intense)); }
.scripture-bible.api-bible .ca { color: var(--si-card-muted, var(--ss-color-text-muted)); }
:host([verse-numbers="hide"]) .api-bible :is(.v, .vp, .va) { display: none; }
:host([red-letter="on"]) .api-bible .wj { color: var(--bible-sdk-passage-red, var(--scripture-red)); }
:host([red-letter="off"]) .api-bible .wj { color: inherit; }
:host([headings="hide"]) .api-bible :is(.s, .s1, .s2, .s3, .s4, .ms, .ms1, .ms2, .ms3, .mr, .r, .sr, .sp, .qa) { display: none; }
/* Typography comes from --bible-sdk-passage-* properties, which pages set like any CSS. The fallbacks
   are bible.css's own values, except the font: Untitled Serif is YouVersion's Bible typeface,
   but bible.css defaults to Source Serif 4. */
[data-slot="yv-bible-renderer"] {
  color: var(--si-card-color, var(--yv-foreground));
  --yv-reader-font-family: var(--bible-sdk-passage-font-family, var(--scripture-font-family, "Untitled Serif", "Source Serif 4", serif));
  --yv-reader-font-size: var(--bible-sdk-passage-font-size, var(--scripture-font-size, 20px));
  --yv-reader-line-height: var(--bible-sdk-passage-line-height, var(--scripture-line-height, 1.625));
  --yv-reader-max-width: var(--bible-sdk-passage-max-width, var(--scripture-max-width, 65ch));
  /* bible.css caps each paragraph at this width. */
  --yv-container-lg: var(--bible-sdk-passage-max-width, var(--scripture-max-width, 32rem));
}
[data-slot="yv-bible-renderer"] :is(.yv-vlbl, .verse > .label) { color: var(--si-card-muted, var(--yv-muted-foreground)); }
[data-slot="yv-bible-renderer"] .vp { color: var(--si-card-muted, var(--yv-gray-20)); }
/* Content switches. CSS alone applies them, so toggling one never refetches or re-renders. */
:host([verse-numbers="hide"]) .yv-vlbl { display: none; }
:host([red-letter="off"]) .wj { color: inherit; }
/* .yv-h marks editorial headings. Psalm titles (.d) are Scripture, so they stay. */
:host([headings="hide"]) .yv-h { display: none; }
/* Translators' added words read as italic, as in print Bibles. bible.css also bolds them,
   which stresses the words the original text does not contain. */
[data-slot="yv-bible-renderer"] .add { font-weight: inherit; }
/* Page frameworks (Sensible UI, Pico) draw their own spinner on [aria-busy]; this element has one.
   !important in a shadow root beats the page's rules for the host. */
:host([aria-busy])::before, :host([aria-busy])::after { content: none !important; }
.scripture-loading { display: flex; padding: 0.75rem 0; opacity: 0.5; }
.scripture-stage { position: absolute; inset: 0 0 auto; height: 0; overflow: hidden; visibility: hidden; }
.scripture-loading > svg { animation: scripture-spin 0.8s linear infinite; }
@keyframes scripture-spin { to { transform: rotate(360deg); } }
[role="alert"] { margin: 0; opacity: 0.7; font-family: var(--yv-font-sans, system-ui, sans-serif); }
/* Every layout uses the same citation; only its place changes. */
.scripture-citation {
  all: unset;
  display: block;
  /* Match the width bible.css gives the text. */
  max-width: var(--bible-sdk-passage-max-width, var(--scripture-max-width, 32rem));
  margin-block-start: 1rem;
  font: calc(var(--bible-sdk-passage-font-size, var(--scripture-font-size, 20px)) * 0.8)/1.5 var(--yv-font-sans, system-ui, sans-serif);
  color: var(--si-card-color, var(--yv-foreground));
}
.scripture-root > .scripture-citation:first-child, .scripture-root > bible-sdk-audio + .scripture-citation { margin-block: 0 1rem; }
.scripture-citation > .scripture-version { color: var(--si-card-muted, var(--yv-muted-foreground, var(--bible-sdk-passage-muted, var(--scripture-muted)))); }
.scripture-citation:has(> bible-sdk-share) { display: flex; align-items: center; gap: 0.35em; overflow-wrap: anywhere; }
.scripture-citation > bible-sdk-share { flex: none; margin-block: -0.375rem; margin-inline-start: auto; }
.scripture-root > bible-sdk-share { margin-block-start: 0.75rem; }
.scripture-root > bible-sdk-audio { max-width: var(--bible-sdk-passage-max-width, var(--scripture-max-width, 32rem)); margin-block-end: 1rem; }
.scripture-root > bible-sdk-audio[data-permission-blocked] { display: none; }
.scripture-root a.scripture-verse-link { color: inherit; font: inherit; text-decoration: underline dotted; text-underline-offset: 0.15em; }
@media (hover: hover) and (pointer: fine) { .scripture-root a.scripture-verse-link:hover { text-decoration-style: solid; } }
.scripture-root a.scripture-verse-link:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
/* The attribution always comes after the text, right under a citation when one follows it. */
.scripture-attribution {
  all: unset;
  display: block;
  max-width: var(--bible-sdk-passage-max-width, var(--scripture-max-width, 32rem));
  margin-block-start: 1rem;
  overflow-wrap: anywhere;
  font: 0.8125rem/1.5 var(--yv-font-sans, system-ui, sans-serif);
  color: var(--si-card-muted, var(--yv-muted-foreground, var(--bible-sdk-passage-muted, var(--scripture-muted))));
}
.scripture-root .scripture-attribution a { color: inherit; text-decoration: underline 1px color-mix(in srgb, currentColor 60%, transparent); text-underline-offset: 0.2em; }
.scripture-root .scripture-attribution a:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.scripture-provider { display: inline-block; max-width: 100%; font-weight: 500; }
.scripture-edition[data-notice] { display: block; margin-block-end: .25rem; }
.scripture-attribution > [part="audio-credit"] { display: block; font: inherit; white-space: pre-wrap; color: var(--bible-sdk-audio-muted, var(--scripture-audio-muted, inherit)); }
.scripture-attribution > :not(:empty) + [part="audio-credit"] {
  margin-block-start: .75rem;
  padding-block-start: .75rem;
  border-block-start: 1px solid color-mix(in srgb, currentColor 20%, transparent);
}
.scripture-attribution > [part="audio-credit"]:empty { display: none; }
@media (hover: hover) and (pointer: fine) and (not (any-pointer: coarse)) {
  .scripture-root .scripture-attribution a:not(:hover):not(:focus-visible) { text-decoration: none; }
}
@media (hover: hover) and (pointer: fine) {
  .scripture-root .scripture-attribution a:hover { text-decoration: underline; }
}
.scripture-citation + .scripture-attribution { margin-block-start: 0; }
/* route.bible links: the citation title and the alternative to an error. */
.scripture-route-link { color: inherit; text-decoration: underline 1px color-mix(in srgb, currentColor 60%, transparent); text-underline-offset: 0.2em; }
.scripture-route-link:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; border-radius: 2px; }
.scripture-route-link > svg { width: 0.9em; height: 0.9em; margin-inline-start: 0.1em; vertical-align: -0.1em; }
.scripture-route-link:dir(rtl) > svg { transform: scaleX(-1); }
@media (hover: hover) and (pointer: fine) and (not (any-pointer: coarse)) {
  .scripture-citation > .scripture-route-link:not(:hover):not(:focus-visible) { text-decoration: none; }
}
.scripture-alternative { all: unset; display: block; margin-block-start: 0.5rem; font-family: var(--yv-font-sans, system-ui, sans-serif); }
.scripture-quote {
  all: unset;
  display: block;
  padding-inline-start: 1rem;
  border-inline-start: 2px solid color-mix(in srgb, currentColor 18%, transparent);
}
@media (prefers-reduced-motion: reduce) { .scripture-loading > svg { animation-duration: 2.4s; } }`;

// Lucide "loader-circle".
const LOADER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>`;
// Hugeicons "arrow-up-right-01" (free, MIT).
const ARROW_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 6.65032C9 6.65032 15.9383 6.10759 16.9154 7.08463C17.8924 8.06167 17.3496 15 17.3496 15M16.5 7.5L6.5 17.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

export type ReferenceLayout = "heading" | "citation" | "quote" | "none";
const LAYOUTS: readonly ReferenceLayout[] = ["heading", "citation", "quote", "none"];

const Failure = S.Union([ScriptureErrorCode, S.Literals(["passage.missing", "passage.cleared"])]);
const Phase = S.Union([S.Literals(["loading", "ready"]), Failure]);
const Passage = Html.component({
  name: "Passage",
  model: S.Struct({ phase: Phase, revision: S.Number }),
  message: S.Union([Phase, S.Literal("relayout")]),
}).make({
  init: () => ({ phase: "loading" as const, revision: 0 }),
  update: ($, message) => message === "relayout"
    ? { ...$.model, revision: $.model.revision + 1 }
    : { ...$.model, phase: message },
  // Keep the mount stable while the host stages publisher markup and native controls.
  view: (h, model) => h.div.class("scripture-root").attr("data-phase", model.phase),
});

function mountPassage(container: HTMLElement) {
  return mountView(BrowserHost.mountEffect(Passage, {}, container, { head: false }));
}

const PassageLayout = Html.component({
  name: "PassageLayout", model: S.Null, message: S.Never,
  props: S.Struct({ layout: S.String, reference: S.String, version: S.String, credit: S.Boolean, warning: S.String }),
}).make({
  init: () => null, update: $ => $.model,
  view: h => {
    const { layout, reference, version, credit, warning } = h.props;
    const text = h.section.attr("part", "text");
    const citation = h.p.class("scripture-citation").attr("part", "citation").children(
      h.bdi(reference), " ", h.span.class("scripture-version").attr("part", "version").children(version));
    const attribution = h.p.class("scripture-attribution").attr("part", "attribution").children(
      credit ? h.span.class("scripture-credit").children(h.bdi.class("scripture-edition"), h.bdi.class("scripture-provider"))
        : h.bdi.attr("dir", "auto"), warning ? ` · ${warning}` : null);
    if (layout === "quote") return h.blockquote.class("scripture-quote").attr("part", "quote").children(text, citation, attribution);
    return h.div(layout === "heading" ? citation : null, text, layout === "citation" ? citation : null, attribution);
  },
});

/**
 * Displays Scripture with its required attribution. Works in the page or inside a shadow root.
 *
 * Attributes choose what shows: `reference`, `reference-link`, `share`, `verse-links`, `verse-numbers="hide"`, `red-letter="off"`,
 * `headings="hide"`, `notes="hide"`, `direction`, and `theme`. CSS properties choose how it looks:
 * `--bible-sdk-passage-font-size`, `--bible-sdk-passage-line-height`, `--bible-sdk-passage-font-family`, `--bible-sdk-passage-max-width`.
 * Parts: `text`, `citation`, `reference-link`, `share`, `version`, `attribution`, `quote`, `loader`, `error`, `error-link`.
 */
export class ScripturePassage extends LocalizedElement {
  // verse-numbers, red-letter, headings, and notes are pure CSS, so they need no callback.
  static observedAttributes = ["provider", "bible-version-id", "yvp-public-app-key", "yvp-api-host", "yvp-bible-version-id", "passage-id", "theme", "reference", "reference-link", "direction", "share", "verse-links", "audio", ...audioAttributes];

  private providerOverride?: BibleProvider;
  /** A matching provider attribute retains this configured instance. */
  get bibleProvider(): BibleProvider | undefined { return this.providerOverride; }
  set bibleProvider(provider: BibleProvider | undefined) {
    this.providerOverride = provider;
    if (this.isConnected) this.scheduleLoad();
  }

  private generation = 0;
  private view?: ReturnType<typeof mountPassage>;
  /** The loaded passage, kept so a layout change re-renders without a request. */
  private loaded: { display: PassageDisplay; passageId: string; provider: BibleProvider; versionId: string; audioConflict: boolean } | null = null;
  /** A snapshot of the loaded passage. No audio requests until the host chooses to listen. */
  get audio() {
    if (!this.loaded || this.loaded.audioConflict || this.loaded.display.version.id !== this.loaded.versionId) return;
    const { provider, versionId, passageId } = this.loaded;
    const audio = displayAudio(provider);
    if (!audio) return;
    if (!Effect.runSync(Effect.isSuccess(passageRange(passageId)))) return;
    const source = { id: provider.id, defaultVersionId: provider.defaultVersionId, audio };
    return {
      listRecordings: () => Effect.runPromise(listRecordings(source, { versionId, passageId })),
      getAudio: (recordingId: string) => Effect.runPromise(getAudio(source, { versionId, passageId, recordingId })),
    };
  }
  private cancelLoad?: () => void;
  private get player() { return this.root.querySelector<HTMLElementTagNameMap["bible-sdk-audio"]>(":scope > bible-sdk-audio"); }

  private updateAudio() {
    const existing = this.player;
    if (!this.hasAttribute("audio") || !this.loaded || !this.audio) {
      existing?.remove();
      return;
    }
    const player = existing ?? this.ownerDocument.createElement(BIBLE_SDK_AUDIO_TAG);
    for (const name of audioAttributes) {
      const value = this.getAttribute(name);
      if (value === null) player.removeAttribute(name);
      else player.setAttribute(name, value);
    }
    if (existing) return;
    player.setAttribute("exportparts", "player,toggle,progress,title,badge,narrator,voice,backward,forward,speed,timeline,seek");
    player.bibleProvider = this.loaded.provider;
    player.setAttribute("bible-version-id", this.loaded.versionId);
    player.setAttribute("passage-id", this.loaded.passageId);
    player.setAttribute("theme", this.root.dataset.theme!);
    player.messages = this.messages;
    this.displayLayout(this.root).querySelector(":scope > .scripture-attribution")!.append(player[audioCredit]);
    this.root.prepend(player);
  }
  private cancelTheme?: () => void;
  private cancelAnimation?: () => void;
  private readonly systemDark = matchMedia("(prefers-color-scheme: dark)");
  private readonly onSystemTheme = () => this.applyTheme();
  /** Holds everything the element shows, inside its shadow root. */
  private readonly container = document.createElement("div");
  private root = document.createElement("div");

  constructor() {
    super();
    if (Object.hasOwn(this, "bibleProvider")) {
      this.providerOverride = this.bibleProvider;
      Reflect.deleteProperty(this, "bibleProvider");
    }
    const shadow = this.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = STYLES;
    this.root.className = "scripture-root";
    this.container.style.display = "contents";
    this.container.append(this.root);
    shadow.append(style, this.container);
    // The browser opens one auto popover at a time and closes it on Escape or an outside click.
    // Escape closes only the note, not a card around the passage.
    this.container.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.root.querySelector(".scripture-note-text:popover-open")) event.stopPropagation();
    });
  }

  /** Positions an open note above its button, or below when there is no room, inside the viewport, with its arrow on the button. */
  private placeNote(note: HTMLElement, button: HTMLElement): void {
    const gap = 10, margin = 8;
    const anchor = button.getBoundingClientRect();
    // offset sizes ignore the grow transform, so a note measured mid-animation is placed at full size.
    const width = note.offsetWidth, height = note.offsetHeight;
    // Before the popover is shown it has no size; the next placement measures it.
    if (!width) return;
    const above = anchor.top - gap - margin >= height || anchor.top > innerHeight - anchor.bottom;
    const left = Math.min(Math.max(margin, anchor.left + anchor.width / 2 - width / 2), innerWidth - margin - width);
    note.style.left = `${left}px`;
    note.style.top = above ? "" : `${anchor.bottom + gap}px`;
    note.style.bottom = above ? `${innerHeight - anchor.top + gap}px` : "";
    // Keep the arrow clear of the rounded corners when the note is pushed against a screen edge.
    note.style.setProperty("--tip-x", `${Math.min(Math.max(14, anchor.left + anchor.width / 2 - left), width - 14)}px`);
    note.style.setProperty("--origin-y", above ? "100%" : "0%");
    note.dataset.side = above ? "above" : "below";
  }

  /** Listeners and the pending frame that keep an open note placed. */
  private noteFollow?: AbortController;

  /** Stops placing the open note. Content replacement removes a popover without a closing toggle. */
  private releaseNote(): void {
    this.noteFollow?.abort();
    this.noteFollow = undefined;
  }

  /** Links each note button to its popover and keeps it placed while it is open. */
  private wireNotes(scripture: HTMLElement): void {
    for (const note of scripture.querySelectorAll<HTMLElement>(".scripture-note")) {
      const button = note.querySelector<HTMLButtonElement>(".scripture-note-button");
      const text = note.querySelector<HTMLElement>(".scripture-note-text");
      if (!button || !text || !("popover" in text)) continue;
      text.popover = "auto";
      button.popoverTargetElement = text;
      // beforetoggle fires before the popover shows. A mouse click opens it after the microtask,
      // so place again in the next frame, which still runs before the first paint.
      text.addEventListener("beforetoggle", (event) => {
        const open = (event as ToggleEvent).newState === "open";
        button.setAttribute("aria-expanded", String(open));
        this.releaseNote();
        if (!open) return;
        const follow = (this.noteFollow = new AbortController());
        const { signal } = follow;
        const place = () => { if (!signal.aborted) this.placeNote(text, button); };
        queueMicrotask(place);
        const frame = requestAnimationFrame(place);
        signal.addEventListener("abort", () => cancelAnimationFrame(frame));
        // Scroll events do not cross shadow boundaries, so also listen in each shadow root
        // around the passage, such as a Scripture card's scrolling body.
        for (let root = this.getRootNode(); root instanceof ShadowRoot; root = root.host.getRootNode()) {
          root.addEventListener("scroll", place, { capture: true, passive: true, signal });
        }
        addEventListener("scroll", place, { capture: true, passive: true, signal });
        addEventListener("resize", place, { passive: true, signal });
      });
    }
  }

  connectedCallback(): void {
    this.container.replaceChildren();
    this.view = mountPassage(this.container);
    this.root = this.container.firstElementChild as HTMLDivElement;
    this.bindLocale();
    this.applyTheme();
    this.cancelTheme = Effect.runCallback(Effect.all([
      listen(this.systemDark, "change", this.onSystemTheme),
      listen(this.ownerDocument, "visibilitychange", () => this.refreshExpired()),
      listen(this.ownerDocument.defaultView!, "pageshow", () => this.refreshExpired()),
    ]).pipe(Effect.andThen(Effect.never), Effect.scoped));
    // Show the loader now, not a microtask later, so whoever lays us out measures it.
    if (!this.root.childElementCount) this.showLoading();
    this.scheduleLoad();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.cancelTheme?.();
    this.cancelAnimation?.();
    this.generation += 1;
    this.cancelLoad?.();
    this.releaseNote();
    this.loaded = null;
    this.root.replaceChildren();
    this.view?.close();
    this.view = undefined;
    this.container.replaceChildren(this.root);
  }

  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (oldValue === newValue || !this.isConnected) return;
    if (this.refreshExpired()) return;
    if (name === "theme") this.applyTheme();
    else if (name === "audio" || audioAttributes.includes(name)) this.updateAudio();
    else if (name === "reference" || name === "direction" || name === "share" || name === "verse-links") this.relayout();
    else if (name === "reference-link") {
      const citation = this.displayLayout(this.root).querySelector(":scope > .scripture-citation");
      if (citation) this.updateTitleLink(citation, tryParsePassage(this.getAttribute("passage-id")!.trim()));
      else this.showAlternative();
    } else this.scheduleLoad();
  }

  private scheduleLoad(): void {
    const generation = ++this.generation;
    this.cancelLoad?.();
    this.cancelAnimation?.();
    if (this.isConnected) this.cancelLoad = Effect.runCallback(this.load(generation).pipe(
      Effect.flatMap(display => display ? this.keepDisplay(display, generation) : Effect.void),
      Effect.catch((error) => Effect.gen(function*(this: ScripturePassage) {
        if (generation !== this.generation) return;
        // A provider can fail before it validates the passage ID. Only offer valid single-chapter IDs.
        const id = this.getAttribute("passage-id")?.trim();
        const parsed = id && error.code !== "invalid_reference" && (yield* Effect.isSuccess(passageRange(id)))
          ? tryParsePassage(id) : undefined;
        this.showError(error.code, parsed?.ok ? parsed.value : undefined);
        this.dispatchEvent(new CustomEvent("scripture-error", { detail: error }));
      }.bind(this))),
      Effect.scoped,
    ));
  }

  /** Never keep expired Scripture visible while a replacement loads or fails. */
  private refreshExpired(): boolean {
    if (!this.loaded?.display.cache || this.loaded.display.cache.expiresAt > Date.now()) return false;
    this.loaded = null;
    this.root.style.minHeight = `${this.root.getBoundingClientRect().height}px`;
    this.showLoading();
    this.scheduleLoad();
    return true;
  }

  private applyTheme(): void {
    // "light" (default), "dark", or "auto" to follow the system setting.
    const setting = this.getAttribute("theme");
    const theme = setting === "dark" || (setting === "auto" && this.systemDark.matches) ? "dark" : "light";
    this.root.dataset.theme = theme;
    this.player?.setAttribute("theme", theme);
    this.root.querySelector('bible-sdk-share[part="share"]')?.setAttribute("theme", theme);
    for (const el of this.root.querySelectorAll("[data-yv-sdk]")) el.setAttribute("data-yv-theme", theme);
    for (const el of this.root.querySelectorAll(".api-bible")) el.setAttribute("data-color-mode", theme);
  }

  /** "heading" (default), "citation", "quote", or "none". */
  get referenceLayout(): ReferenceLayout {
    const value = this.getAttribute("reference") as ReferenceLayout | null;
    return value && LAYOUTS.includes(value) ? value : "heading";
  }

  /** Reuse the display even if the layout changes while waiting for fonts. */
  private relayout(): void {
    this.view?.root.send("relayout");
    if (!this.loaded || this.view?.root.model()?.phase !== "ready") return;
    this.releaseNote();
    const player = this.player;
    for (const child of Array.from(this.root.childNodes)) if (child !== player) child.remove();
    this.root.append(...this.compose(this.loaded.display, this.loaded.passageId, this.loaded.provider.id));
    this.localizeDisplay(this.root);
    this.applyTheme();
  }

  protected localize(): void {
    if (this.player) this.player.messages = this.messages;
    const loader = this.root.querySelector(".scripture-loading");
    loader?.setAttribute("aria-label", this.ui.messages["passage.loading"]);
    const alert = this.root.querySelector(':scope > [part="error"]');
    const phase = this.view?.root.model()?.phase;
    if (alert && phase && phase !== "ready" && phase !== "loading") alert.textContent = this.ui.messages[phase];
    const alternative = this.root.querySelector<HTMLAnchorElement>(":scope > .scripture-alternative > a");
    if (alternative) this.labelAlternative(alternative);
    // The display may already be staged while fonts load. Update it without replacing Scripture or open notes.
    this.localizeDisplay(this.root);
  }

  /** Only touch the SDK layout, including while fonts load. Publisher HTML can reuse these classes. */
  private displayLayout(root: HTMLElement) {
    const stage = root.querySelector(":scope > .scripture-stage") ?? root;
    return stage.querySelector(":scope > .scripture-quote") ?? stage;
  }

  private localizeDisplay(root: HTMLElement) {
    const { messages, locale } = this.ui;
    for (const button of root.querySelectorAll<HTMLElement>(".scripture-note-button[data-reference]")) {
      button.lang = locale;
      button.setAttribute("aria-label", messages["passage.note"].replace("{reference}", () => button.dataset.reference!));
    }
    const layout = this.displayLayout(root);
    const share = layout.querySelector<HTMLElementTagNameMap["bible-sdk-share"]>(":scope > .scripture-citation > bible-sdk-share, :scope > bible-sdk-share");
    if (share) {
      share.lang = locale;
      share.messages = this.messages;
    }
    for (const link of layout.querySelectorAll("a.scripture-verse-link")) link.setAttribute("aria-description", messages["passage.newTab"]);
    layout.querySelector(":scope > .scripture-citation > .scripture-route-link")?.setAttribute("aria-description", messages["passage.newTab"]);
    const credit = layout.querySelector(":scope > .scripture-attribution > .scripture-credit");
    if (!credit) return;
    const edition = credit.querySelector(":scope > .scripture-edition")!;
    const provider = credit.querySelector(":scope > .scripture-provider")!;
    provider.querySelector('a[data-credit="provider"]')?.setAttribute("aria-description", messages["attribution.providerDescription"]);
    for (const key of ["website", "rights", "copyright"] as const) {
      const label = edition.querySelector(`[data-credit="${key}"]`);
      if (label) (label.querySelector("a") ?? label).textContent = messages[`attribution.${key}`];
    }
    const template = edition.hasAttribute("data-notice") ? `{translation} ${messages["attribution.provider"]}` : messages["attribution.via"];
    credit.replaceChildren(...template.split(/(\{translation\}|\{provider\})/).map(part =>
      part === "{translation}" ? edition : part === "{provider}" ? provider : part));
  }

  /** Builds the passage, its reference and version in the chosen layout, and its attribution. */
  private compose(display: PassageDisplay, passageId: string, providerId: string): HTMLElement[] {
    const doc = this.ownerDocument;
    const parsed = tryParsePassage(passageId);
    const reference = display.reference?.trim() || (parsed.ok ? formatPassageForDisplay(parsed.value) : passageId);
    const layout = snapshot(el => BrowserHost.mountEffect(PassageLayout, {
      layout: this.referenceLayout, reference, version: display.version.abbreviation,
      credit: !!display.credit, warning: display.credit?.warning ?? "",
    }, el, { head: false }));
    const scripture = layout.querySelector("section")!;
    const citation = layout.querySelector(".scripture-citation");
    const attribution = layout.querySelector(".scripture-attribution")!;
    if (display.version.language) scripture.lang = display.version.language;
    for (const [name, value] of Object.entries(display.containerAttributes ?? {})) scripture.setAttribute(name, value);
    // "ltr" or "rtl" overrides the passage's own direction, like the React SDK's scriptureDirection.
    const direction = this.getAttribute("direction");
    scripture.setAttribute("dir", direction === "ltr" || direction === "rtl" ? direction : display.direction ?? "auto");
    scripture.innerHTML = display.html;
    if (this.hasAttribute("verse-links")) linkVerseNumbers(scripture, passageId, providerId);
    this.wireNotes(scripture);

    // The citation carries the reference and version; the layout only moves it.
    if (citation) {
      if (display.yvpBibleVersion) citation.setAttribute("data-yv-sdk", "");
      if (display.reference) citation.querySelector("bdi")!.lang = scripture.lang || display.version.language || "";
      this.updateTitleLink(citation, parsed);
    }
    if (parsed.ok && isSingleChapter(parsed.value) && this.hasAttribute("share")) {
      defineShare();
      const share = doc.createElement(BIBLE_SDK_SHARE_TAG);
      share.setAttribute("part", "share");
      share.setAttribute("passage-id", parsed.value.canonical);
      if (citation) {
        share.setAttribute("compact", "");
        citation.append(share);
      } else layout.append(share);
    }

    // SDK display policy keeps attribution visible; exact legal duties vary by edition.
    if (display.yvpBibleVersion) attribution.setAttribute("data-yv-sdk", "");
    if (display.credit) {
      const edition = attribution.querySelector(".scripture-edition")!;
      const provider = attribution.querySelector(".scripture-provider")!;
      edition.toggleAttribute("data-notice", !display.credit.inline);
      edition.innerHTML = display.credit.editionHtml;
      provider.innerHTML = display.credit.providerHtml;
      // A provider may reuse SDK markup with its own description. Decide ownership before localization.
      provider.querySelectorAll('a[data-credit="provider"][aria-description]').forEach(link => link.removeAttribute("data-credit"));
    } else {
      const attributionText = attribution.querySelector("bdi")!;
      if (display.attributionHtml !== undefined) attributionText.innerHTML = display.attributionHtml;
      else attributionText.textContent = display.attribution;
    }

    if (this.player) attribution.append(this.player[audioCredit]);
    return this.referenceLayout === "quote" ? [layout] : Array.from(layout.children) as HTMLElement[];
  }

  private showLoading(): void {
    this.view?.root.send("loading");
    this.setAttribute("aria-busy", "true");
    const loading = this.ownerDocument.createElement("div");
    loading.className = "scripture-loading";
    loading.setAttribute("part", "loader");
    loading.setAttribute("role", "status");
    loading.setAttribute("aria-label", this.ui.messages["passage.loading"]);
    loading.innerHTML = LOADER_SVG;
    this.releaseNote();
    this.root.replaceChildren(loading);
  }

  /** Move only the title, leaving the version, Scripture, open notes and attribution in place. */
  private updateTitleLink(citation: Element, parsed: ReturnType<typeof tryParsePassage>): void {
    const title = citation.querySelector("bdi")!;
    if (parsed.ok && isSingleChapter(parsed.value) && this.getAttribute("reference-link") === "route.bible") {
      const link = this.routeLink(parsed.value, "reference-link");
      link.setAttribute("aria-description", this.ui.messages["passage.newTab"]);
      title.replaceWith(link);
      link.append(title);
      link.insertAdjacentHTML("beforeend", ARROW_SVG);
    } else {
      title.closest("a")?.replaceWith(title);
    }
  }

  /** Opens a passage on route.bible in a new tab. It names no version, so readers keep their own translation. */
  private routeLink(passage: ParsedPassage, part: string): HTMLAnchorElement {
    const link = this.ownerDocument.createElement("a");
    link.className = "scripture-route-link";
    link.setAttribute("part", part);
    link.href = toResolverUrl("https://route.bible", passage);
    link.target = "_blank";
    link.rel = "noreferrer";
    return link;
  }

  /** The valid single-chapter passage that failed to load, offered on route.bible instead. */
  private failed?: ParsedPassage;

  private showError(key: typeof Failure.Type, failed?: ParsedPassage): void {
    this.view?.root.send(key);
    this.failed = failed;
    const alert = this.ownerDocument.createElement("p");
    alert.setAttribute("role", "alert");
    alert.setAttribute("part", "error");
    alert.textContent = this.ui.messages[key];
    this.removeAttribute("aria-busy");
    this.releaseNote();
    this.root.replaceChildren(alert);
    this.showAlternative();
  }

  /** Shows or removes the route.bible alternative under an error. reference-link="none" turns it off. */
  private showAlternative(): void {
    this.root.querySelector(":scope > .scripture-alternative")?.remove();
    if (!this.failed || this.getAttribute("reference-link") === "none" || !this.root.querySelector(':scope > [part="error"]')) return;
    const paragraph = this.ownerDocument.createElement("p");
    paragraph.className = "scripture-alternative";
    const link = this.routeLink(this.failed, "error-link");
    this.labelAlternative(link);
    paragraph.append(link);
    this.root.append(paragraph);
  }

  /** Relabels the alternative in place, so a locale change keeps its focus. */
  private labelAlternative(link: HTMLAnchorElement): void {
    const { messages } = this.ui;
    // grab-bcv formats English book names.
    const reference = this.ownerDocument.createElement("bdi");
    reference.lang = "en";
    reference.textContent = formatPassageForDisplay(this.failed!);
    link.replaceChildren(...messages["passage.open"].split(/(\{reference\})/).map(part => part === "{reference}" ? reference : part));
    link.insertAdjacentHTML("beforeend", ARROW_SVG);
    link.setAttribute("aria-description", messages["passage.newTab"]);
  }

  private readonly load = Effect.fn("scripture.passage.load")(function*(this: ScripturePassage, generation: number) {
    this.loaded = null;
    const passageId = this.getAttribute("passage-id")?.trim();
    if (!passageId) {
      this.showError("passage.missing");
      return;
    }

    if (!this.root.querySelector(":scope > .scripture-loading")) this.showLoading();
    // Cached passages resolve before the loader paints; those swap in without a grow.
    let loaderPainted = false;

    const { provider, versionId, audioConflict } = yield* componentEdition(this, this.providerOverride);
    yield* providerCache(provider).onClear(() => {
      if (generation !== this.generation) return;
      this.generation += 1;
      this.cancelLoad?.();
      this.cancelAnimation?.();
      this.loaded = null;
      this.root.style.minHeight = `${this.root.getBoundingClientRect().height}px`;
      this.showError("passage.cleared");
    });
    // Subscribe before yielding so a same-turn purge cancels queued work too.
    // Keep same-turn attribute changes coalesced before requesting content.
    yield* Effect.promise(() => new Promise<void>((resolve) => queueMicrotask(resolve)));
    if (!this.isConnected || generation !== this.generation) return;
    yield* nextFrame.pipe(Effect.andThen(Effect.sync(() => { loaderPainted = true; })), Effect.forkScoped);
    const display = yield* fetchDisplayEffect(provider, versionId, passageId);
    if (!this.isConnected || generation !== this.generation) return;

    // Wait for the Bible CSS and fonts so the text appears styled, at its final height.
    yield* this.installStylesheets(display);
    if (!this.isConnected || generation !== this.generation) return;
    const layoutRevision = this.view!.root.model()!.revision;
    const parts = this.compose(display, passageId, provider.id);

    // Lay the text out unseen first, so the browser fetches the fonts it uses,
    // and swap it in once they arrive. That way the text never shifts.
    const stage = this.ownerDocument.createElement("div");
    stage.className = "scripture-stage";
    stage.setAttribute("aria-hidden", "true");
    stage.append(...parts);
    this.localizeDisplay(stage);
    this.root.append(stage);
    yield* Effect.addFinalizer(() => Effect.sync(() => stage.remove()));
    void stage.offsetHeight;
    yield* Effect.promise(() => this.ownerDocument.fonts.ready).pipe(Effect.timeoutOrElse({ duration: "3 seconds", orElse: () => Effect.void }));
    if (!this.isConnected || generation !== this.generation) return;
    if (display.cache && display.cache.expiresAt <= (yield* Clock.currentTimeMillis)) {
      return yield* new ScriptureError({ code: "unavailable", message: "The passage expired before it could be displayed. Request a fresh display." });
    }

    const from = this.offsetHeight;
    this.releaseNote();
    if (layoutRevision === this.view!.root.model()!.revision) this.root.replaceChildren(...parts);
    else {
      this.root.replaceChildren(...this.compose(display, passageId, provider.id));
      this.localizeDisplay(this.root);
    }
    this.root.style.minHeight = "";
    this.loaded = { display, passageId, provider, versionId, audioConflict };
    this.view!.root.send("ready");
    if (this.hasAttribute("audio")) this.updateAudio();
    this.applyTheme();
    if (loaderPainted) this.growFrom(from);
    this.removeAttribute("aria-busy");
    this.dispatchEvent(new CustomEvent("scripture-load", { detail: {
      provider: provider.id, bibleVersionId: versionId, passageId, bibleVersion: display.version,
      ...(display.reference ? { reference: display.reference } : {}),
      ...(display.reporting ? { reporting: display.reporting } : {}),
      ...(display.cache ? { cache: { ...display.cache } } : {}),
      ...(display.yvpBibleVersion ? { yvpBibleVersionId: Number(versionId), yvpBibleVersion: display.yvpBibleVersion } : {}),
    } }));
    return display;
  });

  // Keep the purge subscription alive after the load span has ended.
  private readonly keepDisplay = Effect.fnUntraced(function*(this: ScripturePassage, display: PassageDisplay, generation: number) {
    if (!display.cache) return yield* Effect.never;
    for (;;) {
      const remaining = display.cache.expiresAt - (yield* Clock.currentTimeMillis);
      if (remaining <= 0) break;
      yield* Effect.sleep(Math.min(remaining, 86_400_000));
    }
    if (this.isConnected && generation === this.generation) this.refreshExpired();
  });

  /** Resolves once every Bible stylesheet has loaded (or failed, so text still shows). */
  private installStylesheets(display: PassageDisplay) {
    return Effect.forEach(display.stylesheets ?? [], ({ kind, href }) => Effect.suspend(() => {
      // @font-face is ignored inside a shadow root, so fonts always go on the page.
      const target = kind === "font" ? this.ownerDocument.head : this.shadowRoot!;
      const links = target.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]');
      let link = Array.from(links).find((existing) => existing.href === href);
      if (!link) {
        link = this.ownerDocument.createElement("link");
        link.rel = "stylesheet";
        link.href = href;
        target.append(link);
      } else if (link.sheet || link.dataset.scriptureLoaded) {
        return Effect.void;
      }
      const pending = link;
      return waitForEvent(pending, ["load", "error"]).pipe(
        Effect.tap(() => Effect.sync(() => { pending.dataset.scriptureLoaded = ""; })),
        Effect.timeoutOrElse({ duration: "5 seconds", orElse: () => Effect.void }),
      );
    }), { concurrency: "unbounded", discard: true });
  }

  /**
   * Grows from the loader's height to the passage's height after removing the loader.
   * The text fades in with a light blur.
   */
  private growFrom(from: number): void {
    const to = this.offsetHeight;
    const easing = "cubic-bezier(0.23, 1, 0.32, 1)";
    const text = Array.from(this.root.children) as HTMLElement[];
    const element = this;
    this.cancelAnimation = Effect.runCallback(Effect.gen(function*() {
      const animations = yield* Effect.acquireRelease(Effect.sync(() => {
        // Reduced motion keeps the fade and drops the movement and blur.
        if (reducedMotion.matches) return text.map((el) => el.animate({ opacity: [0, 1] }, { duration: 200, easing }));
        const animations: Animation[] = [];
        if (from !== to) {
          element.style.overflow = "hidden";
          animations.push(element.animate({ height: [`${from}px`, `${to}px`] }, { duration: 280, easing }));
        }
        animations.push(...text.map((el) => el.animate({ opacity: [0, 1], filter: ["blur(4px)", "blur(0)"] }, { duration: 280, easing })));
        return animations;
      }), (animations) => Effect.sync(() => {
        for (const animation of animations) animation.cancel();
        element.style.overflow = "";
      }));
      yield* Effect.forEach(animations, (animation) => Effect.tryPromise(() => animation.finished).pipe(Effect.ignore), { concurrency: "unbounded", discard: true });
    }).pipe(Effect.scoped));
  }
}

/** Registers <bible-sdk-passage>, deprecated <bible-sk-passage>, and compatible <si-passage>. */
export function defineScripturePassage(options: ProviderOptions = {}): void {
  defineScriptureAudio(options);
  if (!customElements.get(SCRIPTURE_PASSAGE_TAG)) customElements.define(SCRIPTURE_PASSAGE_TAG, ScripturePassage);
  if (!customElements.get(BIBLE_PASSAGE_TAG)) customElements.define(BIBLE_PASSAGE_TAG, class extends ScripturePassage {});
  if (!customElements.get(BIBLE_SDK_PASSAGE_TAG)) customElements.define(BIBLE_SDK_PASSAGE_TAG, class extends ScripturePassage {});
}

declare global {
  interface HTMLElementTagNameMap {
    "si-passage": ScripturePassage;
    /** @deprecated Use bible-sdk-passage. */
    "bible-sk-passage": ScripturePassage;
    "bible-sdk-passage": ScripturePassage;
  }
}
