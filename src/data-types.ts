import { Context, Duration, Effect, Schema } from "effect";
import type { PassageDisplay } from "./providers.js";
import type { ProviderSearch } from "./search.js";
import type { ProviderAudio } from "./audio.js";

export const BibleVersion = Schema.Struct({
  id: Schema.NonEmptyString,
  abbreviation: Schema.String,
  title: Schema.String,
  language: Schema.optional(Schema.String),
  languageName: Schema.optional(Schema.String),
  /** Catalog listings only. A listed book can still have gaps or different numbering. */
  catalogBooks: Schema.optional(Schema.Struct({
    listed: Schema.Array(Schema.NonEmptyString), partial: Schema.Array(Schema.NonEmptyString),
  })),
});
export type BibleVersion = typeof BibleVersion.Type;

/** A calendar date, not a UTC timestamp. */
export const CalendarDate = Schema.String.check(
  Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/),
  Schema.makeFilter((value) => {
    const time = Date.parse(`${value}T00:00:00Z`);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
  }),
);

export const usageKeys = ["commercial", "offline", "cache", "ai.prompt", "ai.training", "redistribution"] as const;

const UsageDecision = Schema.Struct({
  status: Schema.Literals(["allowed", "conditional", "prohibited", "unknown", "conflicting"]),
  reason: Schema.NonEmptyString,
});

/** Guidance for an intended use, never an entitlement or a passage refresh deadline. */
export const VersionUsage = Schema.Struct({
  provider: Schema.NonEmptyString,
  version: BibleVersion,
  commercial: UsageDecision,
  offline: UsageDecision,
  /** Sharing unchanged text with credit and notices. Missing means unknown. */
  redistribution: Schema.optional(UsageDecision),
  cache: Schema.Struct({
    ...UsageDecision.fields,
    refreshWithinDays: Schema.optional(Schema.Finite.check(Schema.isGreaterThan(0))),
    followResponseHeaders: Schema.optional(Schema.Boolean),
  }),
  ai: Schema.Struct({ prompt: UsageDecision, training: UsageDecision }),
  attribution: Schema.NonEmptyString,
  reporting: Schema.Struct({ kind: Schema.Literals(["none", "youversion", "api-bible-fums", "unknown"]), text: Schema.NonEmptyString }),
  privacy: Schema.NonEmptyString,
  sources: Schema.Array(Schema.Struct({
    label: Schema.NonEmptyString, url: Schema.String,
    /** Omitted for general evidence. An empty list marks context such as privacy or reporting. */
    uses: Schema.optional(Schema.Array(Schema.Literals(usageKeys))),
  })),
  reviewedAt: CalendarDate,
});
export type VersionUsage = typeof VersionUsage.Type;

export const DisplayInstruction = Schema.Struct({
  code: Schema.NonEmptyString,
  level: Schema.Literals(["required", "recommended", "notice"]),
  appliesTo: Schema.Literals(["all", "text", "html"]),
  text: Schema.NonEmptyString,
  urls: Schema.optional(Schema.Array(Schema.String)),
});
export type DisplayInstruction = typeof DisplayInstruction.Type;

export const BibleBook = Schema.Struct({ id: Schema.NonEmptyString, title: Schema.String });
export type BibleBook = typeof BibleBook.Type;
export const BibleChapter = Schema.Union([
  Schema.Struct({ passageId: Schema.NonEmptyString, number: Schema.Int.check(Schema.isGreaterThan(0)) }),
  Schema.Struct({ passageId: Schema.NonEmptyString, kind: Schema.Literal("intro") }),
]);
export type BibleChapter = typeof BibleChapter.Type;

export const ScripturePassage = Schema.Struct({
  provider: Schema.NonEmptyString,
  source: Schema.Struct({ url: Schema.String, versionId: Schema.NonEmptyString, urls: Schema.optional(Schema.Array(Schema.String)) }),
  requestedPassageId: Schema.NonEmptyString,
  passageId: Schema.NonEmptyString,
  reference: Schema.String,
  text: Schema.String,
  /** Publisher footnotes, returned only with includeNotes. Each offset is where its note belongs in `text`. */
  notes: Schema.optional(Schema.Array(Schema.Struct({
    passageId: Schema.NonEmptyString,
    offset: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
    text: Schema.NonEmptyString,
  }))),
  version: BibleVersion.mapFields((fields) => ({ ...fields, sourceLanguage: Schema.optional(Schema.String) })),
  attribution: Schema.Struct({ text: Schema.NonEmptyString, urls: Schema.Array(Schema.String) }),
  publisher: Schema.optional(Schema.Struct({
    copyrightHtml: Schema.String,
    infoHtml: Schema.String,
  })),
  reporting: Schema.optional(Schema.Struct({
    kind: Schema.Literal("api-bible-fums"),
    token: Schema.NonEmptyString,
  })),
  cache: Schema.optional(Schema.Struct({ expiresAt: Schema.Number })),
  licenses: Schema.Array(Schema.Struct({
    name: Schema.optional(Schema.String), url: Schema.String,
    restrictions: Schema.optional(Schema.Record(Schema.String, Schema.Union([Schema.Boolean, Schema.String]))),
  })),
  numbering: Schema.Literals(["kjv", "unknown"]),
  sourceLimitations: Schema.optional(Schema.Array(Schema.Struct({
    kind: Schema.Literal("source-trimming"),
    startPassageId: Schema.NonEmptyString,
    endPassageId: Schema.NonEmptyString,
    appliesToRequest: Schema.Boolean,
  }))),
  display: Schema.Struct({
    format: Schema.Literal("text"),
    whitespace: Schema.Literal("pre-wrap"),
    attributionPlacement: Schema.Literal("after-passage"),
    direction: Schema.optional(Schema.Literals(["ltr", "rtl"])),
    language: Schema.optional(Schema.String),
    nativeHtml: Schema.optional(Schema.Struct({
      containerAttributes: Schema.Record(Schema.String, Schema.String),
      stylesheets: Schema.Array(Schema.Struct({ kind: Schema.Literals(["bible", "font"]), href: Schema.String })),
    })),
  }),
  instructions: Schema.Array(DisplayInstruction),
});
export type ScripturePassage = typeof ScripturePassage.Type;

