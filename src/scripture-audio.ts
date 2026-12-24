import { Effect, Schema as S } from "effect";
import { BrowserHost, Html } from "effect/ui/html";
import { mountView } from "./views";
import { formatPassageForDisplay, tryParsePassage } from "grab-bcv";
import { displayAudio, expiredPermission, getAudio, listRecordings, type AudioUsage, type BibleAudio } from "./audio";
import { providerCache } from "./data-helpers";
import { listen } from "./dom-runtime";
import { LocalizedElement } from "./i18n";
import { componentEdition, providerDefaults, type BibleProvider, type ProviderOptions } from "./providers";

export const BIBLE_SDK_AUDIO_TAG = "bible-sdk-audio";
// The passage places the player's own notice beside the edition credit.
export const audioCredit = Symbol.for("bible-sdk.audio-credit");
export const audioAttributes = ["layout", "skip-buttons", "recording-id", "narrator-picker", "show-narrator", "narrator-name"];

// Hugeicons Free (MIT): Play, Pause, GoBackward15Sec and GoForward15Sec.
const PLAY = "M18.8906 12.846C18.5371 14.189 16.8667 15.138 13.5257 17.0361C10.296 18.8709 8.6812 19.7884 7.37983 19.4196C6.8418 19.2671 6.35159 18.9776 5.95624 18.5787C5 17.6139 5 15.7426 5 12C5 8.2574 5 6.3861 5.95624 5.42132C6.35159 5.02245 6.8418 4.73288 7.37983 4.58042C8.6812 4.21165 10.296 5.12907 13.5257 6.96393C16.8667 8.86197 18.5371 9.811 18.8906 11.154C19.0365 11.7084 19.0365 12.2916 18.8906 12.846Z";
const PAUSE = "M4 7C4 5.58579 4 4.87868 4.43934 4.43934C4.87868 4 5.58579 4 7 4C8.41421 4 9.12132 4 9.56066 4.43934C10 4.87868 10 5.58579 10 7V17C10 18.4142 10 19.1213 9.56066 19.5607C9.12132 20 8.41421 20 7 20C5.58579 20 4.87868 20 4.43934 19.5607C4 19.1213 4 18.4142 4 17V7ZM14 7C14 5.58579 14 4.87868 14.4393 4.43934C14.8787 4 15.5858 4 17 4C18.4142 4 19.1213 4 19.5607 4.43934C20 4.87868 20 5.58579 20 7V17C20 18.4142 20 19.1213 19.5607 19.5607C19.1213 20 18.4142 20 17 20C15.5858 20 14.8787 20 14.4393 19.5607C14 19.1213 14 18.4142 14 17V7Z";
// Hugeicons Free: Refresh01 and MinusSign.
const RETRY = "M20.4879 15C19.2524 18.4956 15.9187 21 12 21C7.02943 21 3 16.9706 3 12C3 7.02943 7.02943 3 12 3C15.7292 3 18.9286 5.26806 20.2941 8.5M15 9H18C19.4142 9 20.1213 9 20.5607 8.56066C21 8.12132 21 7.41421 21 6V3";
const UNAVAILABLE = "M20 12L4 12";
// Mirror the arrow, never the digits.
const SKIP = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M12 5L10.8961 3.45459C10.4851 2.87911 10.2795 2.59137 10.4093 2.32411C10.5391 2.05684 10.8689 2.04153 11.5286 2.01092C11.6848 2.00367 11.842 2 12 2C17.5228 2 22 6.47715 22 12C22 17.5228 17.5228 22 12 22C6.47715 22 2 17.5228 2 12C2 8.72836 3.57111 5.82368 6 3.99927"/>
  <path d="M8 10.9997C8.528 10.5797 9.008 9.8871 9.308 10.0157C9.608 10.1442 9.512 10.5677 9.512 11.2277C9.512 11.8877 9.512 14.6804 9.512 16.0037M16 10H13.3595C13.1212 10 12.916 10.1682 12.8692 10.4019L12.504 12.504C13.14 12.24 13.4607 12.1429 14.1766 12.1429C15.2126 12.1429 16.104 12.78 16.002 14.1C16.02 15.66 14.76 16.02 14.1766 16C13.5931 15.98 12.66 16.2 12.5 15"/>
</svg>`;

// Hugeicons Free: Headphones and ArrowDown01.
const HEADPHONES = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M20.0849 17C20.5849 15.5 21 13.4368 21 12C21 7.02944 16.9706 3 12 3C7.02944 3 3 7.02944 3 12C3 13.4368 3.41512 15.5 3.91512 17"/>
  <path d="M8.97651 19.6043L7.23857 14.6127C7.05341 14.1466 6.4617 13.9131 5.97493 14.0297C4.46441 14.5333 3.6462 16.1718 4.14742 17.6895L4.58543 19.0158C5.08664 20.5334 6.71747 21.3555 8.22799 20.8519C8.68896 20.6556 9.10449 20.0897 8.97651 19.6043Z"/>
  <path d="M15.0235 19.6043L16.7614 14.6127C16.9466 14.1466 17.5383 13.9131 18.0251 14.0297C19.5356 14.5333 20.3538 16.1718 19.8526 17.6895L19.4146 19.0158C18.9134 20.5334 17.2825 21.3555 15.772 20.8519C15.311 20.6556 14.8955 20.0897 15.0235 19.6043Z"/>
</svg>`;
const CHEVRON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 9.00005C18 9.00005 13.5811 15 12 15C10.4188 15 6 9 6 9"/></svg>`;

