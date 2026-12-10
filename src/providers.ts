import { FreeUseBibleApi, type ApiTranslation, type ChapterVerse } from "free-use-bible-api";
import { Clock, Duration, Effect, Schema } from "effect";
import { BibleVersion, CalendarDate, ScriptureError, type BibleDisplayProvider, type ScripturePassage } from "./data-types.js";
import { attributionLink, bookId, chapterRange, escapeHtml, passageRange, providerCache, requestCache, SourceLanguage, textInstructions, validateVerses } from "./data-helpers.js";
import { decodeResponse, request, withPromises } from "./runtime.js";
import { formatPassageForDisplay, tryParsePassage } from "grab-bcv";
import { youVersionMedia, type YouVersionImagesOptions, type YouVersionVideoOptions, type YouVersionVideosOptions } from "./providers/youversion-media.js";

export type { BibleVersion } from "./data-types.js";

/** Provider-owned HTML must be safe to insert into a shadow root. */
export type PassageDisplay = {
  html: string;
  version: BibleVersion;
  attribution: string;
  /** Optional safe HTML for linked attribution; plain attribution remains available. */
  attributionHtml?: string;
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
  /** Discovery/display reuse lifetime, including custom server bridges. */
  readonly cacheTimeToLive?: Duration.Input;
  getPassage(versionId: string, passageId: string): Promise<PassageDisplay>;
  /** Optional for passage-only custom providers. Required by the version picker. */
  listVersions?(): Promise<BibleVersion[]>;
}

export type ProviderOptions = {
  /** Default: ao-lab. The helloao input is a deprecated alias. YouVersion must be selected explicitly. */
  provider?: "ao-lab" | "helloao" | "youversion" | BibleProvider;
  /** The selected provider's version ID, such as BSB for AO Lab. */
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
}).check(Schema.makeFilter((book) => book.lastChapterNumber >= book.firstChapterNumber))) }));
const catalogTranslation = Schema.Struct({
  id: Schema.NonEmptyString, name: Schema.String, language: SourceLanguage,
  shortName: Schema.optional(Schema.String), languageName: Schema.optional(Schema.String), languageEnglishName: Schema.optional(Schema.String),
});
const chapterContent = Schema.Array(Schema.Union([
  Schema.Struct({ type: Schema.Literal("verse"), number: Schema.Int, content: Schema.Array(Schema.Union([
    Schema.String,
    Schema.Struct({ text: Schema.String, poem: Schema.optional(Schema.Number), wordsOfJesus: Schema.optional(Schema.Boolean) }),
    Schema.Struct({ noteId: Schema.Number }), Schema.Struct({ heading: Schema.String }), Schema.Struct({ lineBreak: Schema.Literal(true) }),
  ])) }),
  Schema.Struct({ type: Schema.Literals(["heading", "hebrew_subtitle"]), content: Schema.Array(Schema.Union([Schema.String, Schema.Struct({ text: Schema.String }), Schema.Struct({ noteId: Schema.Number })])) }),
  Schema.Struct({ type: Schema.Literal("line_break") }),
]));
const helloaoChapter = decodeResponse(Schema.Struct({
  translation: Schema.Struct({
    id: Schema.NonEmptyString, name: Schema.String, licenseUrl: Schema.String, website: Schema.optional(Schema.String),
    language: SourceLanguage, shortName: Schema.optional(Schema.String),
    textDirection: Schema.optional(Schema.Literals(["ltr", "rtl"])),
    licenseNotice: Schema.optional(Schema.NullOr(Schema.String)), licenseNotes: Schema.optional(Schema.NullOr(Schema.String)),
    license: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Schema.Union([Schema.Boolean, Schema.String])))),
  }),
  book: Schema.Struct({ name: Schema.String }),
  chapter: Schema.Struct({ content: chapterContent, footnotes: Schema.optional(Schema.Array(Schema.Struct({ noteId: Schema.Number, text: Schema.String }))) }),
  thisChapterAudioLinks: Schema.optional(Schema.Record(Schema.String, Schema.NonEmptyString)),
  thisChapterAudioTimings: Schema.optional(Schema.Record(Schema.String, Schema.NonEmptyString)),
}));
const audioTimings = Schema.Struct({
  translationId: Schema.NonEmptyString, bookId: Schema.NonEmptyString, chapterNumber: Schema.Int,
  reader: Schema.NonEmptyString, audioLink: Schema.NonEmptyString,
  thisChapterLink: Schema.NonEmptyString, nextChapterLink: Schema.NullOr(Schema.String), previousChapterLink: Schema.NullOr(Schema.String),
  thisChapterAudioTimingsLink: Schema.NonEmptyString, nextChapterAudioTimingsLink: Schema.NullOr(Schema.String),
  previousChapterAudioTimingsLink: Schema.NullOr(Schema.String),
  verses: Schema.Array(Schema.Number.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0))),
});
export type AOLabAudioTimings = typeof audioTimings.Type;
export type AOLabChapterAudioOptions = { versionId?: string; chapterId: string };
export type AOLabAudioTimingsOptions = AOLabChapterAudioOptions & { reader: string };
const youversionList = <S extends Schema.Constraint & { DecodingServices: never }>(item: S) => decodeResponse(Schema.Struct({ data: Schema.Array(item) }));

