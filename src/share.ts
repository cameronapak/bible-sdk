import { Effect, Schema as S } from "effect";
import { BrowserHost, Html } from "effect/ui/html";
import { mountView, snapshot } from "./views";
import { formatPassageForDisplay, toResolverUrl, tryParsePassage } from "grab-bcv";
import { passageInputCommit, passageInputConnection } from "./dom-runtime";
import { LocalizedElement } from "./i18n";
import type { ScripturePassageInput } from "./passage-input";
import { isSingleChapter } from "./verse-links";

export const BIBLE_SDK_SHARE_TAG = "bible-sdk-share";

const Notice = S.Struct({ text: S.String, error: S.Boolean });
const Interaction = Html.component({ name: "Sharing",
  model: S.Struct({ open: S.Boolean, expanded: S.Boolean, notice: Notice }),
  message: S.Union([S.Literals(["Open", "Close", "ToggleQR", "ResetQR"]), Notice]),
}).make({
  init: () => ({ open: false, expanded: false, notice: { text: "", error: false } }),
  update: ($, message) => {
    switch (message) {
      case "Open": return $.evolve({ open: true });
      case "Close": return $.evolve({ open: false, notice: { text: "", error: false } });
      case "ToggleQR": return $.evolve({ expanded: value => !value });
      case "ResetQR": return $.evolve({ expanded: false });
      default: return $.evolve({ notice: message });
    }
  },
  view: (h, { notice }) => h.span.class(notice.error ? "status error" : "status").attr("role", "status").children(notice.text),
});

function mountSharing(container: HTMLElement) {
  return mountView(BrowserHost.mountEffect(Interaction, {}, container, { head: false }));
}

const Panel = Html.component({ name: "SharePanel", model: S.Null, message: S.Never, props: S.Struct({ id: S.String }) }).make({
  init: () => null, update: $ => $.model,
  view: h => h.div.class("panel").attrs({ id: h.props.id, part: "panel", popover: "auto", role: "dialog", "aria-labelledby": `${h.props.id}-title` }).children(
    h.div.class("heading").children(h.span.class("title").id(`${h.props.id}-title`), h.span.class("url").attr("dir", "ltr")),
    h.div.class("qr").id(`${h.props.id}-qr`).attr("hidden", "").children(h.div.class("code").attr("role", "img")),
    h.span.class("feedback").style({ display: "contents" })),
});

// Lucide icons (ISC). Decorative: every button has a text name.
const icon = (paths: string) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const ICONS = {
  share: icon('<path d="M12 2v13"/><path d="m16 6-4-4-4 4"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/>'),
  native: icon('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98"/><path d="m15.41 6.51-6.82 3.98"/>'),
  link: icon('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'),
  reference: icon('<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>'),
  qr: icon('<rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3"/><path d="M21 21v.01"/><path d="M12 7v3a2 2 0 0 1-2 2H7"/><path d="M3 12h.01"/><path d="M12 3h.01"/><path d="M12 16v.01"/><path d="M16 12h1"/><path d="M21 12v.01"/><path d="M12 21v-1"/>'),
  download: icon('<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>'),
  done: icon('<path d="M20 6 9 17l-5-5"/>'),
  chevron: icon('<path d="m6 9 6 6 6-6"/>'),
  loading: icon('<path d="M21 12a9 9 0 1 1-6.219-8.56"/>'),
};

