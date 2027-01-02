import { Clock, Duration, Effect, Equal, Schema } from "effect";
import { decodeHTML as decodeEntities } from "entities/decode";
import { BibleBook, BibleVersion, CalendarDate, ScriptureError, type BibleDataProvider, type BibleDisplayProvider, type ScripturePassage } from "./data-types.js";
import { attributionLink, bookId, chapterSlices, escapeHtml, introBook, makeProviderCache, matchesVerseOrder, passageChapters, passageRange, passageReference, providerCache, requestCache, SourceLanguage, textInstructions, tftpBridges, unsupportedIntroduction, validateVerses } from "./data-helpers.js";
import { decodeResponse, httpGetJson, providerBaseUrl, request, requestError, withPromises } from "./runtime.js";
import { pickVerseOfTheDay } from "./providers/ao-lab-verse-of-the-day.js";
import { youversionSearch } from "./providers/youversion-search.js";
import { youversionAudio } from "./providers/youversion-audio.js";
import { audioUrl, catalogAudio, type AudioOptions, type BibleAudio, type BibleRecording, type RecordingOptions } from "./audio.js";
import { aoTerms, localUsage, youVersionAssets, youVersionUsage } from "./usage.js";

export type { BibleVersion } from "./data-types.js";

/** Provider-owned HTML must be safe to insert into a shadow root. */
export type PassageDisplay = {
  html: string;
  /** Verified text replaces unavailable publisher formatting and notes. */
  plainTextFallback?: true;
  /** Plain reference from the selected edition, independent of the interface language. */
  reference?: string;
  version: BibleVersion;
  attribution: string;
  /** Optional safe HTML for linked attribution; plain attribution remains available. */
  attributionHtml?: string;
  /** Optional safe attribution fragments. The renderer never translates the notice itself. */
  credit?: { editionHtml: string; providerHtml: string; warning?: string; inline?: boolean };
  direction?: "ltr" | "rtl";
  containerAttributes?: Readonly<Record<string, string>>;
  stylesheets?: readonly { kind: "bible" | "font"; href: string }[];
  /** Host-owned actual-view reporting. Fetching a display is not a view. */
  reporting?: { kind: "api-bible-fums"; token: string };
  /** Absolute deadline, never renewed on cache hits. */
  cache?: { expiresAt: number };
  instructions?: ScripturePassage["instructions"];
  licenses?: ScripturePassage["licenses"];
  /** Preserved for existing YouVersion scripture-load consumers. */
  yvpBibleVersion?: unknown;
};

/** Both built-in providers and custom providers use this contract. */
export interface BibleProvider {
  readonly id: string;
  readonly defaultVersionId: string;
  /** Native Effect operations, supplied by built-ins. Promise-only custom providers remain supported. */
  readonly effects?: BibleDisplayProvider;
  /** Optional host-owned chapter endpoints for Promise-only browser providers. */
  readonly audio?: {
    listRecordings(options: RecordingOptions): Promise<readonly BibleRecording[]>;
    getAudio(options: AudioOptions): Promise<BibleAudio & {
      delivery: { kind: "stream" };
      scope: Exclude<BibleAudio["scope"], { kind: "clip" }>;
    }>;
  };
  /** Discovery/display reuse lifetime, including custom server bridges. */
  readonly cacheTimeToLive?: Duration.Input;
  getPassage(versionId: string, passageId: string): Promise<PassageDisplay>;
  /** Optional for passage-only custom providers. Required by the version picker. */
  listVersions?(): Promise<BibleVersion[]>;
}

export type ProviderOptions = {
  /** Default: ao-lab. The helloao input is a deprecated alias. YouVersion must be selected explicitly. */
  provider?: "ao-lab" | "helloao" | "youversion" | BibleProvider;
  /** The selected provider's version ID, such as BSB for Free Use Bible API. */
  bibleVersionId?: string;
  yvpPublicAppKey?: string;
  yvpBibleVersionId?: number;
  yvpApiHost?: string;
};

// Shared page defaults for standalone passages and version inputs.
export const providerDefaults: ProviderOptions = {};

const helloaoBooks = decodeResponse(Schema.Struct({ books: Schema.Array(Schema.Struct({
  id: Schema.NonEmptyString, name: Schema.String,
  firstChapterNumber: Schema.Int.check(Schema.isGreaterThan(0)),
  lastChapterNumber: Schema.Int.check(Schema.isGreaterThan(0)),
}).check(Schema.makeFilter(({ firstChapterNumber, lastChapterNumber }) => {
  // Bound catalog allocation independently of the per-request passage limit.
  const count = lastChapterNumber - firstChapterNumber + 1;
  return count > 0 && count <= 1_000;
}))) }));
const editionRights = {
  licenseNotice: Schema.optional(Schema.NullOr(Schema.String)), licenseNotes: Schema.optional(Schema.NullOr(Schema.String)),
  license: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Schema.Union([Schema.Boolean, Schema.String])))),
};
const catalogRights = decodeResponse(Schema.Struct({
  ...editionRights, licenseUrl: Schema.optional(Schema.NullOr(Schema.String)),
  shortName: Schema.optional(Schema.String), englishName: Schema.optional(Schema.String),
  languageName: Schema.optional(Schema.String), languageEnglishName: Schema.optional(Schema.String),
  website: Schema.optional(Schema.NullOr(Schema.String)),
}));
const catalogTranslation = Schema.Struct({
  // Validate publisher metadata only for the selected edition, independently of discovery.
  englishName: Schema.optional(Schema.Unknown),
  license: Schema.optional(Schema.Unknown), licenseUrl: Schema.optional(Schema.Unknown), website: Schema.optional(Schema.Unknown),
  licenseNotice: Schema.optional(Schema.Unknown), licenseNotes: Schema.optional(Schema.Unknown),
  id: Schema.NonEmptyString, name: Schema.String, language: SourceLanguage,
  shortName: Schema.optional(Schema.String), languageName: Schema.optional(Schema.String), languageEnglishName: Schema.optional(Schema.String),
});
const bookIdentity = Schema.Struct({ translationId: Schema.optional(Schema.NonEmptyString) });
const booksIdentity = decodeResponse(Schema.Struct({
  translation: Schema.Struct({ id: Schema.NonEmptyString }), books: Schema.Array(bookIdentity),
}));
const chapterIdentity = decodeResponse(Schema.Struct({
  translation: catalogTranslation, book: bookIdentity,
  thisChapterReference: Schema.Struct({ translationId: Schema.NonEmptyString, book: Schema.NonEmptyString, chapter: Schema.Int }),
}));
const chapterContent = Schema.Array(Schema.Union([
  Schema.Struct({ type: Schema.Literal("verse"), number: Schema.Int, content: Schema.Array(Schema.Union([
    Schema.String,
    // `descriptive` marks a Psalm superscription (or Habakkuk 3:19's closing note) inside a verse.
    Schema.Struct({ text: Schema.String, poem: Schema.optional(Schema.Number), wordsOfJesus: Schema.optional(Schema.Boolean), descriptive: Schema.optional(Schema.Boolean) }),
    Schema.Struct({ noteId: Schema.Number }), Schema.Struct({ heading: Schema.String }), Schema.Struct({ lineBreak: Schema.Literal(true) }),
  ])) }),
  Schema.Struct({ type: Schema.Literals(["heading", "hebrew_subtitle"]), content: Schema.Array(Schema.Union([Schema.String, Schema.Struct({ text: Schema.String }), Schema.Struct({ noteId: Schema.Number })])) }),
  Schema.Struct({ type: Schema.Literal("line_break") }),
]));
const helloaoChapter = decodeResponse(Schema.Struct({
  // Only decode media when requested. Broken audio metadata must not break text.
  thisChapterAudioLinks: Schema.optional(Schema.Unknown),
  thisChapterAudioTimings: Schema.optional(Schema.Unknown),
  numberOfVerses: Schema.optional(Schema.Int),
  translation: Schema.Struct({
    id: Schema.NonEmptyString, name: Schema.String, licenseUrl: Schema.String, website: Schema.optional(Schema.String),
    language: SourceLanguage, shortName: Schema.optional(Schema.String),
    textDirection: Schema.optional(Schema.Literals(["ltr", "rtl"])),
    ...editionRights,
  }),
  book: Schema.Struct({ id: Schema.optional(Schema.String), name: Schema.String }),
  chapter: Schema.Struct({ number: Schema.optional(Schema.Int), content: chapterContent, footnotes: Schema.optional(Schema.Array(Schema.Struct({ noteId: Schema.Number, text: Schema.String }))) }),
}));
const readerLinks = decodeResponse(Schema.Record(Schema.NonEmptyString, audioUrl));
const timingLinks = decodeResponse(Schema.Record(Schema.String, Schema.Unknown));
const isTimingLink = Schema.is(Schema.NonEmptyString);
const readerTimings = decodeResponse(Schema.Struct({
  translationId: Schema.String, bookId: Schema.String, chapterNumber: Schema.Int,
  reader: Schema.String, audioLink: audioUrl, verses: Schema.Array(Schema.Finite),
}));
// The fields AO Lab's daily verse selection reads. The selected verse is checked more strictly below.
const helloaoCalendar = decodeResponse(Schema.Struct({
  verses: Schema.Array(Schema.Struct({
    book: Schema.String, chapter: Schema.Number, verse: Schema.Number, endVerse: Schema.optional(Schema.Number),
    categories: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
    addedIn: Schema.optional(Schema.NullOr(Schema.Number)), removedIn: Schema.optional(Schema.NullOr(Schema.Number)),
  })),
  holidays: Schema.optional(Schema.Array(Schema.Struct({
    id: Schema.String, month: Schema.optional(Schema.NullOr(Schema.Number)), day: Schema.optional(Schema.NullOr(Schema.Number)), dates: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
  }))),
}));
// An empty collection is a 204 with no body.
const youversionList = <S extends Schema.Constraint & { DecodingServices: never }>(item: S) => {
  const decode = decodeResponse(Schema.Struct({ data: Schema.Array(item), next_page_token: Schema.optional(Schema.NullOr(Schema.String)) }));
  return (value: unknown) => decode(value === undefined ? { data: [] } : value);
};
// A 429 asks callers to wait Retry-After seconds. It also has no CORS headers, so a browser sees it
// as a rejected fetch (TypeError). Retrying either adds load while limited.
const youversionRetry = (error: ScriptureError) => error.code !== "rate_limit" && !(error.cause instanceof TypeError);
// YouVersion's display resources. The CSS path is a compatibility major; font 1 is Untitled Serif.
const YOUVERSION_CONTAINER_ATTRIBUTES = Object.freeze({ "data-yv-sdk": "", "data-slot": "yv-bible-renderer" });
const youversionStylesheets = (appKey: string, apiHost?: string) => [
  { kind: "bible" as const, rel: "stylesheet" as const, href: "https://cdn.youversion.com/platform/1/bible.css" },
  { kind: "font" as const, rel: "stylesheet" as const, href: `https://${apiHost || "api.youversion.com"}/v1/fonts/1/stylesheet?app_key=${encodeURIComponent(appKey)}` },
];
/** The version's copyright, or its promotional content when copyright is blank, as YouVersion's display guide specifies. */
const youversionAttribution = (version: { copyright?: string | null; promotional_content?: string | null }) =>
  version.copyright?.trim() ? version.copyright : version.promotional_content?.trim() ? version.promotional_content : undefined;
