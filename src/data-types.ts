import { Context, Duration, Effect, Schema } from "effect";
import type { PassageDisplay } from "./providers.js";

export const BibleVersion = Schema.Struct({
  id: Schema.NonEmptyString,
  abbreviation: Schema.String,
  title: Schema.String,
  language: Schema.optional(Schema.String),
  languageName: Schema.optional(Schema.String),
});
export type BibleVersion = typeof BibleVersion.Type;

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
export const BibleChapter = Schema.Struct({ passageId: Schema.NonEmptyString, number: Schema.Int.check(Schema.isGreaterThan(0)) });
export type BibleChapter = typeof BibleChapter.Type;

export const ScripturePassage = Schema.Struct({
  provider: Schema.NonEmptyString,
  source: Schema.Struct({ url: Schema.String, versionId: Schema.NonEmptyString }),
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

/** A calendar date, not a UTC timestamp. */
export const CalendarDate = Schema.String.check(
  Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/),
  Schema.makeFilter((value) => {
    const time = Date.parse(`${value}T00:00:00Z`);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
  }),
);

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
  /** Return the provider's publisher footnotes in `notes`. Default: false. */
  includeNotes?: boolean;
};

export type VerseOfTheDayOptions = {
  versionId?: string;
  /** YYYY-MM-DD. Defaults to the runtime's local calendar date when executed. */
  date?: string;
  /** Explicitly use AO Lab's reference calendar with "ao-lab". The "helloao" input is a deprecated alias. */
  calendarSource?: "provider" | "ao-lab" | "helloao";
};

export const SearchCount = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const SearchIntent = Schema.Literals(["unknown", "topical", "text", "reference"]);
const SearchSort = Schema.Literals(["relevance", "canonical", "reverse-canonical"]);
const SearchSettings = Schema.Struct({
  pageSize: Schema.optional(Schema.Int.check(Schema.isGreaterThan(0))),
  intent: Schema.optional(SearchIntent),
  sort: Schema.optional(SearchSort),
  range: Schema.optional(Schema.NonEmptyArray(Schema.String.check(Schema.isPattern(/^[^,\s]+$/)))),
  apiBible: Schema.optional(Schema.Struct({
    fuzziness: Schema.optional(Schema.Literals(["AUTO", "0", "1", "2"])),
    includeVerseText: Schema.optional(Schema.Boolean),
  })),
});
export type SearchSettings = typeof SearchSettings.Type;
export const SearchOptions = Schema.Struct({
  query: Schema.String,
  versionId: Schema.optional(Schema.String),
  cursor: Schema.optional(Schema.NonEmptyString),
  ...SearchSettings.fields,
});
export type SearchOptions<ProviderId extends string = string> = Omit<typeof SearchOptions.Type, "apiBible"> & {
  readonly apiBible?: "api-bible" extends ProviderId ? SearchSettings["apiBible"] : never;
};

export type SearchCapabilities = {
  readonly source: "native" | "local-index";
  readonly referenceQueries: "hint" | "auto" | false;
  readonly intents: readonly (typeof SearchIntent.Type)[];
  readonly sorts: readonly (typeof SearchSort.Type)[];
  readonly rangeFilter: boolean;
  readonly spellingFeedback: boolean;
  readonly total: "when-available" | "never";
  readonly maxPageSize?: number;
  readonly maxQueryLength?: number;
  readonly providerOptions?: readonly "apiBible"[];
};

export const ScriptureSearchResult = Schema.Struct({
  versionId: Schema.NonEmptyString,
  hits: Schema.Array(Schema.Struct({
    sourceId: Schema.NonEmptyString,
    passageId: Schema.optional(Schema.NonEmptyString),
    reference: Schema.optional(Schema.String),
    extra: Schema.optional(Schema.Struct({
      apiBible: Schema.optional(Schema.Struct({
        verseText: Schema.String,
        fumsToken: Schema.NonEmptyString,
      })),
    })),
  })),
  nextCursor: Schema.NullOr(Schema.String),
  total: Schema.optional(SearchCount),
  queryFeedback: Schema.optional(Schema.Struct({
    resolvedIntent: Schema.optional(Schema.String),
    suggestions: Schema.optional(Schema.Array(Schema.String)),
    correctedQuery: Schema.optional(Schema.String),
  })),
});
export type ScriptureSearchResult = typeof ScriptureSearchResult.Type;

/** Data capabilities are separate from the existing custom display-provider contract. */
export interface BibleDataProvider {
  readonly id: string;
  readonly defaultVersionId: string;
  /** Facade discovery/display reuse lifetime. Omitted preserves unbounded reuse. */
  readonly cacheTimeToLive?: Duration.Input;
  /** True when getPassageData returns publisher footnotes in `notes`. */
  readonly notes?: boolean;
  listVersions(): Effect.Effect<BibleVersion[], ScriptureError>;
  listBooks(versionId: string): Effect.Effect<BibleBook[], ScriptureError>;
  listChapters(versionId: string, bookId: string): Effect.Effect<BibleChapter[], ScriptureError>;
  /** Providers with `notes` return `notes` when `includeNotes` is set; others ignore the option. */
  getPassageData(versionId: string, passageId: string, options?: { includeNotes?: boolean }): Effect.Effect<ScripturePassage, ScriptureError>;
  /** Optional native reference calendar. Text is always resolved through getPassageData. */
  getVerseOfTheDay?(date: string): Effect.Effect<DailyVerseReference, ScriptureError>;
  readonly searchCapabilities?: SearchCapabilities;
  /** Internal continuation is opaque to the client facade. */
  search?(versionId: string, query: string, options: SearchSettings, continuation?: string): Effect.Effect<ScriptureSearchResult, ScriptureError>;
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
  cause: Schema.optional(Schema.Defect()),
}) {
  get retryable(): boolean { return this.code === "network" || this.code === "rate_limit"; }
}