const STYLES = `
:host { display: inline-block; max-width: 100%; vertical-align: middle; }
:host([hidden]) { display: none; }
.root {
  all: initial; display: contents; color: inherit; color-scheme: inherit; overflow-wrap: anywhere;
  --share-bg: var(--popover, Canvas); --share-fg: var(--popover-foreground, CanvasText);
  --share-line: var(--border, color-mix(in srgb, currentColor 16%, transparent));
  --share-muted: var(--muted-foreground, color-mix(in srgb, currentColor 62%, transparent));
  --share-ease: cubic-bezier(0.23, 1, 0.32, 1);
  font: 0.875rem/1.4 var(--font-sans, system-ui, sans-serif);
}
:host([theme="light"]) .root { color-scheme: light; --share-bg: #fff; --share-fg: #1c1917; --share-line: rgb(28 25 23 / 0.12); --share-muted: #78716c; }
:host([theme="dark"]) .root { color-scheme: dark; --share-bg: #262423; --share-fg: #f5f5f4; --share-line: rgb(255 255 255 / 0.14); --share-muted: #a8a29e; }
@media (prefers-color-scheme: light) { :host([theme="auto"]) .root { color-scheme: light; --share-bg: #fff; --share-fg: #1c1917; --share-line: rgb(28 25 23 / 0.12); --share-muted: #78716c; } }
@media (prefers-color-scheme: dark) { :host([theme="auto"]) .root { color-scheme: dark; --share-bg: #262423; --share-fg: #f5f5f4; --share-line: rgb(255 255 255 / 0.14); --share-muted: #a8a29e; } }
button {
  box-sizing: border-box; margin: 0; font: inherit; color: inherit; background: none; border: 0;
  cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation;
  -webkit-user-select: none; user-select: none;
}
button:focus-visible { outline: 2px solid var(--ring, Highlight); outline-offset: 2px; }
svg { flex: none; display: block; }
[hidden] { display: none !important; }
.trigger {
  display: inline-flex; align-items: center; justify-content: center; gap: 0.375rem;
  min-height: 2.25rem; max-width: 100%; padding: 0.25rem 0.75rem; font-weight: 500;
  border: 1px solid var(--share-line); border-radius: calc(var(--radius, 0.625rem) - 2px);
  box-shadow: 0 1px 2px #0000000d; transition: background-color 0.15s, transform 0.16s var(--share-ease);
}
:host([theme]) .trigger { color: var(--share-fg); }
:host([compact]) .trigger { width: 2rem; min-height: 2rem; padding: 0; border-color: transparent; box-shadow: none; }
:host([compact]) .trigger .label { display: none; }
.trigger:active:not(:disabled, :focus-visible) { transform: scale(0.97); transition-duration: 100ms; }
.trigger:disabled { opacity: 0.5; cursor: not-allowed; }
.trigger[aria-expanded="true"] { background: color-mix(in srgb, currentColor 8%, transparent); }
.panel {
  position: fixed; inset: auto; margin: 0; box-sizing: border-box;
  width: min(17rem, calc(100vw - 16px)); max-height: var(--space, 80vh); overflow: auto; overscroll-behavior: contain;
  padding: 0.375rem; color: var(--share-fg); background: var(--share-bg);
  border: 1px solid var(--share-line); border-radius: var(--radius, 0.625rem);
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.06), 0 12px 32px -8px rgb(0 0 0 / 0.24);
  display: none; opacity: 0; transform: scale(0.96); transform-origin: var(--origin, top left);
  transition: opacity 140ms var(--share-ease), transform 140ms var(--share-ease), display 140ms allow-discrete, overlay 140ms allow-discrete;
}
.panel:popover-open { display: block; opacity: 1; transform: none; transition-duration: 0.18s; transition-timing-function: var(--share-ease); }
@starting-style { .panel:popover-open { opacity: 0; transform: scale(0.96); } }
.heading { display: grid; gap: 0.125rem; padding: 0.375rem 0.5rem 0.5rem; margin-block-end: 0.25rem; border-block-end: 1px solid var(--share-line); }
.title { font-weight: 600; overflow-wrap: anywhere; }
.url { font-size: 0.75rem; color: var(--share-muted); overflow-wrap: anywhere; text-align: start; unicode-bidi: plaintext; }
.action {
  display: flex; align-items: center; gap: 0.625rem; width: 100%; min-height: 2.25rem; padding: 0.375rem 0.5rem;
  text-align: start; border-radius: calc(var(--radius, 0.625rem) - 4px);
}
.action > svg { opacity: 0.72; }
.action:focus-visible { outline-offset: -2px; }
.action .chevron { margin-inline-start: auto; transition: transform 0.2s var(--share-ease); }
.action[aria-expanded="true"] .chevron { transform: rotate(180deg); }
.action .done, .action[data-done] .icon { display: none; }
.action[data-done] .done { display: block; opacity: 1; }
.qr { display: grid; justify-items: center; gap: 0.375rem; padding: 0.5rem 0.25rem 0.125rem; }
.code {
  display: grid; place-items: center; width: min(10rem, 100%); aspect-ratio: 1; box-sizing: border-box;
  color: #1c1917; background: #fff; border-radius: calc(var(--radius, 0.625rem) - 4px); box-shadow: inset 0 0 0 1px var(--share-line);
}
.code svg:not(.qr-code) { animation: spin 0.8s linear infinite; }
.code .qr-code { width: 100%; height: 100%; border-radius: inherit; }
.qr .action { justify-content: center; }
.status { display: block; font-size: 0.8125rem; padding: 0.5rem; }
.status:not(.error) { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (any-pointer: coarse) {
  .trigger, .action, :host([compact]) .trigger { min-height: max(44px, 2.25rem); }
  :host([compact]) .trigger { width: max(44px, 2.25rem); }
  .action:active { background: color-mix(in srgb, currentColor 8%, transparent); }
}
@media (hover: hover) and (pointer: fine) {
  .trigger:hover:not(:disabled), .action:hover { background: color-mix(in srgb, currentColor 8%, transparent); }
}
button:focus-visible, .action:focus-visible .chevron, .trigger:focus-visible + .panel, .panel:has(:focus-visible) { transition: none; }
@media (prefers-reduced-motion: reduce) {
  .panel, .panel:popover-open { transform: none; }
  @starting-style { .panel:popover-open { transform: none; } }
  .trigger:active:not(:disabled, :focus-visible) { transform: none; }
  .action .chevron { transition: none; }
  .code svg:not(.qr-code) { animation-duration: 2.4s; }
}
`;