const YouVersionSummary = Schema.Struct({
  id: Schema.Int.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(Number.MAX_SAFE_INTEGER)),
  localized_title: Schema.String, localized_abbreviation: Schema.String, language_tag: SourceLanguage,
});
const YouVersionBible = Schema.Struct({
  ...YouVersionSummary.fields,
  abbreviation: Schema.optional(Schema.String), title: Schema.optional(Schema.String),
  books: Schema.optional(Schema.Array(Schema.String.check(Schema.isPattern(/^.{3}$/)))),
  youversion_deep_link: Schema.optional(Schema.String.check(Schema.makeFilter((value) => URL.canParse(value)))),
  organization_id: Schema.optional(Schema.NullOr(Schema.String)),
  info: Schema.optional(Schema.NullOr(Schema.String)),
  copyright: Schema.optional(Schema.NullOr(Schema.String)),
  promotional_content: Schema.optional(Schema.NullOr(Schema.String)),
  publisher_url: Schema.optional(Schema.NullOr(Schema.String)),
});
const YouVersionPassage = Schema.Struct({ id: Schema.String, reference: Schema.String, content: Schema.String });

const INSTALLATION_ID_KEY = "x-yvp-installation-id";
// Only the browser's current storage owns the ID. Server-global storage can span readers.
function youversionInstallationId(): string | undefined {
  try {
    const storage = globalThis.window?.localStorage;
    if (!storage) return undefined;
    const existing = storage.getItem(INSTALLATION_ID_KEY);
    if (existing) return existing;
    const created = globalThis.crypto?.randomUUID?.() ?? `yvp-${new Date().toISOString()}-${Math.random().toString(36).slice(2, 10)}`;
    storage.setItem(INSTALLATION_ID_KEY, created);
    return created;
  } catch {
    return undefined;
  }
}

function helloaoAttribution(translation: { name: string; licenseNotice?: string | null; licenseNotes?: string | null; licenseUrl: string; website?: string; catalogLinks?: string[]; licenseLabel?: string; readingConditions?: string }) {
  const notice = translation.licenseNotice?.trim()
    ? [translation.licenseNotice, translation.licenseLabel].filter(Boolean).join(" · ") : translation.licenseLabel && `${translation.name} · ${translation.licenseLabel}`;
  const edition = notice
    ? attributionLink(notice, translation.licenseUrl)
    : attributionLink(translation.name, translation.licenseUrl, "translation");
  const links = [translation.website || "", ...(translation.catalogLinks ?? [])].filter(url => url && !(translation.catalogLinks && url === translation.licenseUrl));
  const website = links.map(url => ` · ${attributionLink("Translation website", url)}`).join("");
  const distinct = links.some(url => url !== translation.licenseUrl);
  const source = "https://bible.helloao.org/docs/";
  const condition = translation.readingConditions ? ` · ${translation.readingConditions}` : "";
  const notes = translation.catalogLinks && translation.licenseNotes ? ` · ${escapeHtml(translation.licenseNotes)}` : "";
  return {
    urls: [translation.licenseUrl, ...links, source].filter(Boolean),
    text: `${notice || `${translation.name}. ${translation.licenseUrl}`}${website ? " · Translation website" : ""} · Source: Free Use Bible API${condition}`,
    attributionHtml: `${edition}${notice ? "" : "."}${website} · Source: ${attributionLink("Free Use Bible API", source)}${condition}${notes}`,
    credit: {
      editionHtml: edition + (distinct ? `<span data-credit="website">${website}</span>` : "") + condition + notes,
      providerHtml: attributionLink("Free Use Bible API", source, "provider"),
      inline: !notice && !distinct,
    },
  };
}

type VersePart = Extract<(typeof chapterContent.Type)[number], { type: "verse" }>["content"][number];
/** One line of a verse: prose that flows inline, a poetry line at an indent level, or a descriptive title. */
type VerseLine = { poem?: number; descriptive?: true; parts: VersePart[] };

/**
 * Splits a verse into lines the way AO Lab's reader does. Each poetry line is its own block,
 * a line break or an indent change starts a new line, and a footnote never splits a line.
 * A run of descriptive text, such as a Psalm superscription split by footnotes, is one line.
 */
function verseLines(content: readonly VersePart[]): VerseLine[] {
  const lines: VerseLine[] = [];
  const leadingNotes: VersePart[] = [];
  let line: VerseLine | undefined;
  let afterNote = false;
  for (const part of content) {
    if (typeof part !== "string" && "noteId" in part) {
      // A note after a line break belongs to the line before it.
      (lines.at(-1)?.parts ?? leadingNotes).push(part);
      afterNote = true;
      continue;
    }
    if (typeof part !== "string" && "lineBreak" in part) {
      line = undefined;
      continue;
    }
    const descriptive = typeof part !== "string" && "text" in part && part.descriptive === true;
    const poem = !descriptive && typeof part !== "string" && "text" in part && part.poem ? part.poem : undefined;
    // Poetry at the same indent continues a line only across a footnote; otherwise it is a new line.
    const continues = line && (descriptive ? line.descriptive
      : !line.descriptive && (poem === undefined ? line.poem === undefined : line.poem === poem && afterNote));
    if (!continues) lines.push(line = { ...(descriptive ? { descriptive } : { poem }), parts: lines.length ? [] : leadingNotes });
    line!.parts.push(part);
    afterNote = false;
  }
  if (!lines.length && leadingNotes.length) lines.push({ parts: leadingNotes });
  return lines;
}

// Scripts that don't separate words with spaces.
const unspacedScript = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\u3000-\u303f\uff00-\uffef]/u;

/**
 * AO Lab stores text parts without their surrounding spaces ("him," + "“Most"), and its reader
 * puts a space between them. Closing punctuation, dashes, and unspaced scripts join directly.
 */
function separator(before: string, after: string): string {
  if (!before || !after || /[\s(\[{“‘—]$/.test(before) || /^[\s,.;:!?…)\]}”’—]/.test(after)) return "";
  return unspacedScript.test(before.at(-1)!) || unspacedScript.test(after[0]!) ? "" : " ";
}

// joinParts marks each footnote's place with its noteId; a selected verse adds its number.
const NOTE_MARK = /\uE000(\d+)(?:\.(\d+))?\uE001/g;
const unmarked = (text: string) => text.replace(NOTE_MARK, "");
const markVerse = (text: string, verse: number) => text.replace(NOTE_MARK, (_, id) => `\uE000${id}.${verse}\uE001`);
const footnoteText = (footnotes: readonly { noteId: number; text: string }[] = []) => new Map(footnotes.map((note) => [note.noteId, note.text.trim()]));