const styles = `
:host { display:block; color-scheme:inherit; }
:host([theme=dark]) { color-scheme:dark; }
:host([theme=light]) { color-scheme:light; }
:host([theme=auto]) { color-scheme:light dark; }
[hidden] { display:none !important; }
.root {
  --ink:var(--bible-sdk-audio-color,var(--scripture-audio-color,light-dark(#20211f,#f1f1ef)));
  --surface:var(--bible-sdk-audio-background,var(--scripture-audio-background));
  --sheet:var(--surface,light-dark(#fff,#282928));
  --sub:var(--bible-sdk-audio-muted,var(--scripture-audio-muted,light-dark(#61625e,#bdbeba)));
  --face:var(--bible-sdk-audio-face,var(--scripture-audio-face,var(--accent)));
  --glyph:light-dark(#fff,#282928);
  --button-size:var(--bible-sdk-audio-button-size,var(--scripture-audio-button-size));
  --padding:var(--bible-sdk-audio-padding,var(--scripture-audio-padding));
  --radius:var(--bible-sdk-audio-radius,var(--scripture-audio-radius));
  --stroke-width:.5px;
  --stroke:0 0 0 var(--stroke-width) var(--bible-sdk-audio-stroke,var(--scripture-audio-stroke,light-dark(rgb(0 0 0 / 10%),rgb(255 255 255 / 10%))));
  --accent:var(--bible-sdk-audio-accent,var(--scripture-audio-accent,var(--ink)));
  --track:var(--bible-sdk-audio-track,var(--scripture-audio-track,color-mix(in srgb,var(--ink) 16%,transparent)));
  display:grid; gap:.5rem; padding:var(--padding,calc(.75rem + 1px) min(5%, .875rem + 1px)); background:var(--sheet); color:var(--ink);
  box-shadow:var(--stroke); border-radius:var(--radius,14px);
  font: .9375rem/1.3 var(--bible-sdk-audio-font-family,var(--scripture-audio-font-family,var(--yv-font-sans,system-ui,sans-serif))); text-transform:none; overflow-wrap:anywhere;
}
@supports (color:contrast-color(red)) { .root { --glyph:contrast-color(var(--face)); } }
@media (max-resolution:1dppx) { .root { --stroke-width:1px; } }
.top, .seek, .identity, button { display:flex; align-items:center; gap:.5rem; min-width:0; }
.top { flex-wrap:wrap; }
.identity { max-width:100%; }
button, select { font:inherit; color:inherit; background:none; border:0; padding:0; cursor:pointer; }
button:disabled, input:disabled, select:disabled { cursor:default; }
.picker:has(select:disabled), .seek:has(input:disabled), .toggle:disabled:not(.loading) svg { opacity:.5; }
[role=status] { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
button:focus-visible, select:focus-visible, input:focus-visible, .voices:has(:focus-visible) { outline:2px solid var(--accent); outline-offset:3px; }
button:enabled:active svg { transform:scale(.96); }
button { border-radius:2rem; }
.toggle { gap:.65rem; text-align:start; font-weight:600; }
.toggle > span { min-width:0; }
svg { flex:none; width:var(--button-size,2.75rem); height:auto; color:var(--accent); }
.progress { transform:rotate(-90deg); transform-origin:center; }
.loading .progress { stroke-dasharray:30 70; animation:spin .85s linear infinite; }
.loading:disabled svg { transform:scale(.65); }
.loading:disabled circle { r:20.5px; stroke-width:3; }
.loading:disabled :is(circle:last-of-type, path) { visibility:hidden; }
.toggle .outline { stroke:var(--bible-sdk-audio-glyph,var(--scripture-audio-glyph,var(--glyph))); stroke-width:2; stroke-linecap:round; fill:none; }
@keyframes spin { to { transform:rotate(270deg); } }
@media (prefers-reduced-motion:reduce) { .loading .progress { animation:none; } }
.badge, select, .skip { font-size:.78rem; font-weight:500; padding:.25rem .4rem; border-radius:2rem; }
.badge { font-size:.7rem; padding:.1rem .42rem; display:inline-block; color:var(--sub); background:color-mix(in srgb,var(--ink) 7%,transparent); }
@media (hover:hover) { .skip:enabled:hover { background:color-mix(in srgb,var(--ink) 7%,transparent); } }
.picker { position:relative; max-width:100%; border-radius:2rem; background:color-mix(in srgb,var(--ink) 6%,transparent); }
.voices { flex:none; display:flex; align-items:center; justify-content:center; width:2.5rem; height:2rem; margin-inline-start:.5rem; }
.voices::before { content:""; position:absolute; inset-inline-start:-.5rem; height:1rem; border-inline-start:1px solid color-mix(in srgb,var(--ink) 18%,transparent); }
.voices:has([hidden]) { display:none; }
.voices:has(.voice:empty) { visibility:hidden; }
.voices svg { width:1.125rem; color:inherit; pointer-events:none; }
.voices svg:last-child { width:.75rem; }
/* The native menu owns focus and typeahead, but its longest option never sizes the player. */
.voice { position:absolute; inset:0; width:100%; height:100%; opacity:0; color:CanvasText; background:Canvas; }
.playback { display:flex; align-items:center; flex-wrap:wrap; justify-content:flex-end; max-width:100%; margin-inline-start:auto; }
.playback .picker { margin-inline-start:.25rem; }
.speed { appearance:none; line-height:normal; padding-inline:calc(.625rem + 1px) calc(1.625rem + 1px); max-width:100%; min-height:1.875rem; text-align:center; font-variant-numeric:tabular-nums; }
.speed + svg { position:absolute; inset-inline-end:.5rem; top:50%; transform:translateY(-50%); width:1rem; color:inherit; pointer-events:none; }
@media (forced-colors:active) {
  :host(:not([layout=inline])) .root, .picker { outline:1px solid CanvasText; }
  :is(button, select, input):focus-visible, .voices:has(:focus-visible) { outline-color:Highlight; }
  .speed { appearance:auto; padding-inline:.5rem; }
  .speed + svg { display:none; }
  .seek input { forced-color-adjust:none; --track:GrayText; --accent:CanvasText; }
  .toggle svg { --track:GrayText; --accent:CanvasText; --face:ButtonText; --bible-sdk-audio-glyph:ButtonFace; }
}
.skip { width:2.25rem; height:2.25rem; padding:0; justify-content:center; }
.skip svg { width:1.5rem; color:inherit; }
.forward path:first-child { transform-origin:center; transform:scaleX(-1); }
.skip:disabled { opacity:.5; }
small, .seek { color:var(--sub); font-size:.8125rem; font-weight:400; }
small { display:block; white-space:pre-wrap; }
.credit { line-height:1.5; max-width:100%; }
small:empty { display:none; }
.seek { font-size:.75rem; font-variant-numeric:tabular-nums; direction:ltr; }
.seek:has(+ .credit:empty) { margin-block-end:-.25rem; }
.credit a { color:inherit; text-underline-offset:.2em; }
@media (hover:hover) and (pointer:fine) { .credit a:not(:hover):not(:focus-visible) { text-decoration:none; } }
:host([data-permission-blocked]) :is(.seek,.playback) { display:none; }
input { flex:1; min-width:0; margin:0; height:1.4rem; cursor:pointer; accent-color:var(--accent); background:transparent; appearance:none; }
input::-webkit-slider-runnable-track { height:4px; border-radius:4px; background:linear-gradient(to right,var(--accent) var(--pct),var(--track) var(--pct)); }
input::-webkit-slider-thumb { appearance:none; width:12px; height:12px; margin-top:-4px; border-radius:50%; background:var(--accent); }
input::-moz-range-track { height:4px; border-radius:4px; background:var(--track); }
input::-moz-range-progress { height:4px; background:var(--accent); }
input::-moz-range-thumb { background:var(--accent); border:0; }
:host(:not([layout=inline])) .root { container:audio / inline-size; }
@container audio (width < 21rem) {
  .top:has(.skip:not([hidden])) { justify-content:center; }
  .playback:has(.skip:not([hidden])) { width:100%; justify-content:center; gap:.5rem; }
  .credit { text-wrap:balance; }
}
@container audio (width < 14rem) {
  .top { justify-content:center; }
  .playback, .playback .picker { margin:0; }
  .speed { padding-inline:.5rem 1.375rem; }
  .speed + svg { inset-inline-end:.25rem; }
}
@container audio (width < 12rem) {
  .toggle { justify-content:center; gap:.375rem; font-size:.875rem; }
  .toggle svg { width:var(--button-size,2.25rem); }
  .identity { width:100%; justify-content:center; }
  .playback { justify-content:center; }
}
@container audio (width < 10rem) {
  .identity { flex-wrap:wrap; }
  .voices { margin-inline-start:0; }
  .voices::before { display:none; }
  .playback:has(.skip:not([hidden])) { column-gap:0; }
}
:host([layout=inline]) { display:inline-block; vertical-align:middle; max-width:100%; }
:host([layout=inline]) .root { display:flex; align-items:center; flex-wrap:wrap; gap:.5rem 1rem; padding:0; box-shadow:none; background:none; color:inherit; font-size:.8125rem; }
:host([layout=inline]) .top { color:var(--ink); }
:host([layout=inline]) .toggle { flex:auto; gap:.3rem; padding:var(--padding,.125rem .6rem .125rem .15rem); font-weight:500; background:var(--surface,light-dark(#efefeb,#353734)); border-radius:var(--radius,2rem); }
:host([layout=inline]) .toggle svg { width:var(--button-size,1.35rem); }
:host([layout=inline]) .toggle:not(.loading:disabled) circle[stroke] { r:20.75px; stroke-width:2.25; }
:host([layout=inline]) .toggle circle:last-of-type { r:16.25px; }
:host([layout=inline]) .toggle > span:has(#narrator:empty):has(.requested:empty) { text-box:trim-both cap alphabetic; }
:host([layout=inline]) .toggle:has(small:not(:empty)) { gap:.45rem; padding:var(--padding,.375rem .875rem .375rem .375rem); }
:host([layout=inline]) #narrator:not(:empty) { display:inline-block; max-width:100%; line-height:1.55; unicode-bidi:isolate; }
:host([layout=inline]) .requested:empty + #narrator:not(:empty)::before { content:"·"; margin-inline:.4rem; }
:host([layout=inline]) .badge { font-size:inherit; padding:0; background:none; }
:host([layout=inline]) .badge::before { content:"· "; }
:host([layout=inline]) .seek, :host([layout=inline]) .playback { display:none; }
:host([layout=inline]) .identity:has(.voice:not([hidden])) { align-items:stretch; gap:0; box-sizing:border-box; background:var(--surface,light-dark(#efefeb,#353734)); border-radius:var(--radius,2rem); box-shadow:var(--stroke); }
:host([layout=inline]) .identity:has(.voice:not([hidden])) .toggle { background:none; padding:var(--padding,.375rem .875rem .375rem .25rem); gap:.375rem; border-start-end-radius:0; border-end-end-radius:0; }
:host([layout=inline]) .voices { margin:0; width:2.75rem; min-height:2.125rem; background:transparent; border-radius:inherit; border-start-start-radius:0; border-end-start-radius:0; }
:host([layout=inline]) .voices::before { height:.875rem; inset-inline-start:0; }
@media (hover:hover) {
  :host .voices:has(.voice:enabled):hover,
  :host([layout=inline]) .identity:has(.voice:not([hidden])) .toggle:enabled:hover { background:color-mix(in srgb,var(--ink) 12%,transparent); }
}
`;

