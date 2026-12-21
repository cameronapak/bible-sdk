import { Context, Effect, Schema } from "effect";
import { listen } from "./dom-runtime";
import { english, type CountKey, type Messages } from "./locales/en";

export type LocalizationOptions = { locale?: string; messages?: Partial<Messages> };
export const scriptDefaults: LocalizationOptions = {};

const CurrentLocale = Context.Reference<string>("@faith-tools/bible-sdk/i18n/CurrentLocale", { defaultValue: () => "en" });
const catalogs = {
  es: () => import("./locales/es"),
  ar: () => import("./locales/ar"),
  ja: () => import("./locales/ja"),
};

const text = Schema.String.check(Schema.isNonEmpty(), Schema.isTrimmed());
const isText = Schema.is(text);
const forms = Schema.Struct({
  zero: Schema.optional(text), one: Schema.optional(text), two: Schema.optional(text),
  few: Schema.optional(text), many: Schema.optional(text), other: text,
});
const decodeForms = Schema.decodeUnknownOption(forms, { onExcessProperty: "error" });
const slots = (value: string) => value.match(/\{[^{}]*\}|[{}]/g)?.sort().join() ?? "";

/** Ignore invalid entries individually. In particular a template cannot drop or duplicate a required link. */
function withOverrides(base: Messages, overrides: Partial<Messages>): Messages {
  const result = { ...base };
  for (const key of Object.keys(english) as (keyof Messages)[]) {
    const value = overrides[key];
    if (value === undefined) continue;
    const original = english[key];
    if (typeof original === "string") {
      if (!isText(value) || slots(value) !== slots(original)) continue;
      Object.assign(result, { [key]: value });
    } else {
      const decoded = decodeForms(value);
      if (decoded._tag === "None" || Object.values(decoded.value).some(form => !isText(form) || !["", "{count}"].includes(slots(form)))) continue;
      Object.assign(result, { [key]: decoded.value });
    }
  }
  return result;
}

function formatters(locale: string, messages: Messages) {
  const plural = new Intl.PluralRules(locale);
  const numbers = new Intl.NumberFormat(locale);
  return {
    locale, messages,
    count(key: CountKey, n: number) {
      const forms = messages[key];
      return (forms[plural.select(n)] ?? forms.other).replace("{count}", numbers.format(n));
    },
  };
}

export type InterfaceText = ReturnType<typeof formatters>;
const fallback = formatters("en", english);

// The module loader shares imports across views. Overrides belong only to this view.
const load = Effect.fn("scripture.locale")(function*(overrides?: Partial<Messages>) {
  const locale = yield* CurrentLocale;
  const language = new Intl.Locale(locale).language;
  let messages: Messages = english;
  if (Object.hasOwn(catalogs, language)) {
    const catalog = yield* Effect.tryPromise(() => catalogs[language as keyof typeof catalogs]()).pipe(
      Effect.catch(() => Effect.succeed({ default: english })),
    );
    messages = catalog.default;
  }
  const resolved = messages === english && language !== "en" ? "en" : locale;
  if (resolved === "en" && !overrides) return fallback;
  return formatters(resolved, overrides ? withOverrides(messages, overrides) : messages);
});

function parent(element: Element) {
  return element.parentElement ?? (element.getRootNode() as ShadowRoot).host;
}

/** Cards live under body but follow the language of the link that opened them. */
export function watchLocale(target: HTMLElement, root: HTMLElement, options: LocalizationOptions, render: (ui: InterfaceText) => void) {
  const ancestors: Element[] = [];
  for (let node: Element | undefined = target; node; node = parent(node)) ancestors.push(node);
  const browser = target.ownerDocument.defaultView!;
  let cancel: (() => void) | undefined;
  const update = () => {
    cancel?.();
    const explicit = target.lang || options.locale || scriptDefaults.locale || ancestors.find(el => el.hasAttribute("lang"))?.getAttribute("lang");
    let locale = "en";
    for (const tag of explicit ? [explicit] : browser.navigator.languages) {
      try {
        const candidate = new Intl.Locale(tag);
        if (explicit || candidate.language === "en" || Object.hasOwn(catalogs, candidate.language)) {
          locale = candidate.toString();
          break;
        }
      } catch { /* Ignore malformed HTML language tags. */ }
    }
    cancel = Effect.runCallback(load(options.messages).pipe(
      Effect.provideService(CurrentLocale, locale),
      Effect.tap(ui => Effect.sync(() => {
        root.lang = ui.locale;
        root.dir = target.dir || (new Intl.Locale(ui.locale).language === "ar" ? "rtl" : "ltr");
        render(ui);
      })),
    ));
  };
  return Effect.runCallback(Effect.gen(function*() {
    const observer = new MutationObserver(update);
    yield* Effect.addFinalizer(() => Effect.sync(() => {
      observer.disconnect();
      cancel?.();
    }));
    for (const node of ancestors) observer.observe(node, { attributes: true, attributeFilter: ["lang", "dir"] });
    yield* listen(browser, "languagechange", update);
    update();
    yield* Effect.never;
  }).pipe(Effect.scoped));
}

export abstract class LocalizedElement extends HTMLElement {
  protected ui = fallback;
  private overrides?: Partial<Messages>;
  private stopLocale?: () => void;

  get messages() { return this.overrides; }
  set messages(value: Partial<Messages> | undefined) {
    this.overrides = value;
    if (this.isConnected) this.bindLocale();
  }

  protected abstract localize(): void;
  protected bindLocale() {
    this.stopLocale?.();
    const root = this.shadowRoot!.querySelector<HTMLElement>(".root, .scripture-root")!;
    // Controls need accessible names even while a locale chunk is in flight.
    if (!this.stopLocale) this.localize();
    this.stopLocale = watchLocale(this, root, { messages: this.overrides }, ui => {
      this.ui = ui;
      this.localize();
    });
  }

  disconnectedCallback() { this.stopLocale?.(); }
}
