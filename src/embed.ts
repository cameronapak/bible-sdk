// Drop-in entry: <script src="bible-sdk.js"></script> (scripture-inline.js remains compatible).
import { definePassageInput, defineVersionInput, defineScripturePassage, defineShare, scriptureInline, type CardTheme, type Mode, type ReferenceLayout, type Trigger, type ProviderOptions } from "./index";

import { scriptDefaults } from "./i18n";

const script = document.currentScript as HTMLScriptElement | null;
const data = script?.dataset ?? {};
scriptDefaults.locale = data.locale;

const providerOptions: ProviderOptions = {
  provider: data.provider as ProviderOptions["provider"],
  bibleVersionId: data.bibleVersionId,
  yvpPublicAppKey: data.yvpPublicAppKey,
  yvpBibleVersionId: data.yvpBibleVersionId ? Number(data.yvpBibleVersionId) : undefined,
  yvpApiHost: data.yvpApiHost,
};
// Script settings are also page-wide defaults for standalone passages.
defineScripturePassage(providerOptions);
definePassageInput();
defineVersionInput();
defineShare();

const run = () =>
  scriptureInline({
    mode: (data.mode as Mode | undefined) ?? "card",
    trigger: data.trigger as Trigger | undefined,
    theme: data.theme as CardTheme | undefined,
    ...providerOptions,
    reference: data.reference as ReferenceLayout | undefined,
    referenceLink: data.referenceLink === "none" ? "none" : "route.bible",
    share: data.share !== "false",
    verseLinks: data.verseLinks !== undefined && data.verseLinks !== "false",
    notes: data.notes !== "hide" && data.notes !== "false",
  });

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run, { once: true });
else run();