function reference(id: string) {
  const parsed = tryParsePassage(id);
  return parsed.ok ? formatPassageForDisplay(parsed.value) : id;
}

function time(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

let active: HTMLAudioElement | undefined;

const Action = S.Literals(["toggle", "back", "forward"]);
const Phase = S.Literals(["loading", "ready", "retry", "unavailable"]);
const Clock = S.Struct({ percent: S.Number, playing: S.Boolean });
const Playback = S.Struct({ phase: Phase, clock: Clock });
const Intent = S.Union([Action, Phase, Clock]);
const initialClock = { percent: 0, playing: false };
const Controls = Html.component({ name: "Controls", model: Playback, message: Intent, events: Action }).make({
  init: () => ({ phase: "loading" as const, clock: initialClock }),
  update: ($, action) => {
    if (typeof action !== "string") return $.evolve({ clock: action });
    if (action === "toggle" || action === "back" || action === "forward") {
      return $.model.phase === "ready" || (action === "toggle" && $.model.phase === "retry") ? $.emit(action) : $.model;
    }
    return { phase: action, clock: initialClock };
  },
  view: (h, { phase, clock }) => {
    const failed = phase === "retry" || phase === "unavailable";
    const circle = { cx: "22", cy: "22", r: "21", fill: "none", "stroke-width": "1.5" };
    return h.svg.attrs({ viewBox: "0 0 44 44", "aria-hidden": "true" }).children(
      h.circle.attrs({ ...circle, stroke: "var(--track)" }),
      h.circle.class("progress").attrs({ ...circle, stroke: "currentColor", pathLength: "100", "stroke-dasharray": `${clock.percent} 100` }),
      h.circle.attrs({ cx: "22", cy: "22", r: "18", fill: "var(--face)" }),
      h.path.class(failed ? "outline" : "").attrs({
        fill: "var(--bible-sdk-audio-glyph,var(--scripture-audio-glyph,var(--glyph)))",
        d: phase === "retry" ? RETRY : phase === "unavailable" ? UNAVAILABLE : clock.playing ? PAUSE : PLAY,
        // The triangle carries more weight on the left than the symmetric pause bars.
        transform: clock.playing || failed ? "translate(10 10)" : "translate(11.25 10)",
      }),
    );
  },
});

export class ScriptureAudio extends LocalizedElement {
  static observedAttributes = ["provider", "bible-version-id", "yvp-public-app-key", "yvp-api-host", "yvp-bible-version-id", "passage-id", ...audioAttributes];
  private override?: BibleProvider;
  get bibleProvider() { return this.override; }
  set bibleProvider(value: BibleProvider | undefined) {
    this.override = value;
    if (this.isConnected) this.load();
  }

  private readonly shadow = this.attachShadow({ mode: "open" });
  readonly [audioCredit]: HTMLElement;
  private readonly toggle: HTMLButtonElement;
  private readonly seek: HTMLInputElement;
  private readonly voice: HTMLSelectElement;
  private readonly speed: HTMLSelectElement;
  private media?: HTMLAudioElement;
  private recording?: BibleAudio;
  private usage?: AudioUsage;
  private generation = 0;
  private cancel?: () => void;
  private stopWatching?: () => void;
  private cancelVoices?: () => void;
  private catalog?: ReturnType<typeof listRecordings>;
  private seekTarget?: { position: number; at: number };
  private boundary?: number;
  private controls?: ReturnType<ScriptureAudio["mountControls"]>;
  private get state() { return this.controls?.root.model()?.phase ?? "loading"; }

  constructor() {
    super();
    if (Object.hasOwn(this, "bibleProvider")) {
      this.override = this.bibleProvider;
      Reflect.deleteProperty(this, "bibleProvider");
    }
    this.shadow.innerHTML = `<style>${styles}</style><div class="root" role="group" part="player">
      <div class="top">
        <div class="identity">
          <button type="button" class="toggle" part="toggle" disabled aria-describedby="narrator">
            <span class="indicator" style="display:contents"></span>
            <span><span class="name" part="title"></span> <span class="badge" part="badge"></span><small class="requested"></small><small id="narrator" part="narrator"></small></span>
          </button>
          <span class="picker voices" part="voice">${HEADPHONES}<select class="voice"></select>${CHEVRON}</span>
        </div>
        <div class="playback">
          <button type="button" class="skip" part="backward">${SKIP}</button>
          <button type="button" class="skip forward" part="forward">${SKIP}</button>
          <span class="picker" dir="ltr"><select class="speed" part="speed">${[.5,.75,1,1.25,1.5,1.75,2].map(rate => `<option value="${rate}">${rate}×</option>`).join("")}</select>${CHEVRON}</span>
        </div>
      </div>
      <div class="seek" part="timeline"><span></span><input part="seek" type="range" min="0" step="0.1"><span></span></div>
      <small class="credit" part="audio-credit" dir="auto" data-scripture-inline-ignore></small>
    </div><span role="status"></span>`;
    this[audioCredit] = this.shadow.querySelector(".credit")!;
    this.toggle = this.shadow.querySelector("button")!;
    this.seek = this.shadow.querySelector("input")!;
    this.voice = this.shadow.querySelector(".voice")!;
    this.speed = this.shadow.querySelector(".speed")!;
    this.speed.value = "1";
    this.seek.oninput = () => this.jump(this.seek.valueAsNumber);
    this.toggle.onclick = () => this.controls?.root.send("toggle");
    this.shadow.querySelectorAll<HTMLButtonElement>(".skip").forEach((button, i) => {
      button.onclick = () => this.controls?.root.send(i ? "forward" : "back");
    });
    for (const picker of [this.voice, this.speed]) {
      picker.onkeydown = event => {
        if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        if (!["Enter", " ", "ArrowDown", "ArrowUp"].includes(event.key) || !picker.showPicker || picker.disabled) return;
        if (CSS.supports("selector(:open)") && picker.matches(":open")) return;
        try {
          picker.showPicker();
          event.preventDefault();
        } catch (error) {
          // In a cross-origin frame the browser can allow native opening but forbid showPicker().
          if (!(error instanceof DOMException)) throw error;
        }
      };
    }
    this.speed.onchange = () => { if (this.media) this.media.playbackRate = Number(this.speed.value); };
    this.voice.onchange = () => this.load(this.voice.value);
  }

  private mountControls() {
    return mountView(BrowserHost.mountEffect(Controls, {}, this.toggle.querySelector(".indicator")!, {
      head: false, onEmit: action => this.control(action),
    }));
  }

  connectedCallback() {
    this.controls = this.mountControls();
    this.toggle.querySelector(".progress")!.setAttribute("part", "progress");
    this.bindLocale();
    this.load();
  }

  private control(action: typeof Action.Type) {
    if (action !== "toggle") return this.jump(this.seek.valueAsNumber + (action === "forward" ? 15 : -15));
    if (this.state === "retry") return this.load(this.voice.value || undefined);
    const media = this.media;
    if (!media) return;
    if (!media.paused) return media.pause();
    if (!this.checkAccess()) return;
    if (media.currentTime < this.start || media.currentTime >= this.end) {
      if (!this.seekTo(this.start)) return;
    }
    this.activate(media);
    void media.play().catch(error => {
      if (this.media === media && error.name !== "AbortError") this.fail("retry");
    });
  }

  private activate(media: HTMLAudioElement) {
    if (active !== media) active?.pause();
    active = media;
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.generation++;
    this.stopWatching?.();
    this.cancel?.();
    this.release();
    this[audioCredit].remove();
    this.controls?.close();
    this.controls = undefined;
  }

  attributeChangedCallback(name: string, previous: string | null, value: string | null) {
    if (!this.isConnected || !this.controls || previous === value) return;
    if (!audioAttributes.includes(name) || name === "recording-id") return this.load();
    if (name === "narrator-picker" && value !== null && (!this.voice.options.length || this.hasAttribute("data-permission-blocked"))) {
      if (!this.recording || !this.catalog) return this.load();
      const { recordingId } = this.recording;
      this.cancelVoices?.();
      this.cancelVoices = Effect.runCallback(this.catalog.pipe(
        Effect.tap(rows => Effect.sync(() => this.setVoices(rows, recordingId))),
        Effect.catch(() => Effect.sync(() => console.warn("[Bible SDK] Could not load alternate recordings. Keeping the current voice."))),
      ));
    }
    this.localize();
  }

  private release() {
    this.cancelVoices?.();
    this.catalog = undefined;
    this.seekTarget = undefined;
    window.clearTimeout(this.boundary);
    this.usage = undefined;
    const media = this.media;
    this.media = undefined;
    this.recording = undefined;
    if (!media) return;
    if (active === media) active = undefined;
    media.pause();
    media.removeAttribute("src");
    media.load();
    media.remove();
  }

  private fail(state: "unavailable" | "retry") {
    // A media failure can arrive while the resource scope is waiting for expiry.
    if (this.media) this.cancel?.();
    this.release();
    this.controls?.root.send(state);
    this.localize();
  }

  private block(usage: AudioUsage) {
    const option = Array.from(this.voice.options).find(item => item.value === usage.recordingId);
    if (option) option.disabled = true;
    this.toggleAttribute("data-permission-blocked", !this.hasAttribute("narrator-picker") || !Array.from(this.voice.options).some(item => !item.disabled));
    this.fail("unavailable");
    const event = new CustomEvent("scripture-audio-blocked", { detail: usage, bubbles: true, composed: true, cancelable: true });
    if (this.dispatchEvent(event)) console.warn(`[Bible SDK] ${usage.reason}`);
  }

  private readonly withdraw = () => {
    if (this.usage) this.block({ ...this.usage, status: "unknown", reason: expiredPermission, canPlay: false });
  };

  private readonly checkAccess = () => {
    if (this.usage?.withdrawal?.aborted || (this.usage?.expiresAt !== undefined && Date.now() >= this.usage.expiresAt)) {
      this.withdraw();
      return false;
    }
    return !!this.usage;
  };

  private load(selected?: string) {
    const generation = ++this.generation;
    this.stopWatching?.();
    this.cancel?.();
    this.release();
    this.removeAttribute("data-permission-blocked");
    this.controls?.root.send("loading");
    if (!selected) this.voice.replaceChildren();
    this.localize();
    this.cancel = Effect.runCallback(this.resolve(generation, selected).pipe(
      Effect.flatMap(usage => usage ? this.keepAccess(usage) : Effect.void),
      Effect.catch(error => Effect.sync(() => {
        if (generation === this.generation) this.fail(["unavailable", "unsupported", "invalid_reference"].includes(error.code) ? "unavailable" : "retry");
      })),
      Effect.scoped,
    ));
  }

  private setVoices(rows: readonly { title: string; recordingId: string }[], selected?: string | null) {
    this.voice.replaceChildren(...rows.map(row => {
      const option = this.ownerDocument.createElement("option");
      option.textContent = row.title;
      option.value = row.recordingId;
      return option;
    }));
    if (selected) this.voice.value = selected;
    this.localize();
  }

  private readonly resolve = Effect.fn("scripture.audio.load")(function*(this: ScriptureAudio, generation: number, selected?: string) {
    const { provider, versionId, audioConflict } = yield* componentEdition(this, this.override);
    if (audioConflict) return this.fail("unavailable");
    // A failed stream releases its media, but its retry action still belongs to this provider.
    this.stopWatching = Effect.runCallback(providerCache(provider).onClear(() => {
      if (generation !== this.generation) return;
      this.generation++;
      this.stopWatching?.();
      this.cancel?.();
      this.voice.replaceChildren();
      this.fail("unavailable");
    }).pipe(Effect.andThen(Effect.never), Effect.scoped));
    yield* Effect.yieldNow;
    const source = { id: provider.id, defaultVersionId: provider.defaultVersionId, audio: displayAudio(provider) };
    const ref = { versionId, passageId: this.getAttribute("passage-id")?.trim() ?? "" };
    this.catalog = listRecordings(source, ref);
    let recordingId = selected ?? this.getAttribute("recording-id");
    if (!selected && (!recordingId || this.hasAttribute("narrator-picker"))) {
      const rows = yield* this.catalog;
      this.setVoices(rows, recordingId);
      recordingId ??= rows[0]?.recordingId;
    }
    if (!recordingId) return this.fail("unavailable");
    const audio = yield* getAudio(source, { ...ref, recordingId });
    const { usage } = audio;
    if (!usage.canPlay) return this.block(usage);
    const media = this.ownerDocument.createElement("audio");
    const stream = audio.delivery.kind === "stream" && audio.delivery.sources.find(s => media.canPlayType(s.format === "mp3" ? "audio/mpeg" : "application/vnd.apple.mpegurl"));
    if (!stream) return this.fail("unavailable");
    this.usage = usage;
    if (usage.expiresAt !== undefined) {
      yield* listen(this.ownerDocument, "visibilitychange", this.checkAccess);
      yield* listen(this.ownerDocument.defaultView!, "pageshow", this.checkAccess);
    }
    if (usage.withdrawal) yield* listen(usage.withdrawal, "abort", () => {
      if (this.usage === usage) this.withdraw();
    }, { once: true });
    if (!this.checkAccess()) return;
    this.recording = audio;
    this.media = media;
    // A click may arrive before metadata. Keep the gesture, but never play the lead-in aloud.
    media.muted = this.start > 0;
    this.shadow.append(media);
    media.preload = "metadata";
    media.defaultPlaybackRate = Number(this.speed.value);
    media.src = stream.url;
    yield* listen(media, "error", () => { if (this.media === media) this.fail("retry"); });
    yield* listen(media, "loadedmetadata", () => {
      if (this.media !== media) return;
      if (!this.validDuration(media)) return this.fail("unavailable");
      if (this.start && !this.seekTo(this.start)) return;
      this.update();
    });
    for (const event of ["play", "pause", "timeupdate", "durationchange", "ratechange", "seeked", "playing", "waiting", "ended"]) {
      yield* listen(media, event, () => {
        if (this.media !== media || !this.checkAccess()) return;
        if (event === "durationchange" && !this.validDuration(media)) return this.fail("unavailable");
        if (audio.scope.kind === "clip" && !media.seeking && (event === "seeked" || event === "playing" || (event === "timeupdate" && !media.paused))) {
          if (!this.verifyPosition(media)) return;
        }
        if (event === "play" && !media.paused) this.activate(media);
        if (event === "play" || event === "pause" || event === "waiting" || event === "playing") this.localize();
        else this.update();
      });
    }
    this.controls?.root.send("ready");
    this.localize();
    // Listeners must not be able to change the player's deadline or clip bounds.
    const detail = { ...audio, usage: { ...usage }, scope: { ...audio.scope } };
    this.dispatchEvent(new CustomEvent("scripture-audio-load", { detail, bubbles: true, composed: true }));
    return usage;
  });

  private readonly keepAccess = Effect.fnUntraced(function*(this: ScriptureAudio, usage: AudioUsage) {
    if (usage.expiresAt === undefined) return yield* Effect.never;
    while (this.usage === usage && this.checkAccess()) {
      yield* Effect.sleep(Math.min(usage.expiresAt - Date.now(), 2_147_483_647));
    }
  });

  private get start() {
    const scope = this.recording?.scope;
    return scope?.kind === "clip" ? scope.startMs / 1000 : 0;
  }

  private get end() {
    const scope = this.recording?.scope;
    const duration = this.media?.duration || (this.recording?.durationMs ?? Infinity) / 1000;
    return scope?.kind === "clip" && scope.endMs !== null ? Math.min(duration, scope.endMs / 1000) : duration;
  }

  private validDuration(media: HTMLAudioElement) {
    const scope = this.recording?.scope;
    return Number.isNaN(media.duration) || (media.duration > this.start &&
      (scope?.kind !== "clip" || scope.endMs === null || media.duration + .001 >= scope.endMs / 1000));
  }

  private seekTo(target: number) {
    const media = this.media!;
    const clip = this.recording?.scope.kind === "clip";
    if (clip) {
      media.muted = true;
      this.seekTarget = { position: target, at: performance.now() };
    }
    media.currentTime = target;
    return !clip || !media.readyState || media.seeking || this.verifyPosition(media);
  }

  private verifyPosition(media: HTMLAudioElement) {
    // A playing media clock can advance between completing a seek and dispatching seeked.
    const target = this.seekTarget;
    const advance = target && !media.paused ? (performance.now() - target.at) * media.playbackRate / 1000 : 0;
    if (media.currentTime < this.start - .001 || (target &&
      (media.currentTime < target.position - .1 || media.currentTime > target.position + advance + .1))) {
      this.fail("unavailable");
      return false;
    }
    this.seekTarget = undefined;
    // A delayed seeked event can arrive after the requested audio has already passed.
    media.muted = media.currentTime >= this.end;
    return true;
  }

  private jump(offset: number) {
    if (!this.media) return;
    if (!this.checkAccess() || !this.seekTo(Math.min(this.end, this.start + Math.max(0, offset)))) return;
    this.update();
  }

  private update() {
    window.clearTimeout(this.boundary);
    const media = this.media;
    const end = this.end;
    const duration = end - this.start;
    if (media && (media.ended || (!media.paused && media.currentTime >= end))) {
      if (this.recording?.scope.kind === "clip") media.muted = true;
      media.pause();
      this.seekTo(this.start);
    } else if (media && !media.paused && this.recording?.scope.kind === "clip" && Number.isFinite(end)) {
      // timeupdate can arrive a quarter second late. Recheck the media clock after stalls and speed changes.
      this.boundary = window.setTimeout(() => this.update(), Math.max(10, (end - media.currentTime) * 1000 / media.playbackRate));
    }
    const elapsed = Math.max(0, (media?.currentTime ?? 0) - this.start);
    const known = Number.isFinite(duration) && duration > 0;
    const percent = known ? elapsed / duration * 100 : 0;
    this.seek.disabled = !known || !media?.readyState;
    this.seek.max = String(known ? duration : 1);
    this.seek.value = String(elapsed);
    this.seek.setAttribute("aria-valuetext", time(elapsed));
    this.seek.style.setProperty("--pct", `${percent}%`);
    this.seek.previousElementSibling!.textContent = time(elapsed);
    this.seek.nextElementSibling!.textContent = known ? time(duration) : "–:––";
    this.controls?.root.send({ percent, playing: media?.paused === false });
    for (const button of this.shadow.querySelectorAll<HTMLButtonElement>(".skip")) button.disabled = this.seek.disabled;
  }

  private placeCredit(notice: string, heading: string) {
    const credit = this[audioCredit];
    const url = this.usage?.copyrightUrl;
    const title = this.usage?.recordingTitle;
    const publisher = title && !heading && notice.includes(title);
    const label = publisher ? title : this.ui.messages["attribution.copyright"];
    const existing = credit.querySelector("a");
    const expected = heading + notice + (url && !publisher ? (heading ? label : ` · ${label}`) : "");
    if (existing?.getAttribute("href") !== url || credit.textContent !== expected) {
      credit.replaceChildren();
      if (heading) {
        // Inline credits can move outside either shadow root, into the host page.
        const name = this.ownerDocument.createElement("strong");
        name.style.cssText = "display:block; font-weight:600; margin-block-end:.25rem";
        name.textContent = heading;
        credit.append(name);
        for (const line of notice.matchAll(/[^\n]*\n|[^\n]+$/g)) {
          const paragraph = this.ownerDocument.createElement("span");
          paragraph.style.display = "block";
          if (line.index) paragraph.style.marginBlockStart = ".5rem";
          paragraph.textContent = line[0];
          credit.append(paragraph);
        }
      } else credit.textContent = notice;
      if (url) {
        const link = this.ownerDocument.createElement("a");
        link.href = url;
        link.textContent = label;
        link.style.color = "inherit";
        if (publisher) {
          const start = notice.indexOf(label);
          credit.replaceChildren(notice.slice(0, start), link, notice.slice(start + label.length));
        } else if (heading) credit.append(link);
        else credit.append(" · ", link);
      }
    }
    if (!this.isConnected || credit.closest(".scripture-attribution")) return;

    const paragraph = notice && this.getAttribute("layout") === "inline" && this.closest("p");
    if (paragraph) {
      if (credit.parentNode === paragraph.parentNode) return;
      credit.style.cssText = `display:block; overflow-wrap:anywhere; white-space:pre-wrap;
        font:.8125rem/1.5 var(--bible-sdk-audio-font-family,var(--scripture-audio-font-family,system-ui,sans-serif));
        color:var(--bible-sdk-audio-muted,var(--scripture-audio-muted,inherit))`;
      paragraph.after(credit);
    } else if (credit.getRootNode() !== this.shadow) {
      credit.removeAttribute("style");
      this.shadow.querySelector(".root")!.append(credit);
    }
  }

  protected localize() {
    const m = this.ui.messages;
    const audio = this.recording;
    const scope = audio?.scope;
    const whole = scope?.kind === "chapter" && scope.passageId !== audio?.requestedPassageId;
    const section = scope?.kind === "section" ? scope : undefined;
    const single = section && section.firstVerseId === section.lastVerseId;
    const requested = audio && (whole || (section && (!single || section.firstVerseId !== audio.requestedPassageId)))
      ? m["audio.requested"].replace("{reference}", () => reference(audio.requestedPassageId)) : "";
    const name = single ? reference(section.firstVerseId)
      : scope?.kind === "section" ? `${reference(scope.firstVerseId)}–${reference(scope.lastVerseId)}`
      : scope ? reference(scope.passageId) : reference(this.getAttribute("passage-id") ?? "");
    const media = this.media;
    const playing = media?.paused === false;
    const loading = this.state === "loading" || (playing && media.readyState < HTMLMediaElement.HAVE_FUTURE_DATA);
    const failed = this.state === "unavailable" || this.state === "retry";
    const action = this.state === "ready" ? m[playing ? "audio.pause" : "audio.play"] : m[`audio.${this.state}`];
    this.toggle.disabled = this.state === "loading" || this.state === "unavailable";
    this.toggle.classList.toggle("loading", loading);
    const status = this.shadow.querySelector('[role="status"]')!;
    const message = loading ? `${m["audio.loading"]} ${name}` : failed ? `${name} · ${action}` : "";
    if (status.textContent !== message) status.textContent = message;
    this.toggle.setAttribute("aria-label", [`${action} ${name}`, whole && m["audio.whole"], requested].filter(Boolean).join(", "));
    this.toggle.querySelector(".name")!.textContent = failed ? message : name;
    const badge = this.toggle.querySelector<HTMLElement>(".badge")!;
    badge.hidden = !whole;
    badge.textContent = whole ? m["audio.whole"] : "";
    this.voice.hidden = this.hasAttribute("data-permission-blocked") || !this.hasAttribute("narrator-picker") || (!this.voice.options.length && this.state !== "loading");
    this.voice.setAttribute("aria-label", m["audio.narrator"]);
    const narrator = this.voice.selectedOptions[0]?.textContent;
    this.voice.title = narrator ? `${m["audio.narrator"]}: ${narrator}` : m["audio.narrator"];
    const label = this.voice.hidden ? this.getAttribute("narrator-name") : null;
    this.toggle.querySelector(".requested")!.textContent = requested;
    this.toggle.querySelector("#narrator")!.textContent = audio && this.voice.hidden ? label ?? (this.hasAttribute("show-narrator") ? audio.title : "") : "";
    this.shadow.querySelector(".root")!.setAttribute("aria-label", m["audio.credit"].replace("{title}", () => [name, audio?.versionId, label ?? audio?.title].filter(Boolean).join(" · ")));
    const source = audio?.provider === "youversion" ? " · YouVersion"
      : audio?.provider === "helloao" && !this[audioCredit].closest(".scripture-attribution") ? " · Free Use Bible API" : "";
    const title = this.usage?.recordingTitle ? `${this.usage.recordingTitle} · ${audio?.title}` : audio?.title;
    const notice = audio?.copyright?.trim() ? audio.copyright : "";
    const recording = audio ? m["audio.credit"].replace("{title}", () => title!) + (notice ? "" : source) : "";
    this.placeCredit(notice || recording, notice.includes("\n") ? recording : "");
    this.speed.disabled = this.state !== "ready";
    this.speed.setAttribute("aria-label", m["audio.speed"]);
    this.seek.setAttribute("aria-label", m["audio.seek"]);
    this.shadow.querySelectorAll<HTMLButtonElement>(".skip").forEach((button, i) => {
      button.hidden = !this.hasAttribute("skip-buttons");
      button.setAttribute("aria-label", m[i ? "audio.forward" : "audio.back"]);
    });
    this.update();
  }
}

export function defineScriptureAudio(options: ProviderOptions = {}) {
  Object.assign(providerDefaults, options);
  if (!customElements.get(BIBLE_SDK_AUDIO_TAG)) customElements.define(BIBLE_SDK_AUDIO_TAG, ScriptureAudio);
}

declare global {
  interface HTMLElementTagNameMap { "bible-sdk-audio": ScriptureAudio; }
}
