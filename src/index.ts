import { createScriptureCard, type CardOptions, type CardTheme } from "./card";
import { Effect } from "effect";
import { REF_CLASS, scan } from "./scan";
import type { ReferenceLayout } from "./scripture-passage";
import type { Messages as Catalog } from "./locales/en";

export type { LocalizationOptions } from "./i18n";
type OptionalKey = Extract<keyof Catalog, `audio.${string}` | "passage.plainText">;
export type Messages = Omit<Catalog, OptionalKey> & Partial<Pick<Catalog, OptionalKey>>;

export { findReferences, type FoundReference } from "./find";
export { linkReferences, unwrapReferences, wrapReferences } from "./scan";
export { createScriptureCard, type CardTheme } from "./card";
export { BIBLE_SDK_AUDIO_TAG, ScriptureAudio, defineScriptureAudio } from "./scripture-audio";
export { BIBLE_SDK_SHARE_TAG, ScriptureShare, defineShare } from "./share";
export { renderAttribution, type PassageAttribution } from "./attribution";
export { BIBLE_SDK_PASSAGE_INPUT_TAG, BIBLE_PASSAGE_INPUT_TAG, PASSAGE_INPUT_TAG, ScripturePassageInput, definePassageInput, type PassageInputDetail } from "./passage-input";
export { BIBLE_SDK_VERSION_INPUT_TAG, BIBLE_VERSION_INPUT_TAG, VERSION_INPUT_TAG, ScriptureVersionInput, defineVersionInput, type VersionInputDetail } from "./version-input";
export { BIBLE_SDK_PASSAGE_TAG, BIBLE_PASSAGE_TAG, SCRIPTURE_PASSAGE_TAG, ScripturePassage, defineScripturePassage, type ReferenceLayout } from "./scripture-passage";
export { aoLabProvider, createAOLabProvider, helloaoProvider, createYouVersionProvider, listBibleVersions, noteHtml, type BibleProvider, type BibleVersion, type PassageDisplay, type ProviderOptions } from "./providers";

export type Mode = "link" | "card";
export type Trigger = "click" | "hover";

export type ScriptureInlineOptions = Omit<CardOptions, "reference"> & {
  /** "link" opens route.bible. "card" shows the passage in a card. Default: "card". */
  mode?: Mode;
  /** What opens a card: "click", or "hover" with a mouse (taps and clicks still work). Default: "click". */
  trigger?: Trigger;
  /** Where a card shows the reference: "heading", "citation", "quote", or "none". Default: "heading". */
  reference?: ReferenceLayout;
  /** Where to look for references. Default: the whole page, including a body that replaces it. */
  root?: Node;
  /** Keep linking references in content added later, such as pages swapped in by Turbo or a router. Default: true. */
  watch?: boolean;
};

export type ScriptureInline = {
  /** The links that replaced each reference. */
  links: HTMLAnchorElement[];
  /** Update open and future cards. Has no effect in link mode. */
  setTheme(theme: CardTheme): void;
  /** Closes any card, removes the listeners, and turns the links back into plain text. */
  stop(): void;
};

/** Finds Bible references on the page and makes them interactive. */
export function scriptureInline({
  mode = "card",
  trigger = "click",
  reference = "heading",
  root,
  watch = true,
  ...cardOptions
}: ScriptureInlineOptions = {}): ScriptureInline {
  const card = mode === "card" ? createScriptureCard({ ...cardOptions, reference }) : null;
  const finder = scan(root, watch, card?.closeIfDetached);
  const listening = new AbortController();
  const { signal } = listening;
  // Listen on the document for the whole page, so the listeners outlive a swapped body.
  const events = root ?? document;
  if (card) {
    const refFrom = (event: Event) => (event.target as Element).closest?.(`a.${REF_CLASS}`) as HTMLAnchorElement | null;

    events.addEventListener("click", (event) => {
      const mouse = event as MouseEvent;
      // Let modified clicks open route.bible as a normal link.
      if (mouse.metaKey || mouse.ctrlKey || mouse.shiftKey || mouse.altKey || mouse.button !== 0) return;
      const link = refFrom(event);
      if (!link) return;
      event.preventDefault();
      card.toggle(link);
    }, { signal });

    if (trigger === "hover") {
      events.addEventListener("pointerover", (event) => {
        const link = refFrom(event);
        if (link && (event as PointerEvent).pointerType === "mouse") card.hover(link);
      }, { signal });
      events.addEventListener("pointerout", (event) => {
        if (refFrom(event)) card.unhover(event as PointerEvent);
      }, { signal });
    }
  }

  const stop = Effect.runCallback(Effect.never.pipe(
    Effect.ensuring(Effect.sync(() => {
      listening.abort();
      card?.destroy();
      finder.stop();
    })),
    Effect.withSpan("scripture.references.watch"),
  ));
  return { links: finder.links, setTheme: theme => card?.setTheme(theme), stop };
}