export const DailyVerseReference = Schema.Struct({
  passageId: Schema.NonEmptyString,
  sourceUrl: Schema.NonEmptyString,
});
export type DailyVerseReference = typeof DailyVerseReference.Type;

export const VerseOfTheDay = Schema.Struct({
  date: CalendarDate,
  calendarSource: Schema.Struct({ provider: Schema.NonEmptyString, sourceUrl: Schema.NonEmptyString }),
  passage: ScripturePassage,
});
export type VerseOfTheDay = typeof VerseOfTheDay.Type;

export type GetPassageOptions = {
  versionId?: string;
  passageId: string;
  /** Declare a noncommercial purpose for this verified AO Lab reading only. */
  noncommercial?: boolean;
  /** Return the provider's publisher footnotes in `notes`. Default: false. */
  includeNotes?: boolean;
};

export type VerseOfTheDayOptions = {
  versionId?: string;
  /** YYYY-MM-DD. Defaults to the runtime's local calendar date when executed. */
  date?: string;
  /** Explicitly use the Free Use Bible API's reference calendar with "ao-lab". The "helloao" input is a deprecated alias. */
  calendarSource?: "provider" | "ao-lab" | "helloao";
};

/** Data capabilities are separate from the existing custom display-provider contract. */
export interface BibleDataProvider {
  readonly id: string;
  readonly defaultVersionId: string;
  /** Facade discovery/display reuse lifetime. Omitted preserves unbounded reuse. */
  readonly cacheTimeToLive?: Duration.Input;
  /** True when getPassageData returns publisher footnotes in `notes`. */
  readonly notes?: boolean;
  /** Accepts same-book verse ranges such as ISA.52.13-53.12. */
  readonly crossChapter?: boolean;
  /** Accepts book introductions such as GEN.INTRO. */
  readonly introductions?: boolean;
  readonly search?: ProviderSearch;
  readonly audio?: ProviderAudio;
  /** Edition metadata only. Never request a passage to infer permissions. */
  getUsage?(versionId: string): Effect.Effect<VersionUsage, ScriptureError>;
  listVersions(): Effect.Effect<BibleVersion[], ScriptureError>;
  listBooks(versionId: string): Effect.Effect<BibleBook[], ScriptureError>;
  listChapters(versionId: string, bookId: string): Effect.Effect<BibleChapter[], ScriptureError>;
  /** Providers with `notes` return `notes` when `includeNotes` is set; others ignore the option. */
  getPassageData(versionId: string, passageId: string, options?: Pick<GetPassageOptions, "includeNotes" | "noncommercial">): Effect.Effect<ScripturePassage, ScriptureError>;
  /** Optional native reference calendar. Text is always resolved through getPassageData. */
  getVerseOfTheDay?(date: string): Effect.Effect<DailyVerseReference, ScriptureError>;
  readonly clearCache: Effect.Effect<void>;
}

export interface BibleDisplayProvider extends BibleDataProvider {
  getPassageDisplay(versionId: string, passageId: string): Effect.Effect<PassageDisplay, ScriptureError>;
}

export class BibleSource extends Context.Service<BibleSource, BibleDataProvider>()("@faith-tools/scripture-inline/data/BibleSource") {}

export const ScriptureErrorCode = Schema.Literals(["invalid_reference", "unavailable", "unsupported", "authentication", "rate_limit", "network", "timeout", "invalid_response"]);
export type ScriptureErrorCode = typeof ScriptureErrorCode.Type;

export class ScriptureError extends Schema.TaggedError<ScriptureError>()("ScriptureError", {
  code: ScriptureErrorCode,
  message: Schema.String,
  requiredDeclaration: Schema.optional(Schema.Literal("noncommercial")),
  cause: Schema.optional(Schema.Defect()),
}) {
  get retryable(): boolean { return this.code === "network" || this.code === "rate_limit"; }
}