type Shared = { id: string; reference: string; url: string };
type ActionKey = "share.native" | "share.copyLink" | "share.copyReference" | "share.qr" | "share.download";

/** A translation-neutral route.bible link for one passage that stays within a chapter. */
function sharedPassage(value: string | null | undefined): Shared | undefined {
  const parsed = value?.trim() ? tryParsePassage(value.trim()) : undefined;
  if (!parsed?.ok || !isSingleChapter(parsed.value)) return undefined;
  const { canonical } = parsed.value;
  return { id: canonical, reference: formatPassageForDisplay(parsed.value), url: toResolverUrl("https://route.bible", parsed.value) };
}

let ids = 0;

/**
 * A Share button for one passage. Its popover offers the device's share sheet when available,
 * Copy link, Copy reference, and a QR code with SVG download. Links go to route.bible, so the
 * reader's own Bible app or site chooses the translation. It never requests Bible text.
 *
 * Attributes: `passage-id`, `passage-input-id`, `compact` (icon only), and `theme`
 * (`light`, `dark`, or `auto`; omitted follows the page's design tokens). Parts: `trigger`, `panel`.
 */
export class ScriptureShare extends LocalizedElement {
  static observedAttributes = ["passage-id", "passage-input-id", "compact"];

  private readonly root = document.createElement("div");
  private readonly trigger = document.createElement("button");
  private readonly panel: HTMLElement;
  private readonly heading: HTMLElement;
  private readonly qr: HTMLElement;
  private readonly code: HTMLElement;
  private readonly status: HTMLElement;
  private readonly actions = new Map<ActionKey, HTMLButtonElement>();
  private passage?: Shared;
  private svg?: string;
  private interaction?: ReturnType<typeof mountSharing>;
  private get open() { return this.interaction?.root.model()?.open ?? false; }
  private tree?: Document | ShadowRoot;
  private linked?: ScripturePassageInput;
  private follow?: AbortController;
  private cancelQr?: () => void;
  private cancelAction?: () => void;
  private readonly relink = () => this.link();
  private readonly onLinkedChange = () => this.update();

