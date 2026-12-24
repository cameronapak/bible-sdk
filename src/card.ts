import { formatPassageForDisplay, parsePassage } from "grab-bcv";
import { Effect, Exit, Schema as S, Scope } from "effect";
import { BrowserHost, Html } from "effect/ui/html";
import { mountView } from "./views";
import { listen, nextFrame, waitForEvent } from "./dom-runtime";
import { SCRIPTURE_PASSAGE_TAG, defineScripturePassage, type ReferenceLayout } from "./scripture-passage";
import css from "./card.css?inline";
import { resolveProvider, type ProviderOptions } from "./providers";
import { watchLocale, type LocalizationOptions } from "./i18n";

export type CardTheme = "auto" | "light" | "dark";

export type CardOptions = ProviderOptions & LocalizationOptions & {
  /** Card palette. Defaults to following the system. */
  theme?: CardTheme;
  /** How the card's passage shows its reference, as on <si-passage>. */
  reference: ReferenceLayout;
  /** Link the citation and offer a route.bible alternative on loading errors. */
  referenceLink?: "route.bible" | "none";
  /** Show sharing controls. Default: true. */
  share?: boolean;
  /** Link identifiable verse numbers. Default: false. */
  verseLinks?: boolean;
  /** Show publisher footnotes. Default: true. false matches notes="hide" on <si-passage>. */
  notes?: boolean;
};

const GAP = 8;
const MARGIN = 8;