function helloaoAttribution(translation: Pick<ApiTranslation, "name" | "licenseNotice" | "licenseUrl"> & { website?: string }) {
  return {
    text: `${translation.licenseNotice || `${translation.name}. ${translation.licenseUrl}`}${translation.website ? " · Translation website" : ""} · Source: AO Lab Free Use Bible API`,
    html: `${translation.licenseNotice ? attributionLink(translation.licenseNotice, translation.licenseUrl) : `${attributionLink(translation.name, translation.licenseUrl)}.`}${translation.website ? ` · ${attributionLink("Translation website", translation.website)}` : ""} · Source: ${attributionLink("AO Lab Free Use Bible API", "https://bible.helloao.org/docs/")}`,
  };
}

type VersePart = ChapterVerse["content"][number];
/** One line of a verse: prose that flows inline, or a poetry line at an indent level. */
type VerseLine = { poem?: number; parts: VersePart[] };

/**
 * Splits a verse into lines the way AO Lab's reader does. Each poetry line is its own block,
 * a line break or an indent change starts a new line, and a footnote never splits a line.
 */
function verseLines(content: readonly VersePart[]): VerseLine[] {
  const lines: VerseLine[] = [];
  let line: VerseLine | undefined;
  let afterNote = false;
  for (const part of content) {
    if (typeof part !== "string" && "noteId" in part) {
      // A note after a line break belongs to the line before it.
      lines.at(-1)?.parts.push(part);
      afterNote = true;
      continue;
    }
    if (typeof part !== "string" && "lineBreak" in part) {
      line = undefined;
      continue;
    }
    const poem = typeof part !== "string" && "text" in part && part.poem ? part.poem : undefined;
    // Poetry at the same indent continues a line only across a footnote; otherwise it is a new line.
    const continues = line && (poem === undefined ? line.poem === undefined : line.poem === poem && afterNote);
    if (!continues) lines.push(line = { poem, parts: [] });
    line!.parts.push(part);
    afterNote = false;
  }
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
export const noteHtml = (label: string, text: string) =>
  `<span class="scripture-note"><button type="button" class="scripture-note-button" aria-expanded="false" aria-label="${escapeHtml(label)}">${NOTE_ICON}</button><span class="scripture-note-text" role="note">${escapeHtml(text)}</span></span>`;

// Named entities that appear in Bible HTML. An unknown entity stays as written, so the
// Scripture comparison below fails and the note is left out rather than misplaced.
const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", rsquo: "\u2019", lsquo: "\u2018", rdquo: "\u201d", ldquo: "\u201c",
  mdash: "\u2014", ndash: "\u2013", hellip: "\u2026", thinsp: "\u2009", ensp: "\u2002", emsp: "\u2003", zwj: "\u200d", zwnj: "\u200c", lrm: "\u200e", rlm: "\u200f",
};
const decodeEntities = (text: string) => text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
  if (code[0] !== "#") return NAMED_ENTITIES[code.toLowerCase()] ?? entity;
  const point = code[1]!.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
  return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
});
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
function youversionNotes(html: string, text: string, book: string, chapter: number) {
  const found: { verse: number; before: number; html: string }[] = [];
  const open: string[][] = [];
  let verse = 0, depth = 0;
  // The Scripture the HTML contains, without whitespace. A note's position is its length so far.
  let scripture = "";
  let note: { verse: number; before: number; html: string; keep: boolean } | undefined;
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
      if (isVoidTag(token)) continue;
      const classes = classesOf(token);
      const number = attribute(token, "v");
      if (classes.includes("yv-v") && number && /^\d+$/.test(number)) verse = Number(number);
      if (classes.includes("yv-n")) {
        note = { verse, before: scripture.length, html: "", keep: classes.includes("f") };
        depth = 1;
      } else open.push(classes);
    } else if (!open.some((classes) => classes.includes("yv-vlbl"))) scripture += withoutSpace(decodeEntities(token));
  }
  // Place notes only when the HTML holds exactly the plain text's Scripture, character for character.
  if (scripture !== withoutSpace(text)) return [];
  return found.flatMap((note) => {
    const content = noteText(note.html);
    if (!content || !note.verse) return [];
    let offset = 0;
    for (let seen = 0; seen < note.before && offset < text.length; offset += 1) if (!/\s/.test(text[offset]!)) seen += 1;
    return [{ passageId: `${book}.${chapter}.${note.verse}`, offset, text: content }];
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

/** A verse's lines as HTML. Poetry lines are blocks, so prose lines need a break only between each other. */
function verseHtml(content: readonly VersePart[], verseNumber: number): string {
  const label = `<sup class="scripture-verse-number">${verseNumber}</sup> `;
  return verseLines(content).map((line, index, lines) => {
    const html = (index === 0 ? label : "") + joinParts(line.parts, partHtml);
    // A poetry line carries its own verse number, so the number hangs in the line's indent.
    if (line.poem !== undefined) return `<span class="scripture-poetry" style="--indent:${line.poem}">${html}</span>`;
    return index > 0 && lines[index - 1]!.poem === undefined ? `<br>${html}` : html;
  }).join("");
}

export function createAOLabProvider() {
  const api = new FreeUseBibleApi({ useCache: false });
  const cache = requestCache();
  const books = (versionId: string) => cache.get(JSON.stringify(["books", versionId]), () =>
    request("helloao.books", (signal) => api.getTranslationBooks(versionId, undefined, { signal })).pipe(Effect.flatMap(helloaoBooks)));
  const effectsChapter = (versionId: string, book: string, number: number) => cache.get(JSON.stringify(["chapter", versionId, book, number]), () =>
    request("helloao.chapter", (signal) => api.getTranslationBookChapter(versionId, book, number, undefined, { signal })).pipe(Effect.flatMap(helloaoChapter)));
  const effects: BibleDisplayProvider = {
    id: "helloao",
    defaultVersionId: "BSB",
    notes: true,
    clearCache: cache.clear,
    getVerseOfTheDay: Effect.fn("helloao.getVerseOfTheDay")(function*(date) {
      yield* Schema.decodeUnknownEffect(CalendarDate)(date).pipe(Effect.mapError((cause) => new ScriptureError({ code: "invalid_reference", message: "Use a valid YYYY-MM-DD calendar date.", cause })));
      const selected = yield* request("helloao.verseOfTheDay", (signal) => api.getVerseOfTheDay(date, undefined, undefined, { signal })).pipe(
        Effect.flatMap(decodeResponse(Schema.NullOr(Schema.Struct({
          book: Schema.NonEmptyString, chapter: Schema.Int.check(Schema.isGreaterThan(0)),
          verse: Schema.Int.check(Schema.isGreaterThan(0)), endVerse: Schema.optional(Schema.Int.check(Schema.isGreaterThan(0))),
        })))),
      );
      if (!selected) return yield* new ScriptureError({ code: "unavailable", message: "The daily verse calendar has no selection for this date." });
      return {
        passageId: `${selected.book}.${selected.chapter}.${selected.verse}${selected.endVerse === undefined ? "" : `-${selected.endVerse}`}`,
        sourceUrl: `${api.endpoint.replace(/\/$/, "")}/api/d/verse-of-the-day/verses.json`,
      };
    }),
    listBooks: Effect.fn("helloao.listBooks")(function*(versionId) {
      const result = yield* books(versionId);
      return result.books.map((book) => ({ id: book.id, title: book.name }));
    }),
    listChapters: Effect.fn("helloao.listChapters")(function*(versionId, book) {
      yield* bookId(book);
      const result = yield* books(versionId);
      const available = result.books.find((item) => item.id === book);
      if (!available) return yield* new ScriptureError({ code: "unavailable", message: "Book is not available in this version." });
      return Array.from({ length: available.lastChapterNumber - available.firstChapterNumber + 1 }, (_, i) => {
        const number = available.firstChapterNumber + i;
        return { number, passageId: `${book}.${number}` };
      });
    }),
    getPassageData: Effect.fn("helloao.getPassageData")(function*(versionId, passageId) {
      const { book, chapter, first, last } = yield* passageRange(passageId);
      const result = yield* effectsChapter(versionId, book, chapter);
      const verses = result.chapter.content.filter((item) => item.type === "verse");
      yield* validateVerses(
        verses.map((verse) => verse.number),
        first,
        last,
      );
      // A Psalm title or paragraph break belongs to the verse after it, so it shows only with that verse.
      let text = "";
      let titles: string[] = [];
      let paragraph = false;
      let endsInPoetry = false;
      for (const item of result.chapter.content) {
        if (item.type === "hebrew_subtitle") titles.push(joinParts(item.content));
        else if (item.type === "line_break") paragraph = true;
        else if (item.type === "verse") {
          const lines = verseLines(item.content);
          if ((first === undefined || (item.number >= first && item.number <= last!)) && lines.length) {
            const verse = markVerse(lines.map((line) => joinParts(line.parts)).join("\n"), item.number);
            if (text) text += paragraph ? "\n\n" : endsInPoetry || lines[0]!.poem !== undefined ? "\n" : separator(unmarked(text), unmarked(verse));
            text += markVerse(titles.map((title) => `${title}\n\n`).join(""), item.number) + verse;
            endsInPoetry = lines.at(-1)!.poem !== undefined;
          }
          titles = [];
          paragraph = false;
        }
      }
      // Take the note marks out of the text, keeping where each note belongs.
      const footnotes = footnoteText(result.chapter.footnotes);
      const marked = text.trim();
      const notes: { passageId: string; offset: number; text: string }[] = [];
      let plain = "";
      let index = 0;
      for (const match of marked.matchAll(NOTE_MARK)) {
        plain += marked.slice(index, match.index);
        index = match.index + match[0].length;
        const note = footnotes.get(Number(match[1]));
        if (note) notes.push({ passageId: `${book}.${chapter}.${match[2]}`, offset: plain.length, text: note });
      }
      plain += marked.slice(index);
      const translation = result.translation;
      return {
        provider: "helloao",
        source: { url: `${api.endpoint.replace(/\/$/, "")}/api/${encodeURIComponent(versionId)}/${book}/${chapter}.json`, versionId },
        requestedPassageId: passageId,
        passageId,
        reference: `${result.book.name} ${chapter}${first === undefined ? "" : `:${first}${last !== first ? `-${last}` : ""}`}`,
        text: plain,
        notes,
        version: {
          id: translation.id,
          title: translation.name,
          abbreviation: translation.shortName || translation.id,
          language: new Intl.Locale(translation.language).language,
          sourceLanguage: translation.language,
        },
        attribution: { text: helloaoAttribution(translation).text, urls: [translation.licenseUrl, translation.website || "", "https://bible.helloao.org/docs/"].filter(Boolean) },
        licenses: translation.licenseUrl || translation.license ? [{ url: translation.licenseUrl, ...(translation.license ? { restrictions: { ...translation.license } } : {}) }] : [],
        numbering: "unknown",
        display: { format: "text", whitespace: "pre-wrap", attributionPlacement: "after-passage", direction: translation.textDirection, language: translation.language },
        instructions: [
          ...textInstructions(),
          ...(translation.licenseNotes ? [{ code: "translation-license-notes", level: "notice" as const, appliesTo: "all" as const, text: translation.licenseNotes }] : []),
        ],
      };
    }),
    listVersions: Effect.fn("helloao.listVersions")(function*() {
      const { translations } = yield* cache.get("translations", () => request("helloao.translations", (signal) => api.getAvailableTranslations(undefined, { signal })).pipe(Effect.tap(decodeResponse(Schema.Struct({ translations: Schema.Array(catalogTranslation) })))));
      return translations.map((translation) => ({
        id: translation.id,
        abbreviation: translation.shortName || translation.id,
        title: translation.name,
        language: new Intl.Locale(translation.language).language,
        languageName: translation.languageEnglishName || translation.languageName || translation.language,
      }));
    }),
    getPassageDisplay: Effect.fn("helloao.getPassageDisplay")(function*(versionId, passageId) {
      const range = yield* passageRange(passageId);
      const result = yield* effectsChapter(versionId, range.book, range.chapter);
      const chapterVerses = result.chapter.content.filter((item) => item.type === "verse");
      yield* validateVerses(chapterVerses.map((verse) => verse.number), range.first, range.last);
      const finalVerse = Math.max(...chapterVerses.map((verse) => verse.number));
      const first = range.first ?? 1;
      const last = range.last ?? finalVerse;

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
          if (item.number >= first && item.number <= last) {
            html += `${before}<span class="scripture-verse">${verseHtml(item.content, item.number)}</span> `.replace(NOTE_MARK, (_, id) => {
              const note = footnotes.get(Number(id));
              return note ? noteHtml(`Note for ${result.book.name} ${range.chapter}:${item.number}`, note) : "";
            });
          }
          before = "";
        }
      }
      const translation = result.translation;
      const attribution = helloaoAttribution(translation);
      return {
        html,
        version: { id: translation.id, abbreviation: translation.shortName || translation.id, title: translation.name },
        attribution: attribution.text,
        attributionHtml: attribution.html,
        direction: translation.textDirection,
        containerAttributes: { class: "scripture-bible", lang: translation.language },
      };
    }),
  };
  const audio = {
    listChapterAudio: Effect.fn("helloao.listChapterAudio")(function*({ versionId = effects.defaultVersionId, chapterId }: AOLabChapterAudioOptions) {
      const { book, chapter } = yield* chapterRange(chapterId);
      const result = yield* effectsChapter(versionId, book, chapter);
      return Object.entries(result.thisChapterAudioLinks ?? {}).map(([reader, audioLink]) => ({
        reader, audioLink, hasTimings: Object.hasOwn(result.thisChapterAudioTimings ?? {}, reader),
      }));
    }),
    getAudioTimings: Effect.fn("helloao.getAudioTimings")(function*({ versionId = effects.defaultVersionId, chapterId, reader }: AOLabAudioTimingsOptions) {
      const { book, chapter } = yield* chapterRange(chapterId);
      if (!reader.trim()) return yield* new ScriptureError({ code: "invalid_reference", message: "Set an AO Lab audio reader ID." });
      const result = yield* request("helloao.audioTimings", (signal) => api.getTranslationBookChapterAudioTimings(versionId, book, chapter, reader, undefined, { signal })).pipe(
        Effect.flatMap(decodeResponse(audioTimings)),
      );
      if (result.translationId !== versionId || result.bookId !== book || result.chapterNumber !== chapter || result.reader !== reader
        || result.verses.some((start, i) => i > 0 && start < result.verses[i - 1])) {
        return yield* new ScriptureError({ code: "invalid_response", message: "AO Lab returned inconsistent audio timings." });
      }
      return result;
    }),
  };
  return {
    ...withPromises(effects),
    effects: { ...effects, audio },
    audio: {
      listChapterAudio: (options: AOLabChapterAudioOptions) => Effect.runPromise(audio.listChapterAudio(options)),
      getAudioTimings: (options: AOLabAudioTimingsOptions) => Effect.runPromise(audio.getAudioTimings(options)),
    },
  };
}