// Lucide "asterisk" (ISC). An SVG, not a text "*", so it renders the same in every script and font.
const NOTE_ICON = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="m18.065 8.496-12.125 7"/><path d="m5.94 8.504 12.125 7"/></svg>';

/**
 * A publisher footnote: a button that opens its note in a popover. Components show it unless
 * `notes="hide"` is set. Custom display providers can emit this markup for their own notes.
 */
export const noteHtml = (label: string, text: string, reference?: string) =>
  `<span class="scripture-note"><button type="button" class="scripture-note-button" aria-expanded="false" aria-label="${escapeHtml(label)}"${reference ? ` data-reference="${escapeHtml(reference)}"` : ""}>${NOTE_ICON}</button><span class="scripture-note-text" role="note">${escapeHtml(text)}</span></span>`;

export const publisherNote = (reference: string, text: string) => noteHtml(`Note for ${reference}`, text, reference);

const youversionMarker = /^(\d+)(?:[-–](\d+))?$/;

// YouVersion metadata and requests use BOOK.INTRO, but its passage response adds a numeric suffix.
const matchesYouVersionId = (requested: string, actual: string) => {
  if (actual === requested) return true;
  const book = introBook(requested);
  if (!book) return false;
  const prefix = `${book}.INTRO`;
  return actual.startsWith(prefix) && /^[1-9]\d*$/.test(actual.slice(prefix.length));
};

// Only replace a recognized numeric suffix. A publisher may use a completely different reference format.
export function noteReference(reference: string, chapter: number, verse: string) {
  if (!youversionMarker.test(verse)) return reference;
  const suffix = new RegExp(` (?:\\d+:\\d+[-–]\\d+:\\d+|${chapter}(:\\d+([-–]\\d+)?)?)$`);
  return suffix.test(reference) ? reference.replace(suffix, ` ${chapter}:${verse}`) : `${reference} (${chapter}:${verse})`;
}

const isVoidTag = (tag: string) => /^<(br|hr|img|wbr)\b/i.test(tag) || tag.endsWith("/>");
const attribute = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"))?.slice(1).find((value) => value !== undefined);
const classesOf = (tag: string) => attribute(tag, "class")?.split(/\s+/) ?? [];
const withoutSpace = (text: string) => text.replace(/\s/g, "");

/** A YouVersion note's text, without its "3:16" reference, as plain text. */
function noteText(html: string): string {
  let text = "";
  const open: string[][] = [];
  for (const token of html.split(/(<[^>]*>)/)) {
    if (!token) continue;
    if (token.startsWith("</")) open.pop();
    else if (token.startsWith("<")) { if (!isVoidTag(token)) open.push(classesOf(token)); }
    else if (!open.some((classes) => classes.includes("fr"))) text += decodeEntities(token);
  }
  return text.replace(/\s+/g, " ").replace(/ ([,.;:!?])/g, "$1").trim();
}

/**
 * Finds each footnote in YouVersion's untransformed passage HTML and places it in the plain
 * text by counting the Scripture characters before it, ignoring whitespace. Verse labels and
 * cross references are not Scripture. If the HTML and text disagree, no note is placed.
 */
function youversionNotes(html: string, text: string, book: string, chapter: number | undefined, expected?: readonly number[], inRange?: (marker: string) => boolean) {
  const found: { verse: string; before: number; html: string }[] = [];
  const markers: number[] = [];
  const open: string[][] = [];
  let verse = "", depth = 0;
  // The Scripture the HTML contains, without whitespace. A note's position is its length so far.
  let scripture = "";
  let note: { verse: string; before: number; html: string; keep: boolean } | undefined;
  for (const token of html.split(/(<[^>]*>)/)) {
    if (!token) continue;
    if (note) {
      if (token.startsWith("</")) depth -= 1;
      else if (token.startsWith("<") && !isVoidTag(token)) depth += 1;
      if (depth > 0) note.html += token;
      else {
        if (note.keep) found.push(note);
        note = undefined;
      }
    } else if (token.startsWith("</")) open.pop();
    else if (token.startsWith("<")) {
      const empty = isVoidTag(token);
      const classes = classesOf(token);
      const number = attribute(token, "v");
      if (classes.includes("yv-n") || (attribute(token, "data-verse-footnote") !== undefined && attribute(token, "data-verse-footnote-content") !== undefined)) {
        if (empty) continue;
        note = { verse, before: scripture.length, html: "", keep: classes.includes("f") || classes.includes("fe") };
        depth = 1;
        continue;
      }
      if (classes.includes("yv-v") && number) {
        const marker = decodeEntities(number).trim();
        if (inRange && !inRange(marker)) return undefined;
        const match = youversionMarker.exec(marker);
        // Cross-chapter slices and text 404s require exact, individual verse markers.
        if (expected && (!match || match[2])) return undefined;
        verse = match ? marker.replace("–", "-") : "";
        if (expected) markers.push(Number(verse));
      }
      if (!empty) open.push(classes);
    } else if (!open.some((classes) => classes.includes("yv-vlbl") || classes.includes("va"))) scripture += withoutSpace(decodeEntities(token));
  }
  // Place notes only when the HTML holds exactly the plain text's Scripture, character for character.
  if (expected && !matchesVerseOrder(markers, expected)) return undefined;
  if (scripture !== withoutSpace(text)) return expected ? undefined : [];
  return found.flatMap((note) => {
    const content = noteText(note.html);
    const passageId = chapter === undefined ? (content ? `${book}.INTRO` : "") : note.verse ? `${book}.${chapter}.${note.verse}` : "";
    if (!content || !passageId) return [];
    let offset = 0;
    for (let seen = 0; seen < note.before && offset < text.length; offset += 1) if (!/\s/.test(text[offset]!)) seen += 1;
    return [{ passageId, offset, text: content }];
  });
}

const partText = (part: VersePart) => (typeof part === "string" ? part : "text" in part ? part.text : undefined);

/** Joins a line's text with AO Lab's spacing. `wrap` renders each part, such as escaping it for HTML. */
function joinParts(parts: readonly VersePart[], wrap: (part: VersePart, text: string) => string = (_, text) => text): string {
  let joined = "";
  let previous = "";
  for (const part of parts) {
    const text = partText(part);
    if (text === undefined) {
      if (typeof part !== "string" && "heading" in part) joined += wrap(part, part.heading);
      if (typeof part !== "string" && "noteId" in part) joined += `\uE000${part.noteId}\uE001`;
      continue;
    }
    const trimmed = text.trim();
    if (!trimmed) continue;
    joined += separator(previous, trimmed) + wrap(part, trimmed);
    previous = trimmed;
  }
  return joined;
}

function partHtml(part: VersePart, text: string): string {
  if (typeof part !== "string" && "heading" in part) return `<span class="scripture-heading">${escapeHtml(text)}</span>`;
  const html = escapeHtml(text);
  return typeof part !== "string" && "wordsOfJesus" in part && part.wordsOfJesus ? `<span class="scripture-jesus">${html}</span>` : html;
}

/**
 * A verse's lines as HTML. Poetry lines and descriptive titles are blocks, so prose lines need a
 * break only between each other. The verse number starts the first Scripture line, after a title.
 */
function verseHtml(content: readonly VersePart[], verseNumber: string): string {
  const label = `<sup class="scripture-verse-number">${verseNumber}</sup> `;
  const lines = verseLines(content);
  const numbered = Math.max(0, lines.findIndex((line) => !line.descriptive));
  return lines.map((line, index) => {
    const html = (index === numbered ? label : "") + joinParts(line.parts, partHtml);
    // A title inside the verse looks like a hebrew_subtitle item; it is Scripture, not a heading.
    if (line.descriptive) return `<span class="scripture-subtitle">${html}</span>`;
    // A poetry line carries its own verse number, so the number hangs in the line's indent.
    if (line.poem !== undefined) return `<span class="scripture-poetry" style="--indent:${line.poem}">${html}</span>`;
    const previous = lines[index - 1];
    return previous && previous.poem === undefined && !previous.descriptive ? `<br>${html}` : html;
  }).join("");
}

export type AOLabOptions = {
  /** HTTP(S) directory containing available_translations.json. Defaults to https://bible.helloao.org/api. */
  baseUrl?: string;
  /** Verify the hosted terms and identity of each credited passage against the catalog. */
  verifyPassage?: boolean;
};