  constructor() {
    super();
    const style = document.createElement("style");
    style.textContent = STYLES;
    this.root.className = "root";
    const id = `${BIBLE_SDK_SHARE_TAG}-${++ids}`;

    this.trigger.type = "button";
    this.trigger.className = "trigger";
    this.trigger.setAttribute("part", "trigger");
    this.trigger.setAttribute("aria-haspopup", "dialog");
    this.trigger.setAttribute("aria-expanded", "false");
    this.trigger.setAttribute("aria-controls", id);
    this.trigger.innerHTML = `${ICONS.share}<span class="label"></span>`;
    this.trigger.disabled = true;

    this.panel = snapshot(el => BrowserHost.mountEffect(Panel, { id }, el, { head: false }));
    this.heading = this.panel.querySelector(".heading")!;
    this.qr = this.panel.querySelector(".qr")!;
    this.code = this.panel.querySelector(".code")!;
    this.status = this.panel.querySelector(".feedback")!;

    const action = (key: ActionKey, svg: string, run: (button: HTMLButtonElement) => void) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "action";
      button.innerHTML = `${svg}${ICONS.done}<span class="label"></span>`;
      button.firstElementChild!.classList.add("icon");
      button.children[1].classList.add("done");
      button.addEventListener("click", () => run(button));
      this.actions.set(key, button);
      return button;
    };
    const native = action("share.native", ICONS.native, () => this.shareNative());
    native.hidden = typeof navigator.share !== "function";
    const qrToggle = action("share.qr", ICONS.qr, () => this.toggleQr());
    qrToggle.insertAdjacentHTML("beforeend", ICONS.chevron);
    qrToggle.lastElementChild!.classList.add("chevron");
    qrToggle.setAttribute("aria-expanded", "false");
    qrToggle.setAttribute("aria-controls", this.qr.id);
    this.qr.append(this.code, action("share.download", ICONS.download, () => this.download()));
    this.panel.append(
      this.heading, native,
      action("share.copyLink", ICONS.link, (button) => this.copy(button, "share.linkCopied", this.passage!.url)),
      action("share.copyReference", ICONS.reference, (button) => this.copy(button, "share.referenceCopied", this.passage!.reference)),
      qrToggle, this.qr, this.status,
    );
    this.root.append(this.trigger, this.panel);
    this.attachShadow({ mode: "open" }).append(style, this.root);