const Dialog = Html.component({ name: "Dialog", props: S.Struct({ preview: S.Boolean }),
  model: S.Boolean, message: S.Literals(["Pin", "Close"]), events: S.Literal("Close") }).make({
  init: $ => $.props.preview,
  update: ($, action) => action === "Pin" ? false : $.emit("Close"),
  view: h => h.div.style({ display: "contents" }).children(
    h.button.class("close").attrs({ type: "button", "aria-label": "Close" }).on("click", "Close").children(
      h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 14 14", "aria-hidden": "true" }).children(
        h.path.attrs({ d: "M3 3l8 8M11 3l-8 8", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round" }))),
    h.div.class("body").attr("aria-live", "polite")),
});

/**
 * One Scripture card per page, rendered in a Shadow DOM so the host page's
 * CSS cannot reach it. `toggle(anchor)` opens it above the anchor.
 */
export function createScriptureCard({ reference, theme = "auto", referenceLink = "route.bible", share = true, verseLinks = false, notes = true, ...options }: CardOptions) {
  defineScripturePassage();
  const provider = resolveProvider(options);
  const versionId = options.bibleVersionId || (provider.id === "youversion" && options.yvpBibleVersionId ? String(options.yvpBibleVersionId) : provider.defaultVersionId);

  const host = document.createElement("scripture-card");
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = css;
  shadow.append(style);

  let card: HTMLElement | null = null;
  let release: (() => void) | undefined;
  let stopLocale: (() => void) | undefined;
  let anchor: HTMLElement | null = null;
  // A hover-opened card closes when the pointer leaves; a click pins it open.
  let preview: { model: () => boolean | undefined; send: (action: "Pin") => void } | undefined;
  let cancelHover: (() => void) | undefined;
  let cancelListeners: (() => void) | undefined;
  const lifetime = Scope.makeUnsafe();
  const systemDark = matchMedia("(prefers-color-scheme: dark)");
  const resize = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(position);

  function applyTheme() {
    if (!card) return;
    const palette = theme === "light" || theme === "dark" ? theme : systemDark.matches ? "dark" : "light";
    card.dataset.theme = palette;
    card.querySelector(SCRIPTURE_PASSAGE_TAG)!.setAttribute("theme", palette);
  }

  function position() {
    if (!card || !anchor) return;
    const ref = anchor.getBoundingClientRect();
    // Read the uncapped max height, or a card capped to one side would always "fit" there.
    card.style.removeProperty("--space");
    const width = card.offsetWidth;
    // Pick the side for the tallest the card can get, not its current height. The card
    // opens short while the text loads, and must not flip sides as the text grows in.
    const tallest = parseFloat(getComputedStyle(card).maxHeight);

    // Prefer above. If neither side fits, take the roomier one and shrink to it.
    const spaceAbove = ref.top - GAP - MARGIN;
    const spaceBelow = innerHeight - ref.bottom - GAP - MARGIN;
    const above = tallest <= spaceAbove || (tallest > spaceBelow && spaceAbove > spaceBelow);
    card.style.setProperty("--space", `${Math.max(above ? spaceAbove : spaceBelow, 120)}px`);
    const left = Math.min(Math.max(MARGIN, ref.left + ref.width / 2 - width / 2), innerWidth - MARGIN - width);

    // Pin the edge next to the reference, so the card grows away from it on its own.
    card.style.top = above ? "" : `${ref.bottom + GAP}px`;
    card.style.bottom = above ? `${innerHeight - ref.top + GAP}px` : "";
    card.style.left = `${left}px`;
    // Grow out of the reference that opened the card.
    card.style.setProperty("--origin-x", `${ref.left + ref.width / 2 - left}px`);
    card.style.setProperty("--origin-y", above ? "100%" : "0%");
    card.style.setProperty("--enter-shift", above ? "4px" : "-4px");
  }

  /** `immediate` skips the exit animation, for when another card replaces this one. */
  function close(immediate = false) {
    cancelHover?.();
    const closing = card;
    if (!closing) return;
    const returnFocus = anchor;
    stopLocale?.();
    stopLocale = undefined;
    resize?.disconnect();
    card = null;
    preview = undefined;
    anchor = null;
    removeListeners();

    const dispose = release!;
    release = undefined;
    if (immediate) return dispose();
    closing.dataset.state = "closing";
    Effect.runSync(waitForEvent(closing, ["transitionend"]).pipe(
      Effect.timeoutOrElse({ duration: "250 millis", orElse: () => Effect.void }),
      Effect.ensuring(Effect.sync(dispose)),
      Effect.forkIn(lifetime),
    ));
    if (returnFocus && shadow.activeElement) returnFocus.focus();
  }

  function open(target: HTMLElement, byHover = false) {
    if (!target.isConnected) {
      if (byHover && preview?.model()) close();
      return;
    }
    // Once a card is showing, the next one swaps in instantly, like a toolbar's tooltips.
    const switching = card !== null;
    close(switching);
    const passageId = target.dataset.passage!;
    const title = formatPassageForDisplay(parsePassage(passageId));

    if (!host.isConnected) document.body.append(host);
    card = document.createElement("div");
    card.className = "card";
    // A replacement starts open, so it has no start state to animate from.
    if (switching) card.dataset.state = "open";
    card.tabIndex = -1;
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", title);
    const dialog = card;
    const view = mountView(BrowserHost.mountEffect(Dialog, { preview: byHover }, dialog, { head: false, onEmit: () => {
      if (card === dialog) close();
    } }));
    preview = view.root;
    release = () => { dialog.remove(); view.close(); };

    const text = document.createElement(SCRIPTURE_PASSAGE_TAG);
    text.messages = options.messages;
    const closeButton = card.querySelector(".close")!;
    stopLocale = watchLocale(target, card, options, ui => {
      closeButton.setAttribute("aria-label", ui.messages["card.close"]);
      text.lang = ui.locale;
    });
    text.bibleProvider = provider;
    text.setAttribute("bible-version-id", versionId);
    text.setAttribute("passage-id", passageId);
    text.setAttribute("reference", reference);
    text.setAttribute("reference-link", referenceLink);
    text.toggleAttribute("share", share);
    text.toggleAttribute("verse-links", verseLinks);
    if (!notes) text.setAttribute("notes", "hide");
    text.addEventListener("scripture-load", (event) => {
      const { reference } = (event as CustomEvent).detail;
      if (reference) dialog.setAttribute("aria-label", reference);
    });
    text.addEventListener("scripture-error", (event) => console.error("[scripture-inline]", (event as CustomEvent).detail));
    card.querySelector(".body")!.append(text);
    applyTheme();
    // Keep an interactive preview alive while a reader uses its share dialog.
    card.addEventListener("focusin", () => {
      cancelHover?.();
      view.root.send("Pin");
    });
    card.addEventListener("pointerenter", () => cancelHover?.());
    card.addEventListener("pointerleave", unhover);
    shadow.append(card);

    anchor = target;
    position();
    resize?.observe(card);
    addListeners();
    // Hovering must not steal focus from whatever the reader is doing.
    if (!byHover) card.focus({ preventScroll: true });
    if (!switching) {
      // Commit the start state, then animate to open on the next frame.
      card.getBoundingClientRect();
      const opening = card;
      Effect.runSync(nextFrame.pipe(Effect.andThen(Effect.sync(() => {
        if (card === opening) opening.dataset.state = "open";
      })), Effect.forkIn(lifetime)));
    }
  }

  const onKeydown = (event: KeyboardEvent) => event.key === "Escape" && close();
  const onPointerdown = (event: PointerEvent) => {
    const path = event.composedPath();
    if (card && !path.includes(card) && !(anchor && path.includes(anchor))) close();
  };
  const onMove = () => Effect.runSync(nextFrame.pipe(Effect.andThen(Effect.sync(position)), Effect.forkIn(lifetime)));

  function addListeners() {
    cancelListeners = Effect.runCallback(Effect.gen(function*() {
      yield* listen(systemDark, "change", applyTheme);
      yield* listen(document, "keydown", onKeydown as EventListener);
      yield* listen(document, "pointerdown", onPointerdown as EventListener, true);
      yield* listen(window, "scroll", onMove, { capture: true, passive: true });
      yield* listen(window, "resize", onMove, { passive: true });
      yield* Effect.never;
    }).pipe(Effect.scoped));
  }

  function removeListeners() {
    cancelListeners?.();
  }

  /** Opens the card for `target` after a short delay, unless the pointer leaves first. */
  function hover(target: HTMLElement) {
    cancelHover?.();
    if (anchor === target) return;
    // Leave a pinned card alone until the reader dismisses it.
    if (card && !preview?.model()) return;
    cancelHover = Effect.runCallback(Effect.sleep(card ? 150 : 350).pipe(Effect.andThen(Effect.sync(() => open(target, true))), Effect.withSpan("scripture.card.hover")));
  }

  /** Closes a hover-opened card after a grace period, so the pointer can cross onto it. */
  function unhover(event?: PointerEvent) {
    if (event && event.pointerType !== "mouse") return;
    cancelHover?.();
    if (card && preview?.model()) cancelHover = Effect.runCallback(Effect.sleep(250).pipe(Effect.andThen(Effect.sync(() => close())), Effect.withSpan("scripture.card.unhover")));
  }

  return {
    /** Update the current and future cards without replacing the passage. */
    setTheme(value: CardTheme) {
      theme = value;
      applyTheme();
      // Page typography can move the reference without resizing the card.
      position();
    },
    toggle(target: HTMLElement) {
      if (anchor === target && preview?.model()) {
        // Clicking a hover preview keeps it open.
        cancelHover?.();
        preview.send("Pin");
        card!.focus({ preventScroll: true });
      } else if (anchor === target) close();
      else open(target);
    },
    hover,
    unhover,
    close,
    /** Closes the card at once if its link left the page, as when a router swaps the body. */
    closeIfDetached() {
      if (anchor && !anchor.isConnected) close(true);
    },
    /** Closes the card at once and removes its host from the page. */
    destroy() {
      close(true);
      Effect.runSync(Scope.close(lifetime, Exit.void));
      host.remove();
    },
  };
}