export const aoLabProvider = createAOLabProvider();

/** @deprecated Use createAOLabProvider instead. */
export const createHelloAOProvider = createAOLabProvider;

/** @deprecated Use aoLabProvider instead. */
export const helloaoProvider = aoLabProvider;

/** The SDK is loaded only when this provider is used. No YouVersion requests run by default. */
export function createYouVersionProvider({ yvpPublicAppKey, yvpApiHost }: Pick<ProviderOptions, "yvpPublicAppKey" | "yvpApiHost">) {
  const VersionId = Schema.String.check(Schema.isPattern(/^[1-9]\d*$/), Schema.makeFilter((id) => Number.isSafeInteger(Number(id)) || "Use a safe integer version ID."));
  const connection = Effect.fnUntraced(function*(versionId?: string) {
    if (!yvpPublicAppKey) return yield* new ScriptureError({ code: "authentication", message: "The YouVersion provider needs a public app key." });
    if (versionId !== undefined) yield* Schema.decodeUnknownEffect(VersionId)(versionId).pipe(Effect.mapError((cause) => new ScriptureError({ code: "unavailable", message: "Set a positive YouVersion Bible version ID.", cause })));
    const sdk = yield* request("youversion.loadSdk", () => import("@youversion/platform-core"));
    return { sdk, client: new sdk.ApiClient({ appKey: yvpPublicAppKey, apiHost: yvpApiHost }) };
  });
  const effects: BibleDisplayProvider = {
    id: "youversion",
    defaultVersionId: "3034",
    cacheTimeToLive: Duration.zero,
    notes: true,
    clearCache: Effect.void,
    getVerseOfTheDay: Effect.fn("youversion.getVerseOfTheDay")(function*(date) {
      yield* Schema.decodeUnknownEffect(CalendarDate)(date).pipe(Effect.mapError((cause) => new ScriptureError({ code: "invalid_reference", message: "Use a valid YYYY-MM-DD calendar date.", cause })));
      const now = new Date(yield* Clock.currentTimeMillis);
      const year = Number(date.slice(0, 4));
      if (year !== now.getFullYear()) return yield* new ScriptureError({ code: "unsupported", message: "YouVersion's daily verse API has no year parameter. Only dates in the runtime's current year are supported." });
      const day = 1 + (Date.parse(`${date}T00:00:00Z`) - Date.UTC(year, 0, 1)) / 86_400_000;
      const { sdk, client } = yield* connection();
      const selected = yield* request("youversion.verseOfTheDay", () => sdk.getVOTD(client, day)).pipe(
        Effect.flatMap(decodeResponse(Schema.Struct({ day: Schema.Literal(day), passage_id: Schema.NonEmptyString }))),
      );
      return { passageId: selected.passage_id, sourceUrl: `https://${yvpApiHost || "api.youversion.com"}/v1/verse-of-the-days/${day}` };
    }),
    listBooks: Effect.fn("youversion.listBooks")(function*(versionId) {
      const { sdk, client } = yield* connection(versionId);
      const books = yield* request("youversion.books", () => sdk.getBooks(client, Number(versionId))).pipe(Effect.tap(youversionList(Schema.Struct({ id: Schema.String, title: Schema.String }))));
      return books.data.map((book) => ({ id: book.id, title: book.title }));
    }),
    listChapters: Effect.fn("youversion.listChapters")(function*(versionId, book) {
      yield* bookId(book);
      const { sdk, client } = yield* connection(versionId);
      const chapters = yield* request("youversion.chapters", () => sdk.getChapters(client, Number(versionId), book)).pipe(Effect.tap(youversionList(Schema.Struct({ id: Schema.String, passage_id: Schema.String }))));
      return chapters.data.map((chapter) => ({ number: Number(chapter.id), passageId: chapter.passage_id }));
    }),
    getPassageData: Effect.fn("youversion.getPassageData")(function*(versionId, passageId, options) {
      const { book, chapter, first, last } = yield* passageRange(passageId);
      const { sdk, client } = yield* connection(versionId);
      const verses = yield* request("youversion.verses", () => sdk.getVerses(client, Number(versionId), book, chapter)).pipe(Effect.tap(youversionList(Schema.Struct({ id: Schema.String }))));
      yield* validateVerses(verses.data.map((verse) => Number(verse.id)), first, last);
      const content = decodeResponse(Schema.Struct({ id: Schema.String, reference: Schema.String, content: Schema.String }));
      const [passage, version, noted] = yield* Effect.all([
        request("youversion.text", () => sdk.getPassage(client, Number(versionId), passageId, "text", false, false)).pipe(Effect.tap(content)),
        request("youversion.version", () => sdk.getVersion(client, Number(versionId))).pipe(Effect.tap(decodeResponse(Schema.Struct({
          id: Schema.Number, localized_title: Schema.String, localized_abbreviation: Schema.String, language_tag: SourceLanguage,
          copyright: Schema.optional(Schema.NullOr(Schema.String)),
          promotional_content: Schema.optional(Schema.NullOr(Schema.String)),
          publisher_url: Schema.optional(Schema.NullOr(Schema.String)),
        })))),
        // Notes need YouVersion's HTML, which marks where each one sits. Only requested when asked.
        options?.includeNotes
          ? request("youversion.notes", () => sdk.getPassage(client, Number(versionId), passageId, "html", false, true, false)).pipe(Effect.tap(content))
          : Effect.succeed(undefined),
      ], { concurrency: 3 });
      const attribution = sdk.getPassageAttribution(version);
      if (!attribution) return yield* new ScriptureError({ code: "unavailable", message: "This Bible version has no display attribution." });
      return {
        provider: "youversion", source: { url: `https://${yvpApiHost || "api.youversion.com"}/v1`, versionId },
        requestedPassageId: passageId, passageId: passage.id, reference: passage.reference, text: passage.content,
        ...(noted ? { notes: youversionNotes(noted.content, passage.content, book, chapter) } : {}),
        version: { id: String(version.id), title: version.localized_title, abbreviation: version.localized_abbreviation, language: version.language_tag, sourceLanguage: version.language_tag },
        attribution: { text: `${attribution.text} · Source: YouVersion Platform`, urls: [version.publisher_url, "https://developers.youversion.com/"].filter((url): url is string => !!url) },
        licenses: [], numbering: "unknown",
        display: {
          format: "text", whitespace: "pre-wrap", attributionPlacement: "after-passage", language: version.language_tag,
          nativeHtml: { containerAttributes: sdk.BIBLE_CONTAINER_ATTRIBUTES, stylesheets: sdk.getBibleStylesheets({ appKey: yvpPublicAppKey!, apiHost: yvpApiHost }) },
        },
        instructions: [
          ...textInstructions(),
          { code: "youversion-commercial-use", level: "required", appliesTo: "all", text: "YouVersion's official FAQ says Platform use is noncommercial, while its general terms impose a disclosure condition on paid applications. That condition is not commercial permission. Resolve the applicable Tool/account terms and publisher licenses with YouVersion before commercial use. If paid use is authorized, conspicuously state that the YouVersion Bible App is free. fetch.bible usage flags do not apply.", urls: ["https://www.youversion.com/platform", "https://platform.youversion.com/terms"] },
          { code: "youversion-ai-use", level: "required", appliesTo: "all", text: "YouVersion prohibits using its Tools with AI for open-ended user chat, except to retrieve and display Scripture verbatim, word-for-word and unaltered. Do not use the Tools to train, develop, refine, or improve AI. Cases beyond the expressly permitted uses require prior written YouVersion approval. The terms separately permit AI-assisted engineering and content generation subject to their stated conditions; review the full terms.", urls: ["https://platform.youversion.com/terms"] },
          { code: "youversion-terms", level: "required", appliesTo: "all", text: "Follow your YouVersion account and content agreements. No persistent caching or offline rights are established. Attribution is refreshed on every data/display request. Official browser examples expose an app key, while general terms require confidential credentials: confirm the policy for your browser-intended public app key and never expose private credentials. Preserve built-in reporting; confirm reporting requirements for your application.", urls: ["https://platform.youversion.com/terms", "https://developers.youversion.com/guides/display-bible-html"] },
          { code: "youversion-native-html", level: "required", appliesTo: "html", text: "If you request native HTML through the display provider, apply its returned containerAttributes and stylesheets. Load Untitled Serif from the YouVersion Fonts API; do not download or self-host its font files. These HTML resources are not required to interpret the plain-text result.", urls: ["https://developers.youversion.com/guides/display-bible-html"] },
        ],
      };
    }),
    listVersions: Effect.fn("youversion.listVersions")(function*() {
      const { sdk: { getVersions }, client } = yield* connection();
      const languages = new Intl.DisplayNames(["en"], { type: "language" });
      const versions: BibleVersion[] = [];
      const seen = new Set<string>();
      let pageToken: string | null = null;
      do {
        const page = yield* request("youversion.versions", () => getVersions(client, "*", undefined, {
          page_size: 99,
          page_token: pageToken || undefined,
          fields: ["id", "localized_abbreviation", "localized_title", "language_tag"],
        })).pipe(Effect.tap(youversionList(Schema.Struct({ id: Schema.Number, localized_abbreviation: Schema.String, localized_title: Schema.String, language_tag: SourceLanguage }))));
        versions.push(...page.data.map((version) => ({
          id: String(version.id), abbreviation: version.localized_abbreviation, title: version.localized_title,
          language: version.language_tag, languageName: languages.of(version.language_tag),
        })));
        pageToken = page.next_page_token;
        if (pageToken && seen.has(pageToken)) return yield* new ScriptureError({ code: "invalid_response", message: "Bible provider repeated a catalog page token." });
        if (pageToken) seen.add(pageToken);
      } while (pageToken);
      return versions;
    }),
    getPassageDisplay: Effect.fn("youversion.getPassageDisplay")(function*(versionId, passageId) {
      yield* passageRange(passageId);
      const { sdk: { getPassageDisplay }, client } = yield* connection(versionId);
      const display = yield* request("youversion.html", () => getPassageDisplay(client, {
        versionId: Number(versionId), passageId, includeHeadings: true, includeNotes: true,
      }));
      // YouVersion marks each footnote with an empty span; show it with the shared note button.
      const { book, chapter } = yield* passageRange(passageId);
      const html = display.html.replace(/<span\b[^>]*\bdata-verse-footnote="([^"]*)"[^>]*\bdata-verse-footnote-content="([^"]*)"[^>]*><\/span>/g, (_, key: string, content: string) => {
        const text = noteText(decodeEntities(content));
        if (!text) return "";
        const parsed = tryParsePassage(`${book}.${chapter}${/^\d+$/.test(key) ? `.${key}` : ""}`);
        return noteHtml(`Note for ${parsed.ok ? formatPassageForDisplay(parsed.value) : `${book} ${chapter}`}`, text);
      });
      return {
        ...display,
        html,
        version: { id: String(display.version.id), abbreviation: display.version.localized_abbreviation, title: display.version.localized_title },
        attribution: `${display.attribution.text} · Source: YouVersion Platform`,
        attributionHtml: `${escapeHtml(display.attribution.text)} · Source: ${attributionLink("YouVersion Platform", "https://developers.youversion.com/")}`,
        yvpBibleVersion: display.version,
      };
    }),
  };
  const media = youVersionMedia(connection);
  return {
    ...withPromises(effects),
    effects: { ...effects, media },
    media: {
      listImages: (options?: YouVersionImagesOptions) => Effect.runPromise(media.listImages(options)),
      getImage: (id: string) => Effect.runPromise(media.getImage(id)),
      listVideos: (options?: YouVersionVideosOptions) => Effect.runPromise(media.listVideos(options)),
      getVideo: (id: string, options?: YouVersionVideoOptions) => Effect.runPromise(media.getVideo(id, options)),
    },
  };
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