    // The native invoker toggles, light-dismisses without reopening, and returns focus.
    this.trigger.popoverTargetElement = this.panel;
    // beforetoggle is synchronous; toggle comes a task later, once the panel is showing.
    this.panel.addEventListener("beforetoggle", (event) => {
      this.interaction?.root.send((event as ToggleEvent).newState === "open" ? "Open" : "Close");
      this.trigger.setAttribute("aria-expanded", String(this.open));
      if (this.open) this.startFollowing();
      else {
        this.stopFollowing();
        this.cancelAction?.();
        this.announce("");
      }
    });
    this.panel.addEventListener("toggle", () => {
      if (this.open) this.panel.querySelector<HTMLElement>(".action:not([hidden])")?.focus({ preventScroll: true });
    });
    // Escape closes only this popover, never a Scripture card or dialog around it.
    this.root.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !this.open) return;
      event.preventDefault();
      event.stopPropagation();
      this.hide();
    });
  }

  connectedCallback(): void {
    this.interaction = mountSharing(this.status);
    this.bindLocale();
    this.tree = this.getRootNode() as Document | ShadowRoot;
    this.tree.addEventListener(passageInputConnection, this.relink);
    this.link();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.tree?.removeEventListener(passageInputConnection, this.relink);
    this.tree = undefined;
    this.linked?.removeEventListener(passageInputCommit, this.onLinkedChange);
    this.linked = undefined;
    this.resetQr();
    this.interaction?.close();
    this.interaction = undefined;
    this.trigger.setAttribute("aria-expanded", "false");
    this.cancelAction?.();
    this.stopFollowing();
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (old === value || !this.isConnected) return;
    if (name === "passage-input-id") this.link();
    else if (name === "compact") this.localize();
    else this.update();
  }

  protected localize(): void {
    const m = this.ui.messages;
    this.trigger.querySelector(".label")!.textContent = m["share.trigger"];
    const name = this.passage ? m["share.label"].replace("{reference}", () => this.passage!.reference) : m["share.trigger"];
    this.trigger.setAttribute("aria-label", name);
    if (this.hasAttribute("compact")) this.trigger.title = name;
    else this.trigger.removeAttribute("title");
    for (const [key, button] of this.actions) {
      button.querySelector(".label")!.textContent = m[(button.dataset.done as "share.linkCopied" | "share.referenceCopied" | undefined) ?? key];
    }
    if (this.passage) this.code.setAttribute("aria-label", m["share.qrLabel"].replace("{reference}", () => this.passage!.reference));
    else this.code.removeAttribute("aria-label");
  }

  /** Follows the passage input named by passage-input-id, or passage-id while no such field exists. */
  private link(): void {
    const id = this.getAttribute("passage-input-id");
    const target = id ? this.tree?.getElementById(id) : null;
    const input = target && "books" in target ? target as ScripturePassageInput : undefined;
    if (input !== this.linked) {
      this.linked?.removeEventListener(passageInputCommit, this.onLinkedChange);
      input?.addEventListener(passageInputCommit, this.onLinkedChange);
      this.linked = input;
    }
    this.update();
  }

  private update(): void {
    const next = this.linked?.validity.customError ? undefined : sharedPassage(this.linked ? this.linked.value : this.getAttribute("passage-id"));
    if (next?.url === this.passage?.url && this.passage) return;
    this.resetQr();
    this.passage = next;
    this.actions.get("share.native")!.hidden = !next || typeof navigator.share !== "function" ||
      navigator.canShare?.({ title: next.reference, url: next.url }) === false;
    this.trigger.disabled = !next;
    this.heading.firstElementChild!.textContent = next?.reference ?? "";
    this.heading.lastElementChild!.textContent = next?.url.replace(/^https:\/\//, "") ?? "";
    this.cancelAction?.();
    if (!next) this.hide();
    this.announce("");
    this.localize();
  }

  /** Returns focus to the trigger only when it was in the panel, not when a linked field cleared the passage. */
  private hide(): void {
    if (!this.open) return;
    const focused = this.shadowRoot!.activeElement;
    this.panel.hidePopover();
    if (focused && this.panel.contains(focused)) this.trigger.focus({ preventScroll: true });
  }

  private startFollowing(): void {
    this.stopFollowing();
    const follow = (this.follow = new AbortController());
    const { signal } = follow;
    const place = () => { if (!signal.aborted) this.place(); };
    // Beforetoggle comes before the panel has a size. Measure again before the first paint.
    queueMicrotask(place);
    const frame = requestAnimationFrame(place);
    signal.addEventListener("abort", () => cancelAnimationFrame(frame));
    // Scroll events stay inside shadow roots, such as a Scripture card's scrolling body.
    for (let root = this.getRootNode(); root instanceof ShadowRoot; root = root.host.getRootNode()) {
      root.addEventListener("scroll", place, { capture: true, passive: true, signal });
    }
    addEventListener("scroll", place, { capture: true, passive: true, signal });
    addEventListener("resize", place, { passive: true, signal });
  }

  private stopFollowing(): void {
    this.follow?.abort();
    this.follow = undefined;
  }

  /** Below the trigger, or above when there is more room, aligned to its inline start and kept on screen. */
  private place(): void {
    const gap = 6, margin = 8;
    const anchor = this.trigger.getBoundingClientRect();
    const width = this.panel.offsetWidth;
    if (!width) return;
    this.panel.style.removeProperty("--space");
    const height = this.panel.offsetHeight;
    const roomBelow = innerHeight - anchor.bottom - gap - margin;
    const roomAbove = anchor.top - gap - margin;
    const below = roomBelow >= height || roomBelow >= roomAbove;
    const rtl = getComputedStyle(this.root).direction === "rtl";
    const left = Math.min(Math.max(margin, rtl ? anchor.right - width : anchor.left), innerWidth - margin - width);
    this.panel.style.left = `${left}px`;
    this.panel.style.top = below ? `${anchor.bottom + gap}px` : "";
    this.panel.style.bottom = below ? "" : `${innerHeight - anchor.top + gap}px`;
    this.panel.style.setProperty("--space", `${Math.max(below ? roomBelow : roomAbove, 120)}px`);
    this.panel.style.setProperty("--origin", `${Math.min(Math.max(0, anchor.left + anchor.width / 2 - left), width)}px ${below ? "0" : "100%"}`);
  }

  private announce(text: string, error = false): void {
    this.interaction?.root.send({ text, error });
  }

  /** Runs one action at a time. A newer action replaces the confirmation of the last one. */
  private run(effect: Effect.Effect<void>): void {
    this.cancelAction?.();
    this.announce("");
    this.cancelAction = Effect.runCallback(effect);
  }

  private failed = () => Effect.sync(() => this.announce(this.ui.messages["share.failed"], true));

  private copy(button: HTMLButtonElement, done: "share.linkCopied" | "share.referenceCopied", text: string): void {
    const confirm = Effect.sync(() => {
      button.dataset.done = done;
      this.localize();
      this.announce(this.ui.messages[done]);
    }).pipe(
      Effect.andThen(Effect.sleep("2 seconds")),
      Effect.ensuring(Effect.sync(() => {
        delete button.dataset.done;
        this.localize();
        this.announce("");
      })),
    );
    this.run(Effect.tryPromise(() => navigator.clipboard.writeText(text)).pipe(Effect.matchEffect({ onSuccess: () => confirm, onFailure: this.failed })));
  }

  private shareNative(): void {
    const { reference, url } = this.passage!;
    this.run(Effect.tryPromise({ try: () => navigator.share({ title: reference, url }), catch: (error) => error }).pipe(
      Effect.matchEffect({
        onSuccess: () => Effect.sync(() => this.hide()),
        // The reader closed the share sheet.
        onFailure: (error) => (error as Error | undefined)?.name === "AbortError" ? Effect.void : this.failed(),
      }),
    ));
  }

  private toggleQr(): void {
    if (!this.interaction) return;
    this.interaction.root.send("ToggleQR");
    const expand = this.interaction.root.model()!.expanded;
    this.qr.hidden = !expand;
    this.actions.get("share.qr")!.setAttribute("aria-expanded", String(expand));
    if (expand && !this.svg) this.renderQr();
    requestAnimationFrame(() => this.open && this.place());
  }

  private resetQr(): void {
    this.interaction?.root.send("ResetQR");
    this.cancelQr?.();
    this.svg = undefined;
    this.code.replaceChildren();
    this.qr.hidden = true;
    this.actions.get("share.qr")!.setAttribute("aria-expanded", "false");
    this.actions.get("share.download")!.disabled = true;
  }

  private renderQr(): void {
    const { url } = this.passage!;
    this.cancelQr?.();
    this.announce("");
    this.code.innerHTML = ICONS.loading;
    // Keep a four-module white quiet zone even in dark mode.
    this.cancelQr = Effect.runCallback(Effect.tryPromise(async () => {
      const { renderSVG } = await import("uqr");
      return renderSVG(url, { ecc: "M", border: 4 });
    }).pipe(
      Effect.matchEffect({
        onSuccess: markup => Effect.sync(() => {
          this.svg = markup;
          this.code.innerHTML = markup;
          this.code.firstElementChild!.setAttribute("aria-hidden", "true");
          this.code.firstElementChild!.classList.add("qr-code");
          this.actions.get("share.download")!.disabled = false;
        }),
        onFailure: () => Effect.sync(() => {
          this.resetQr();
          this.announce(this.ui.messages["share.failed"], true);
        }),
      }),
    ));
  }

  private download(): void {
    if (!this.svg || !this.passage) return;
    const link = document.createElement("a");
    link.href = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(this.svg)}`;
    link.download = `${this.passage.id.toLowerCase()}-qr.svg`;
    link.click();
  }
}

/** Registers <bible-sdk-share>. */
export function defineShare(): void {
  if (!customElements.get(BIBLE_SDK_SHARE_TAG)) customElements.define(BIBLE_SDK_SHARE_TAG, ScriptureShare);
}

declare global {
  interface HTMLElementTagNameMap {
    "bible-sdk-share": ScriptureShare;
  }
}