// A snapshot supplies the same chapter payloads without changing the passage renderer.
export function aoLab({ baseUrl, verifyPassage }: AOLabOptions = {}, storedChapter?: (version: string, book: string, chapter: number) => Effect.Effect<unknown, ScriptureError>) {
  // A cache clear must also invalidate strict reads still waiting for a response.
  const cache = verifyPassage ? makeProviderCache() : requestCache();
  const endpoint = baseUrl === undefined ? "https://bible.helloao.org/api" : providerBaseUrl(baseUrl);
  const hosted = endpoint === "https://bible.helloao.org/api";
  const helloaoGet = (operation: string, url: string) => {
    // encodeURIComponent leaves dot segments intact, and URL parsing would resolve them.
    if (/\/\.{1,2}\//.test(url)) return Effect.fail(new ScriptureError({ code: "unavailable", message: "Use a Free Use Bible API translation identifier." }));
    return httpGetJson(operation, url, {
      // Reject redirected catalogs via the status check, including on Workers without redirect: error.
      redirect: hosted && (verifyPassage || operation === "helloao.translations") ? "manual" : baseUrl !== undefined ? "error" : undefined,
      check: ({ status }) => status >= 200 && status < 300 ? undefined : requestError(new Error(`Failed request to ${url}. Status: ${status}`)),
    });
  };
  const chapterUrl = (versionId: string, book: string, number: number) => `${endpoint}/${encodeURIComponent(versionId)}/${encodeURIComponent(book)}/${number}.json`;
  const calendarUrl = `${endpoint}/d/verse-of-the-day/verses.json`;
  const books = (versionId: string) => cache.get(JSON.stringify(["books", versionId]), () => Effect.gen(function*() {
    const raw = yield* helloaoGet("helloao.books", `${endpoint}/${encodeURIComponent(versionId)}/books.json`);
    if (verifyPassage) {
      const identity = yield* booksIdentity(raw);
      if (identity.translation.id !== versionId || identity.books.some(b => b.translationId !== undefined && b.translationId !== versionId)) {
        return yield* new ScriptureError({ code: "invalid_response", message: "Book metadata belongs to a different edition." });
      }
    }
    return yield* helloaoBooks(raw);
  }));
  const selection = (versionId: string, passageId: string, noncommercial = false) => passageChapters(passageId, versionId,
    Effect.fnUntraced(function*(book, number) {
      // The catalog and chapter can be evicted independently. Check even on chapter hits.
      if (!verifyPassage) return yield* chapter(versionId, book, number);
      const { version, rights, sourceLanguage } = yield* edition(versionId);
      const { passageIssue, licenseLabel, usage, readingConditions } = aoTerms(version, rights, hosted);
      if (passageIssue) return yield* new ScriptureError({ code: "unsupported", message: passageIssue });
      if (usage.commercial.status === "prohibited" && noncommercial !== true) {
        return yield* new ScriptureError({ code: "unsupported", requiredDeclaration: "noncommercial",
          message: `${licenseLabel ?? "This edition"}: Confirm a noncommercial purpose for this reading.` });
      }
      const payload = yield* chapter(versionId, book, number);
      const { translation } = payload;
      if (translation.name !== version.title || new Intl.Locale(translation.language).toString() !== new Intl.Locale(sourceLanguage).toString()
          || !Equal.equals(translation.license, rights.license) || translation.licenseUrl !== rights.licenseUrl
          || (translation.licenseNotice || "") !== (rights.licenseNotice || "") || (translation.licenseNotes || "") !== (rights.licenseNotes || "")) {
        return yield* new ScriptureError({ code: "invalid_response", message: "The edition or credit changed since the catalog check." });
      }
      const catalogLinks = rights.website && rights.website !== translation.website && rights.website !== translation.licenseUrl ? [rights.website] : [];
      return { ...payload, translation: { ...translation, catalogLinks, licenseLabel, readingConditions } };
    }));
  const chapter = (versionId: string, book: string, number: number) =>
    cache.get(JSON.stringify(["chapter", versionId, book, number]), () => Effect.gen(function*() {
      const url = chapterUrl(versionId, book, number);
      const payload = storedChapter ? storedChapter(versionId, book, number) : helloaoGet("helloao.chapter", url);
      const raw = yield* payload;
      const result = yield* helloaoChapter(raw);
      if (verifyPassage) {
        // Decode the full identity here: ordinary chapter rendering only needs a subset.
        const { translation, book: metadata, thisChapterReference: ref } = yield* chapterIdentity(raw);
        const rights = yield* catalogRights(translation);
        if (ref.translationId !== versionId || ref.book !== book || ref.chapter !== number
          || (metadata.translationId !== undefined && metadata.translationId !== versionId)
          || aoTerms(version(translation), rights, hosted).passageIssue) {
          return yield* new ScriptureError({ code: "invalid_response", message: "Could not verify the chapter identity or terms." });
        }
      }
      if (result.translation.id !== versionId || ((verifyPassage || result.book.id !== undefined) && result.book.id !== book)
        || ((verifyPassage || result.chapter.number !== undefined) && result.chapter.number !== number)) {
        return yield* new ScriptureError({ code: "invalid_response", message: "Free Use Bible API returned a different edition, book or chapter." });
      }
      const numbers = result.chapter.content.filter((item) => item.type === "verse").map((item) => item.number);
      // Numbering can skip verses or repeat a verse across several fragments.
      if (numbers.some((number, index) => index > 0 && number < numbers[index - 1])) {
        return yield* new ScriptureError({ code: "invalid_response", message: "Free Use Bible API returned verses out of order." });
      }
      if (result.numberOfVerses !== undefined && result.numberOfVerses !== new Set(numbers).size) {
        return yield* new ScriptureError({ code: "invalid_response", message: "Free Use Bible API's chapter does not match its declared verse count." });
      }
      const bridges = endpoint === "https://bible.helloao.org/api" && versionId === "por_tft" ? tftpBridges(book, number, numbers) : [];
      return { ...result, name: result.book.name || book, numbers, bridges, url };
    }));
  const catalog = () => cache.get("translations", () => helloaoGet("helloao.translations", `${endpoint}/available_translations.json`).pipe(Effect.flatMap(decodeResponse(Schema.Struct({ translations: Schema.Array(catalogTranslation) })))));
  const version = (translation: typeof catalogTranslation.Type) => ({
    id: translation.id, abbreviation: translation.shortName || translation.id, title: translation.name,
    language: new Intl.Locale(translation.language).language,
    languageName: translation.languageEnglishName || translation.languageName || translation.language,
  });
  const edition = Effect.fn("helloao.edition")(function*(id: string) {
    const matches = (yield* catalog()).translations.filter(t => t.id === id);
    if (matches.length > 1) return yield* new ScriptureError({ code: "invalid_response", message: "Ambiguous Free Use Bible API edition." });
    const [item] = matches;
    if (!item) return yield* new ScriptureError({ code: "unavailable", message: "Unknown Free Use Bible API edition." });
    return { version: version(item), rights: yield* catalogRights(item), sourceLanguage: item.language };
  });
  const recordings = Effect.fn("helloao.recordings")(function*(versionId: string, chapterId: string) {
    const { book, parts: [{ payload, number }] } = yield* selection(versionId, chapterId);
    const links = yield* readerLinks(payload.thisChapterAudioLinks ?? {});
    const advertised = yield* timingLinks(payload.thisChapterAudioTimings ?? {}).pipe(Effect.catch(() => Effect.succeed(undefined)));
    return Object.entries(links).map(([reader, url]) => {
      const hasTimings = advertised && Object.hasOwn(advertised, reader);
      const hint = hasTimings && !isTimingLink(advertised[reader]) ? undefined : hasTimings;
      return { recording: { recordingId: reader, title: reader, hasTimings: hint }, url, payload, book, number };
    });
  });
  const effects: BibleDisplayProvider & { readonly id: "helloao" } = {
    id: "helloao",
    defaultVersionId: "BSB",
    // A facade display hit would bypass the adapter's current catalog decision.
    cacheTimeToLive: verifyPassage ? Duration.zero : undefined,
    audio: catalogAudio(recordings, Effect.fn("helloao.audioTimings")(function*({ recording, url, payload, book, number }, chapterId) {
      const delivery = { kind: "stream", sources: [{ format: "mp3", url }] } as const;
      const reader = recording.recordingId;
      const covered = !storedChapter && endpoint === "https://bible.helloao.org/api"
        && ["BSB", "AAB"].includes(payload.translation.id) && ["david", "hays", "souer"].includes(reader)
        && url === `https://audio.bible.helloao.org/api/BSB/${chapterId.replace(".", "/")}/audio/${reader}.mp3`;
      const playback = covered ? { status: "allowed" as const, recordingTitle: "Berean Standard Bible", copyrightUrl: "https://berean.bible/terms.htm" } : undefined;
      if (!recording.hasTimings) return { delivery, playback, timings: [] };
      // Build on the configured origin, never follow an upstream-controlled timing URL.
      const path = payload.url.replace(/\.json$/, () => `.${encodeURIComponent(reader)}.audioTimings.json`);
      const data = yield* helloaoGet("helloao.audioTimings", path).pipe(Effect.flatMap(readerTimings), Effect.catch(() => Effect.succeed(undefined)));
      const verses = [...new Set(payload.numbers)];
      if (!data || data.translationId !== payload.translation.id || data.bookId !== book || data.chapterNumber !== number
        || data.reader !== reader || data.audioLink !== url || data.verses.length !== verses.length) return { delivery, playback, timings: [] };
      const starts = data.verses.map(seconds => Math.round(seconds * 1000));
      return { delivery, playback, timings: starts.map((startMs, i) => {
        const first = verses[i];
        const last = payload.bridges.find(([start]) => start === first)?.[1] ?? first;
        const passageId = Array.from({ length: last - first + 1 }, (_, offset) => `${chapterId}.${first + offset}`).join("+");
        return { passageId, startMs, endMs: starts[i + 1] ?? null };
      }) };
    })),
    crossChapter: true,
    notes: true,
    clearCache: cache.clear,
    getVerseOfTheDay: Effect.fn("helloao.getVerseOfTheDay")(function*(date) {
      yield* Schema.decodeUnknownEffect(CalendarDate)(date).pipe(Effect.mapError((cause) => new ScriptureError({ code: "invalid_reference", message: "Use a valid YYYY-MM-DD calendar date.", cause })));
      const calendar = yield* helloaoGet("helloao.verseOfTheDay", calendarUrl).pipe(Effect.flatMap(helloaoCalendar));
      const selected = yield* decodeResponse(Schema.NullOr(Schema.Struct({
        book: Schema.NonEmptyString, chapter: Schema.Int.check(Schema.isGreaterThan(0)),
        verse: Schema.Int.check(Schema.isGreaterThan(0)), endVerse: Schema.optional(Schema.Int.check(Schema.isGreaterThan(0))),
      })))(pickVerseOfTheDay(calendar.verses, date, calendar.holidays));
      if (!selected) return yield* new ScriptureError({ code: "unavailable", message: "The daily verse calendar has no selection for this date." });
      return {
        passageId: `${selected.book}.${selected.chapter}.${selected.verse}${selected.endVerse === undefined ? "" : `-${selected.endVerse}`}`,
        sourceUrl: calendarUrl,
      };
    }),
    listBooks: Effect.fn("helloao.listBooks")(function*(versionId) {
      const result = yield* books(versionId);
      return result.books.map((book) => ({ id: book.id, title: book.name }));
    }),
    listChapters: Effect.fn("helloao.listChapters")(function*(versionId, book) {
      // Free Use Bible API has no separate book introduction resource.
      yield* bookId(book);
      const result = yield* books(versionId);
      const available = result.books.find((item) => item.id === book);
      if (!available) return yield* new ScriptureError({ code: "unavailable", message: "Book is not available in this version." });
      return Array.from({ length: available.lastChapterNumber - available.firstChapterNumber + 1 }, (_, i) => {
        const number = available.firstChapterNumber + i;
        return { number, passageId: `${book}.${number}` };
      });
    }),
    getPassageData: Effect.fn("helloao.getPassageData")(function*(versionId, passageId, options) {
      if (introBook(passageId)) return yield* unsupportedIntroduction();
      const { book, parts, source, reference, resolvedId } = yield* selection(versionId, passageId, options?.noncommercial);
      const notes: { passageId: string; offset: number; text: string }[] = [];
      let plain = "";
      for (const { payload: result, number: chapter, includes } of parts) {
        if (chapter !== parts[0].number) plain += "\n\n";
        // A Psalm title or paragraph break belongs to the verse after it, so it shows only with that verse.
        let text = "";
        let titles: string[] = [];
        let paragraph = false;
        let last: VerseLine | undefined;
        // A descriptive title is set apart by a blank line, like a hebrew_subtitle title.
        const lineBreak = (before: VerseLine, after: VerseLine) =>
          before.descriptive || after.descriptive ? "\n\n" : before.poem !== undefined || after.poem !== undefined ? "\n" : undefined;
        for (const item of result.chapter.content) {
          if (item.type === "hebrew_subtitle") titles.push(joinParts(item.content));
          else if (item.type === "line_break") paragraph = true;
          else if (item.type === "verse") {
            const lines = verseLines(item.content.filter(part => typeof part === "string" || !("heading" in part)));
            if (includes(item.number) && lines.length) {
              const verse = markVerse(lines.map((line, index) => (index ? lineBreak(lines[index - 1]!, line) ?? "\n" : "") + joinParts(line.parts)).join(""), item.number);
              const words = unmarked(verse);
              if (!words && !titles.length) {
                // A note-only marker must not introduce or consume a paragraph break.
                text += verse;
                continue;
              }
              const previous = unmarked(text);
              if (previous) text += paragraph ? "\n\n" : (last && lineBreak(last, lines[0]!)) ?? separator(previous, words);
              text += markVerse(titles.map((title) => `${title}\n\n`).join(""), item.number) + verse;
              last = lines.at(-1);
            }
            titles = [];
            paragraph = false;
          }
        }
        // Take the note marks out of the text, keeping where each note belongs.
        const footnotes = footnoteText(result.chapter.footnotes);
        const marked = text.trim();
        let index = 0;
        for (const match of marked.matchAll(NOTE_MARK)) {
          plain += marked.slice(index, match.index);
          index = match.index + match[0].length;
          const note = footnotes.get(Number(match[1]));
          if (note) notes.push({ passageId: `${book}.${chapter}.${match[2]}`, offset: plain.length, text: note });
        }
        plain += marked.slice(index);
      }
      const translation = parts[0].payload.translation;
      const { text, urls } = helloaoAttribution(translation);
      return {
        provider: "helloao",
        source,
        requestedPassageId: passageId,
        passageId: resolvedId,
        reference,
        text: plain,
        notes,
        version: {
          id: translation.id,
          title: translation.name,
          abbreviation: translation.shortName || translation.id,
          language: new Intl.Locale(translation.language).language,
          sourceLanguage: translation.language,
        },
        attribution: { text, urls },
        licenses: translation.licenseUrl || translation.license ? [{ url: translation.licenseUrl, ...(translation.license ? { restrictions: { ...translation.license } } : {}) }] : [],
        numbering: "unknown",
        display: { format: "text", whitespace: "pre-wrap", attributionPlacement: "after-passage", direction: translation.textDirection, language: translation.language },
        instructions: [
          ...textInstructions(),
          ...(translation.licenseNotes ? [{ code: "translation-license-notes", level: "notice" as const, appliesTo: "all" as const, text: translation.licenseNotes }] : []),
        ],
      };
    }),
    getUsage: Effect.fn("helloao.getUsage")(function*(id) {
      const { version, rights } = yield* edition(id);
      return aoTerms(version, rights, hosted).usage;
    }),
    listVersions: Effect.fn("helloao.listVersions")(function*() {
      return (yield* catalog()).translations.map(version);
    }),
    getPassageDisplay: Effect.fn("helloao.getPassageDisplay")(function*(versionId, passageId) {
      if (introBook(passageId)) return yield* unsupportedIntroduction();
      const { book, parts, reference } = yield* selection(versionId, passageId);
      const html = parts.map(({ payload: result, number, includes }) => {
        // Headings, Psalm titles, and paragraph breaks belong to the verse after them, in chapter
        // order, as in AO Lab's reader. Each shows only when that verse is selected, so a range
        // never includes the next section's heading. A paragraph break never leads the passage.
        let before = "";
        let html = "";
        const footnotes = footnoteText(result.chapter.footnotes);
        for (const item of result.chapter.content) {
          if (item.type === "heading") before += `<h3 class="scripture-heading">${joinParts(item.content, partHtml)}</h3>`;
          else if (item.type === "hebrew_subtitle") before += `<p class="scripture-subtitle">${joinParts(item.content, partHtml)}</p>`;
          else if (item.type === "line_break") before += html ? `<div class="scripture-break"></div>` : "";
          else if (item.type === "verse") {
            if (includes(item.number)) {
              const bridge = result.bridges.find(([first]) => first === item.number);
              const label = bridge ? bridge.join("-") : String(item.number);
              const address = item.number > 0 && Number.isSafeInteger(item.number) && item.content.some((part) => partText(part)?.trim())
                ? ` data-scripture-passage-id="${book}.${number}.${label}"` : "";
              html += `${before}<span class="scripture-verse"${address}>${verseHtml(item.content, label)}</span> `.replace(NOTE_MARK, (_, id) => {
                const note = footnotes.get(Number(id));
                return note ? publisherNote(`${result.name} ${number}:${label}`, note) : "";
              });
            }
            before = "";
          }
        }
        return html;
      }).join('<div class="scripture-break"></div>');
      const translation = parts[0].payload.translation;
      const attribution = helloaoAttribution(translation);
      return {
        html,
        reference,
        version: { id: translation.id, abbreviation: translation.shortName || translation.id, title: translation.name },
        attribution: attribution.text,
        attributionHtml: attribution.attributionHtml,
        credit: attribution.credit,
        direction: translation.textDirection,
        containerAttributes: { class: "scripture-bible", lang: new Intl.Locale(translation.language).toString() },
      };
    }),
  };
  return { provider: withPromises(effects), edition };
}

export function createAOLabProvider(options: AOLabOptions = {}) {
  return aoLab(options).provider;
}

export const { provider: aoLabProvider, edition: aoLabEdition } = aoLab();

/** @deprecated Use createAOLabProvider instead. */
export const createHelloAOProvider = createAOLabProvider;

/** @deprecated Use aoLabProvider instead. */
export const helloaoProvider = aoLabProvider;

/** Calls YouVersion's REST API directly. No YouVersion requests run unless a page selects this provider. */
export function createYouVersionProvider(options: Pick<ProviderOptions, "yvpPublicAppKey" | "yvpApiHost">) {
  return youVersionProvider(options);
}

/** Only the SDK's server renderer can supply markup for notes outside a shadow root. */
export function youVersionProvider({ yvpPublicAppKey, yvpApiHost }: Pick<ProviderOptions, "yvpPublicAppKey" | "yvpApiHost">, serverNote?: typeof publisherNote) {
  const VersionId = Schema.String.check(Schema.isPattern(/^[1-9]\d*$/), Schema.makeFilter((id) => Number.isSafeInteger(Number(id)) || "Use a safe integer version ID."));
  const api = `https://${yvpApiHost || "api.youversion.com"}/v1`;
  const connection = Effect.fnUntraced(function*(versionId?: string) {
    if (!yvpPublicAppKey?.trim()) return yield* new ScriptureError({ code: "authentication", message: "The YouVersion provider needs a public app key." });
    if (versionId !== undefined) yield* Schema.decodeUnknownEffect(VersionId)(versionId).pipe(Effect.mapError((cause) => new ScriptureError({ code: "unavailable", message: "Set a positive YouVersion Bible version ID.", cause })));
    return yvpPublicAppKey;
  });
  // Usage reporting: Bible SDK identifies itself as its own client and keeps YouVersion's installation ID rules.
  const get = Effect.fnUntraced(function*(operation: string, path: string, query?: Record<string, string | readonly string[] | undefined>, language?: string) {
    const url = yield* Effect.try({
      try: () => new URL(`${api}${path}`),
      catch: (cause) => new ScriptureError({ code: "unavailable", message: "Invalid YouVersion API host.", cause }),
    });
    for (const [key, value] of Object.entries(query ?? {})) for (const item of value === undefined ? [] : [value].flat()) url.searchParams.append(key, item);
    return yield* httpGetJson(operation, url.href, {
      retry: youversionRetry,
      setHeaders(headers) {
        if (language) headers.set("Accept-Language", language);
        headers.set("X-YVP-App-Key", yvpPublicAppKey!);
        headers.set("X-YVP-Sdk", `BibleSDK=${__BIBLE_SDK_VERSION__}`);
        const id = youversionInstallationId();
        if (id) headers.set(INSTALLATION_ID_KEY, id);
        else headers.delete(INSTALLATION_ID_KEY);
      },
    });
  });
  const bible = (versionId: string) => get("youversion.version", `/bibles/${versionId}`).pipe(
    Effect.flatMap(decodeResponse(YouVersionBible.check(Schema.makeFilter((version) => String(version.id) === versionId)))),
  );
  const passage = (versionId: string, passageId: string, format: "text" | "html", headings: boolean, notes: boolean) =>
    get(`youversion.${format}`, `/bibles/${versionId}/passages/${encodeURIComponent(passageId)}`, { format, include_headings: String(headings), include_notes: String(notes) })
      .pipe(
        // Only display HTML can be absent. Still require a matching ID and valid reference.
        Effect.map(raw => headings && raw && typeof raw === "object" && (!("content" in raw) || raw.content === null) ? { ...raw, content: "" } : raw),
        Effect.flatMap(decodeResponse(YouVersionPassage.check(Schema.makeFilter((passage) => matchesYouVersionId(passageId, passage.id))))),
      );
  const missingAttribution = () => new ScriptureError({ code: "unavailable", message: "This Bible version has no display attribution." });
  const selection = Effect.fnUntraced(function*(versionId: string, passageId: string, display: boolean) {
    const range = yield* passageRange(passageId, true);
    const appKey = yield* connection(versionId);
    const { book, endChapter } = range;
    const parts = yield* Effect.forEach(chapterSlices(range), ({ chapter, first, last }) => Effect.gen(function*() {
      if (!endChapter && display) return { chapter, id: passageId, expected: undefined };
      const verses = yield* get("youversion.verses", `/bibles/${versionId}/books/${book}/chapters/${chapter}/verses`).pipe(Effect.flatMap(youversionList(Schema.Struct({ id: Schema.String }))));
      const numbers = verses.data.map((verse) => Number(verse.id));
      yield* validateVerses(numbers, first, last);
      if (!endChapter) return { chapter, id: passageId, expected: undefined };
      if (verses.next_page_token || numbers.some((n, i) => !Number.isSafeInteger(n) || n < 1 || (i > 0 && n <= numbers[i - 1]))) {
        return yield* new ScriptureError({ code: "invalid_response", message: "YouVersion returned incomplete or inconsistent chapter numbering." });
      }
      const expected = numbers.filter((n) => (first === undefined || n >= first) && (last === undefined || n <= last));
      const id = `${book}.${chapter}.${expected[0]}${expected.length > 1 ? `-${expected.at(-1)}` : ""}`;
      return { chapter, id, expected };
    }));
    const reference = (label: string) => {
      if (!endChapter) return label;
      const name = label.match(/^(.+) \d+:\d+(?:[-–]\d+)?$/)?.[1];
      return passageReference(name ?? book, range);
    };
    // A single chapter may omit markers or combine verses. Reject only explicit contradictions.
    const { first, last } = range;
    const inRange = endChapter ? undefined : (marker: string) => {
      const match = youversionMarker.exec(marker.trim());
      if (!match) return true;
      const start = Number(match[1]), end = Number(match[2] ?? match[1]);
      if (match[1].startsWith("0") || match[2]?.startsWith("0") || !Number.isSafeInteger(end) || end < start) return false;
      return first === undefined || (start <= last! && end >= first);
    };
    return { appKey, book, parts, reference, inRange };
  });
  const passageInstructions = (): ScripturePassage["instructions"] => {
    const usage = youVersionUsage();
    return [
      ...textInstructions(),
      { code: "youversion-commercial-use", level: "required", appliesTo: "all", text: `${usage.commercial.reason} fetch.bible usage flags do not apply.`, urls: ["https://www.youversion.com/platform", "https://platform.youversion.com/terms"] },
      { code: "youversion-ai-use", level: "required", appliesTo: "all", text: `${usage.ai.prompt.reason} ${usage.ai.training.reason} The terms separately permit AI-assisted engineering and content generation subject to their stated conditions; review the full terms.`, urls: ["https://platform.youversion.com/terms"] },
      { code: "youversion-terms", level: "required", appliesTo: "all", text: "Follow your YouVersion account and content agreements. No persistent caching or offline rights are established. Attribution is refreshed on every data/display request. Official browser examples expose an app key, while general terms require confidential credentials: confirm the policy for your browser-intended public app key and never expose private credentials. Preserve built-in reporting; confirm reporting requirements for your application.", urls: ["https://platform.youversion.com/terms", "https://developers.youversion.com/guides/display-bible-html"] },
      { code: "youversion-native-html", level: "required", appliesTo: "html", text: "If you request native HTML through the display provider, apply its returned containerAttributes and stylesheets. Load Untitled Serif from the YouVersion Fonts API; do not download or self-host its font files. These HTML resources are not required to interpret the plain-text result.", urls: ["https://developers.youversion.com/guides/display-bible-html"] },
    ];
  };
  const dataResult = ({
    versionId, version, appKey, attribution, requestedPassageId, passageId, reference, text, notes, includeNotes,
  }: {
    versionId: string; version: typeof YouVersionBible.Type; appKey: string; attribution: string;
    requestedPassageId: string; passageId: string; reference: string; text: string;
    notes: { passageId: string; offset: number; text: string }[]; includeNotes: boolean;
  }): ScripturePassage => ({
    provider: "youversion", source: { url: api, versionId },
    requestedPassageId, passageId, reference, text,
    ...(includeNotes ? { notes } : {}),
    version: { id: String(version.id), title: version.localized_title, abbreviation: version.localized_abbreviation, language: version.language_tag, sourceLanguage: version.language_tag },
    attribution: { text: attribution, urls: version.publisher_url ? [version.publisher_url] : [] },
    licenses: [], numbering: "unknown",
    display: {
      format: "text", whitespace: "pre-wrap", attributionPlacement: "after-passage", language: version.language_tag,
      nativeHtml: { containerAttributes: YOUVERSION_CONTAINER_ATTRIBUTES, stylesheets: youversionStylesheets(appKey, yvpApiHost) },
    },
    instructions: passageInstructions(),
  });
  const effects: BibleDisplayProvider & { readonly id: "youversion" } = {
    id: "youversion",
    defaultVersionId: "3034",
    crossChapter: true,
    introductions: true,
    search: youversionSearch(connection, get),
    audio: youversionAudio(connection, get, api),
    cacheTimeToLive: Duration.zero,
    notes: true,
    clearCache: Effect.void,
    getUsage: Effect.fn("youversion.getUsage")(function*(id) {
      yield* connection(id);
      const item = yield* bible(id);
      const version = { id, title: item.localized_title, abbreviation: item.localized_abbreviation, language: item.language_tag };
      const notice = youversionAttribution(item) || "Check the publisher notice before display.";
      return yvpApiHost && yvpApiHost !== "api.youversion.com"
        ? localUsage("youversion", version, notice, item.publisher_url ? [{ label: "Publisher", url: item.publisher_url }] : [],
          ` Requests include the public app key, SDK version and browser installation ID when available.${youVersionAssets}`)
        : { version, ...youVersionUsage(notice, item.publisher_url) };
    }),
    getVerseOfTheDay: Effect.fn("youversion.getVerseOfTheDay")(function*(date) {
      yield* Schema.decodeUnknownEffect(CalendarDate)(date).pipe(Effect.mapError((cause) => new ScriptureError({ code: "invalid_reference", message: "Use a valid YYYY-MM-DD calendar date.", cause })));
      const now = new Date(yield* Clock.currentTimeMillis);
      const year = Number(date.slice(0, 4));
      if (year !== now.getFullYear()) return yield* new ScriptureError({ code: "unsupported", message: "YouVersion's daily verse API has no year parameter. Only dates in the runtime's current year are supported." });
      const day = 1 + (Date.parse(`${date}T00:00:00Z`) - Date.UTC(year, 0, 1)) / 86_400_000;
      yield* connection();
      const selected = yield* get("youversion.verseOfTheDay", `/verse-of-the-days/${day}`).pipe(
        Effect.flatMap(decodeResponse(Schema.Struct({ day: Schema.Literal(day), passage_id: Schema.NonEmptyString }))),
      );
      return { passageId: selected.passage_id, sourceUrl: `${api}/verse-of-the-days/${day}` };
    }),
    listBooks: Effect.fn("youversion.listBooks")(function*(versionId) {
      yield* connection(versionId);
      const books = yield* get("youversion.books", `/bibles/${versionId}/books`).pipe(Effect.flatMap(youversionList(Schema.Struct({ id: Schema.String, title: Schema.String }))));
      return books.data.map((book) => ({ id: book.id, title: book.title }));
    }),
    listChapters: Effect.fn("youversion.listChapters")(function*(versionId, book) {
      yield* bookId(book);
      yield* connection(versionId);
      const [chapters, info] = yield* Effect.all([
        get("youversion.chapters", `/bibles/${versionId}/books/${book}/chapters`).pipe(Effect.flatMap(youversionList(Schema.Struct({ id: Schema.String, passage_id: Schema.String })))),
        get("youversion.book", `/bibles/${versionId}/books/${book}`).pipe(Effect.flatMap(decodeResponse(Schema.Struct({
          id: Schema.NonEmptyString,
          intro: Schema.optional(Schema.NullOr(Schema.Struct({ passage_id: Schema.NonEmptyString }))),
        })))),
      ], { concurrency: 2 });
      if (info.id !== book) return yield* new ScriptureError({ code: "invalid_response", message: "YouVersion returned a different book." });
      if (info.intro && info.intro.passage_id !== `${book}.INTRO`) {
        return yield* new ScriptureError({ code: "invalid_response", message: "YouVersion returned an invalid book introduction." });
      }
      return [
        ...(info.intro ? [{ passageId: info.intro.passage_id, kind: "intro" as const }] : []),
        ...chapters.data.map((chapter) => ({ number: Number(chapter.id), passageId: chapter.passage_id })),
      ];
    }),
    getPassageData: Effect.fn("youversion.getPassageData")(function*(versionId, passageId, options) {
      const intro = introBook(passageId);
      if (intro) {
        const appKey = yield* connection(versionId);
        const [text, markup, version] = yield* Effect.all([
          passage(versionId, passageId, "text", false, false),
          options?.includeNotes ? passage(versionId, passageId, "html", false, true) : Effect.succeed(undefined),
          bible(versionId),
        ], { concurrency: 3 });
        if (!text.reference.trim()) return yield* new ScriptureError({ code: "invalid_response", message: "YouVersion returned an empty passage reference." });
        const attribution = youversionAttribution(version);
        if (!attribution) return yield* missingAttribution();
        const notes = markup ? youversionNotes(markup.content, text.content, intro, undefined) ?? [] : [];
        return dataResult({
          versionId, version, appKey, attribution, requestedPassageId: passageId, passageId,
          reference: text.reference, text: text.content, notes, includeNotes: options?.includeNotes ?? false,
        });
      }
      const { appKey, book, parts, reference, inRange } = yield* selection(versionId, passageId, false);
      const [chapters, version] = yield* Effect.all([
        Effect.forEach(parts, ({ chapter, id, expected }) => Effect.gen(function*() {
          const markup = Effect.result(passage(versionId, id, "html", false, true));
          const [plain, noted] = yield* Effect.all([
            Effect.result(passage(versionId, id, "text", false, false)),
            // Plain text carries no verse boundaries. Verify each chapter against marked HTML.
            expected || options?.includeNotes ? markup : Effect.succeed(undefined),
          ], { concurrency: 2 });
          if (plain._tag === "Failure") {
            // A listed single verse can have a footnote in HTML but no text resource (BLT Matthew 17:21).
            const error = plain.failure;
            if (!/^[^.]+\.\d+\.\d+$/.test(id) || !Schema.is(Schema.Struct({ status: Schema.Literal(404) }))(error.cause)) return yield* error;
            const result = noted ?? (yield* markup);
            if (result._tag === "Failure") return yield* (result.failure.code === "invalid_response" ? error : result.failure);
            const html = result.success;
            const notes = youversionNotes(html.content, "", book, chapter, [Number(id.split(".")[2])], inRange);
            if (!notes || !notes.length) return yield* error;
            return { text: { ...html, content: "" }, notes: options?.includeNotes ? notes : [] };
          }
          const text = plain.success;
          if (noted?._tag === "Failure") return yield* noted.failure;
          const notes = noted ? youversionNotes(noted.success.content, text.content, book, chapter, expected, inRange) : [];
          if (!notes) return yield* new ScriptureError({ code: "invalid_response", message: "YouVersion text and verse markers do not confirm the requested range." });
          return { text, notes: options?.includeNotes ? notes : [] };
        })),
        bible(versionId),
      ], { concurrency: 2 });
      const attribution = youversionAttribution(version);
      if (!attribution) return yield* missingAttribution();
      let text = "";
      const notes = chapters.flatMap((part, index) => {
        if (index) text += "\n\n";
        const adjusted = part.notes.map((note) => ({ ...note, offset: note.offset + text.length }));
        text += part.text.content;
        return adjusted;
      });
      return dataResult({
        versionId, version, appKey, attribution, requestedPassageId: passageId,
        passageId: parts.length === 1 ? chapters[0].text.id : passageId,
        reference: reference(chapters[0].text.reference), text, notes, includeNotes: options?.includeNotes ?? false,
      });
    }),
    listVersions: Effect.fn("youversion.listVersions")(function*() {
      yield* connection();
      const languages = new Intl.DisplayNames(["en"], { type: "language" });
      const versions: BibleVersion[] = [];
      const seen = new Set<string>();
      let pageToken: string | null = null;
      do {
        const page: { readonly data: readonly { readonly id: number; readonly localized_abbreviation: string; readonly localized_title: string; readonly language_tag: string }[]; readonly next_page_token?: string | null } = yield* get("youversion.versions", "/bibles", {
          "language_ranges[]": "*", page_size: "99",
          "fields[]": ["id", "localized_abbreviation", "localized_title", "language_tag"],
          page_token: pageToken || undefined,
        }).pipe(Effect.flatMap(youversionList(YouVersionSummary)));
        versions.push(...page.data.map((version) => ({
          id: String(version.id), abbreviation: version.localized_abbreviation, title: version.localized_title,
          language: version.language_tag, languageName: languages.of(version.language_tag),
        })));
        pageToken = page.next_page_token ?? null;
        if (pageToken && seen.has(pageToken)) return yield* new ScriptureError({ code: "invalid_response", message: "Bible provider repeated a catalog page token." });
        if (pageToken) seen.add(pageToken);
      } while (pageToken);
      return versions;
    }),
    getPassageDisplay: Effect.fn("youversion.getPassageDisplay")(function*(versionId, passageId) {
      const intro = introBook(passageId);
      if (intro) {
        const appKey = yield* connection(versionId);
        const [raw, version] = yield* Effect.all([
          passage(versionId, passageId, "html", true, true).pipe(
            Effect.catch(error => Schema.is(Schema.Struct({ status: Schema.Literal(404) }))(error.cause)
              ? Effect.succeed(undefined) : Effect.fail(error)),
          ),
          bible(versionId),
        ], { concurrency: 2 });
        const attribution = youversionAttribution(version);
        if (!attribution) return yield* missingAttribution();
        const { transformYouVersionHtml } = yield* request("youversion.loadDisplay", () => import("./providers/youversion-html.js"));
        const html = raw ? yield* Effect.tryPromise({
          try: () => transformYouVersionHtml(raw.content, (_, text) =>
            (serverNote ?? publisherNote)(raw.reference || passageId, text), undefined, undefined, !!serverNote),
          catch: (cause) => cause instanceof ScriptureError ? cause : new ScriptureError({ code: "invalid_response", message: "YouVersion HTML could not be displayed.", cause }),
        }) : "";
        const edition = {
          version: { id: String(version.id), abbreviation: version.localized_abbreviation, title: version.localized_title, language: version.language_tag },
          attribution,
          attributionHtml: version.publisher_url && URL.canParse(version.publisher_url)
            ? attributionLink(attribution, version.publisher_url) : escapeHtml(attribution),
          yvpBibleVersion: version,
        };
        if (!html) {
          const data = yield* effects.getPassageData(versionId, passageId);
          if (!data.text.trim() || data.attribution.text !== attribution || data.attribution.urls[0] !== (version.publisher_url || undefined)) {
            return yield* new ScriptureError({ code: "invalid_response", message: "YouVersion could not confirm a readable passage and matching credit." });
          }
          return {
            ...edition, reference: data.reference, plainTextFallback: true as const,
            html: `<span style="white-space:pre-wrap;overflow-wrap:anywhere">${escapeHtml(data.text)}</span>`,
            containerAttributes: { class: "scripture-bible" }, instructions: data.instructions,
          };
        }
        return {
          ...edition, html, reference: raw?.reference || passageId,
          stylesheets: youversionStylesheets(appKey, yvpApiHost),
          containerAttributes: YOUVERSION_CONTAINER_ATTRIBUTES,
        };
      }
      const { appKey, book, parts, reference, inRange } = yield* selection(versionId, passageId, true);
      const [chapters, version] = yield* Effect.all([
        Effect.forEach(parts, ({ id, expected }) => passage(versionId, id, "html", true, true).pipe(
          Effect.catch(error => !expected && Schema.is(Schema.Struct({ status: Schema.Literal(404) }))(error.cause)
            ? Effect.succeed(undefined) : Effect.fail(error)),
        )),
        bible(versionId),
      ], { concurrency: 2 });
      const attribution = youversionAttribution(version);
      if (!attribution) return yield* missingAttribution();
      const { transformYouVersionHtml } = yield* request("youversion.loadDisplay", () => import("./providers/youversion-html.js"));
      const html = yield* Effect.forEach(chapters, (raw, index) => !raw ? Effect.succeed("") : Effect.tryPromise({
        try: () => transformYouVersionHtml(raw.content, (key, text) => {
          const { chapter } = parts[index];
          return (serverNote ?? publisherNote)(noteReference(raw.reference || `${book} ${chapter}`, chapter, key), text);
        }, parts[index].expected, inRange, !!serverNote),
        catch: (cause) => cause instanceof ScriptureError ? cause : new ScriptureError({ code: "invalid_response", message: "YouVersion HTML could not be displayed.", cause }),
      }));
      const edition = {
        version: { id: String(version.id), abbreviation: version.localized_abbreviation, title: version.localized_title, language: version.language_tag },
        attribution,
        attributionHtml: version.publisher_url && URL.canParse(version.publisher_url)
          ? attributionLink(attribution, version.publisher_url) : escapeHtml(attribution),
        yvpBibleVersion: version,
      };
      if (html.includes("")) {
        // Reuse the data path's edition, verse, range and attribution checks. Never scrape the failed HTML.
        const data = yield* effects.getPassageData(versionId, passageId);
        if (!data.text.trim() || data.attribution.text !== attribution || data.attribution.urls[0] !== (version.publisher_url || undefined)) {
          return yield* new ScriptureError({ code: "invalid_response", message: "YouVersion could not confirm a readable passage and matching credit." });
        }
        return {
          ...edition, reference: data.reference, plainTextFallback: true as const,
          html: `<span style="white-space:pre-wrap;overflow-wrap:anywhere">${escapeHtml(data.text)}</span>`,
          containerAttributes: { class: "scripture-bible" }, instructions: data.instructions,
        };
      }
      return {
        ...edition, html: html.join('<div class="scripture-break"></div>'),
        reference: reference(chapters[0]?.reference || passageId),
        stylesheets: youversionStylesheets(appKey, yvpApiHost),
        containerAttributes: YOUVERSION_CONTAINER_ATTRIBUTES,
      };
    }),
  };
  return withPromises(effects);
}

const youversionProviders = new Map<string, BibleProvider>();

export function resolveProvider(options: ProviderOptions): BibleProvider {
  if (typeof options.provider === "object") return options.provider;
  if (!options.provider || options.provider === "ao-lab" || options.provider === "helloao") return aoLabProvider;
  if (options.provider !== "youversion") throw new ScriptureError({ code: "unsupported", message: `Unknown Bible provider: ${options.provider}` });
  const key = JSON.stringify([options.yvpPublicAppKey, options.yvpApiHost]);
  let provider = youversionProviders.get(key);
  if (!provider) {
    provider = createYouVersionProvider(options);
    youversionProviders.set(key, provider);
  }
  return provider;
}

export const resolveProviderEffect = (options: ProviderOptions) => Effect.try({ try: () => resolveProvider(options), catch: (cause) => cause instanceof ScriptureError ? cause : new ScriptureError({ code: "unsupported", message: "Invalid Bible provider configuration.", cause }) });

/** Page-wide version IDs only apply to the provider that owns them. */
export const componentEdition = Effect.fnUntraced(function*(element: HTMLElement, override?: BibleProvider) {
  const defaults = providerDefaults;
  const name = element.getAttribute("provider") as ProviderOptions["provider"];
  const configured = override ?? (typeof defaults.provider === "object" ? defaults.provider : undefined);
  const matches = configured && (name === configured.id || (name === "ao-lab" && configured.id === "helloao"));
  const provider = yield* resolveProviderEffect({
    ...defaults,
    provider: matches ? configured : name || override || defaults.provider,
    yvpPublicAppKey: element.getAttribute("yvp-public-app-key")?.trim() || defaults.yvpPublicAppKey,
    yvpApiHost: element.getAttribute("yvp-api-host") || defaults.yvpApiHost,
  });
  const pageVersion = provider === resolveProvider(defaults)
    ? defaults.bibleVersionId ?? (provider.id === "youversion" ? defaults.yvpBibleVersionId?.toString() : undefined)
    : undefined;
  const versionId = element.getAttribute("bible-version-id") ||
    (provider.id === "youversion" ? element.getAttribute("yvp-bible-version-id") : undefined) ||
    pageVersion || provider.defaultVersionId;
  return { provider, versionId, audioConflict: !!configured && configured !== provider };
});

export const listBibleVersionsEffect = Effect.fn("scripture.listBibleVersions")(function*(options: ProviderOptions = {}) {
  const provider = yield* resolveProviderEffect({ ...providerDefaults, ...options });
  if (!provider.listVersions) return yield* new ScriptureError({ code: "unsupported", message: "This Bible provider does not support listing versions." });
  const cache = providerCache(provider);
  return yield* cache.get("versions", () => (provider.effects?.listVersions() ?? request("custom.listVersions", () => provider.listVersions!(), false)).pipe(
    Effect.tap(decodeResponse(Schema.Array(BibleVersion))),
  ));
});

/** Lists versions available from the configured provider, never a cross-provider guess. */
export function listBibleVersions(options: ProviderOptions = {}): Promise<BibleVersion[]> {
  return Effect.runPromise(listBibleVersionsEffect(options));
}

export function listBooksEffect(source: BibleDataProvider, versionId: string) {
  return providerCache(source).get(JSON.stringify(["books", versionId]), () => source.listBooks(versionId).pipe(
    Effect.tap(decodeResponse(Schema.Array(BibleBook))),
  ));
}

// Share provider identity and invalidation with the data client, never with another provider.
export const fetchDisplayEffect = Effect.fn("scripture.fetchDisplay")(function*(provider: BibleProvider, versionId: string, passageId: string) {
  const cache = providerCache(provider);
  const key = JSON.stringify(["display", versionId, passageId]);
  const load = () => Effect.gen(function*() {
    const started = yield* Clock.currentTimeMillis;
    const display = yield* (provider.effects?.getPassageDisplay(versionId, passageId) ?? request("custom.getPassage", () => provider.getPassage(versionId, passageId), false));
    const expiresAt = Math.min(display.cache?.expiresAt ?? Infinity, cache.timeToLive > 0 ? started + cache.timeToLive : Infinity);
    if (expiresAt !== Infinity && !Number.isFinite(expiresAt)) return yield* new ScriptureError({ code: "invalid_response", message: "The provider returned an invalid passage deadline." });
    return expiresAt === Infinity ? display : { ...display, cache: { expiresAt } };
  });
  const read = () => cache.get(key, load);
  let display = yield* read();
  if (display.cache && display.cache.expiresAt <= (yield* Clock.currentTimeMillis)) {
    yield* cache.invalidate(key);
    display = yield* read();
    if (display.cache && display.cache.expiresAt <= (yield* Clock.currentTimeMillis)) {
      yield* cache.invalidate(key);
      return yield* new ScriptureError({ code: "invalid_response", message: "The provider returned an expired passage. Refresh its content and publisher metadata." });
    }
  }
  return display;
});

export function fetchDisplay(provider: BibleProvider, versionId: string, passageId: string): Promise<PassageDisplay> {
  return Effect.runPromise(fetchDisplayEffect(provider, versionId, passageId));
}
