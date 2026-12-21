import { Effect, Predicate, Schema } from "effect";
import sanitizeHtml from "sanitize-html";
import { ScriptureError, type BibleDisplayProvider } from "../data-types.js";
import { attributionLink, bookId, escapeHtml, passageRange, requestCache, SourceLanguage, textInstructions, validateVerses } from "../data-helpers.js";
import { decodeResponse, httpGetJson, providerBaseUrl, withPromises, type HttpGetOptions } from "../runtime.js";
import { sanitizePassage, type PublisherNote } from "./publisher-notes.js";

export type FetchBibleOptions = {
  /** HTTP(S) collection directory containing manifest.json. Defaults to https://v1.fetch.bible/. */
  baseUrl?: string;
  /** Absolute HTTP(S) URL of fetch-client 2.6.0's dist/client.css. Defaults to jsDelivr. */
  stylesheetUrl?: string;
  /** Explicitly declare commercial use; the upstream default is noncommercial. */
  usage: {
    commercial: boolean;
    attributionless?: boolean;
    limitless?: boolean;
    derivatives?: boolean | "same-license";
  };
};

// The fetch.bible client's stylesheet, served from npm through jsDelivr. Bible SDK does not install the client.
const stylesheet = "https://cdn.jsdelivr.net/npm/@gracious.tech/fetch-client@2.6.0/dist/client.css";

// The rest of this section ports logic from the MIT-0 fetch.bible client 2.6.0 (@gracious.tech/fetch-client and
// @gracious.tech/bible-references 1.2.1). openapi/fetch-bible/README.md lists what it must preserve.
const books = "gen exo lev num deu jos jdg rut 1sa 2sa 1ki 2ki 1ch 2ch ezr neh est job psa pro ecc sng isa jer lam ezk dan hos jol amo oba jon mic nam hab zep hag zec mal mat mrk luk jhn act rom 1co 2co gal eph php col 1th 2th 1ti 2ti tit phm heb jas 1pe 2pe 1jn 2jn 3jn jud rev".split(" ");
const englishNames = new Map(books.map((book, index) => [book, ["Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy", "Joshua", "Judges", "Ruth", "1 Samuel", "2 Samuel", "1 Kings", "2 Kings", "1 Chronicles", "2 Chronicles", "Ezra", "Nehemiah", "Esther", "Job", "Psalms", "Proverbs", "Ecclesiastes", "Song of Songs", "Isaiah", "Jeremiah", "Lamentations", "Ezekiel", "Daniel", "Hosea", "Joel", "Amos", "Obadiah", "Jonah", "Micah", "Nahum", "Habakkuk", "Zephaniah", "Haggai", "Zechariah", "Malachi", "Matthew", "Mark", "Luke", "John", "Acts", "Romans", "1 Corinthians", "2 Corinthians", "Galatians", "Ephesians", "Philippians", "Colossians", "1 Thessalonians", "2 Thessalonians", "1 Timothy", "2 Timothy", "Titus", "Philemon", "Hebrews", "James", "1 Peter", "2 Peter", "1 John", "2 John", "3 John", "Jude", "Revelation"][index]!]));

type Usage = Required<FetchBibleOptions["usage"]>;
type Restrictions = {
  forbid_limitless: boolean; forbid_commercial: boolean; forbid_derivatives: boolean | "same-license";
  forbid_attributionless: boolean; forbid_other: boolean;
};
type License = { readonly name: string; readonly url: string; readonly restrictions: Restrictions };
type Bible = {
  readonly id: string; readonly language: string; readonly direction: "ltr" | "rtl";
  readonly name: { readonly local: string; readonly localAbbrev: string; readonly english: string; readonly englishAbbrev: string };
  readonly books: ReadonlySet<string>; readonly attribution: string; readonly attributionUrl: string; readonly licenses: readonly License[];
};

const entries = (value: unknown): [string, unknown][] => Predicate.isObject(value) ? Object.entries(value) : [];
const stringOr = (value: unknown) => Predicate.isString(value) ? value : "";
const strings = (value: unknown) => Array.isArray(value) ? value.filter(Predicate.isString) : [];

function restrictions(value: unknown): Restrictions | undefined {
  if (!Predicate.isObject(value)) return undefined;
  const { forbid_limitless, forbid_commercial, forbid_derivatives, forbid_attributionless, forbid_other } = value;
  if (![forbid_limitless, forbid_commercial, forbid_attributionless, forbid_other].every(Predicate.isBoolean)) return undefined;
  if (!Predicate.isBoolean(forbid_derivatives) && forbid_derivatives !== "same-license") return undefined;
  return { forbid_limitless, forbid_commercial, forbid_derivatives, forbid_attributionless, forbid_other } as Restrictions;
}

// `forbid_other` never filters, as upstream.
const allows = (usage: Usage) => ({ restrictions: r }: License) =>
  (!usage.commercial || !r.forbid_commercial) && (!usage.attributionless || !r.forbid_attributionless)
  && (!usage.derivatives || !r.forbid_derivatives || (usage.derivatives === "same-license" && r.forbid_derivatives === "same-license"))
  && (!usage.limitless || !r.forbid_limitless);

function readBible(id: string, value: unknown, standard: ReadonlyMap<string, Omit<License, "url">>): Bible | undefined {
  if (!Predicate.isObject(value)) return undefined;
  const { name: rawName, copyright, year } = value;
  if (!Predicate.isObject(rawName) || !Predicate.isObject(copyright) || !Predicate.isNumber(year)) return undefined;
  const name = { local: stringOr(rawName.local), localAbbrev: stringOr(rawName.local_abbrev), english: stringOr(rawName.english), englishAbbrev: stringOr(rawName.english_abbrev) };
  // `true` means the whole testament. Availability ignores `partial`, as upstream.
  const testament = (value: unknown, all: readonly string[]) => value === true ? all : strings(value).filter((book) => englishNames.has(book));
  const available = new Set([...testament(value.books_ot, books.slice(0, 39)), ...testament(value.books_nt, books.slice(39))]);
  const licenses = (Array.isArray(copyright.licenses) ? copyright.licenses : []).flatMap((item: unknown): License[] => {
    if (!Predicate.isObject(item)) return [];
    const { license, url } = item;
    if (!Predicate.isString(url)) return [];
    const known = Predicate.isString(license) ? standard.get(license) : undefined;
    if (known) return [{ ...known, url }];
    const custom = restrictions(license);
    return custom ? [{ name: "Custom license", url, restrictions: custom }] : [];
  });
  if ((!name.local && !name.english) || !available.size || !licenses.length) return undefined;
  return {
    id, language: id.slice(0, 3), direction: value.direction === "rtl" ? "rtl" : "ltr", name, books: available,
    attribution: stringOr(copyright.attribution), attributionUrl: stringOr(copyright.attribution_url), licenses,
  };
}

/** Repairs the manifest one entry at a time, so one malformed entry cannot hide the whole collection. */
function readManifest(raw: unknown, usage: Usage) {
  if (!Predicate.isObject(raw)) return undefined;
  const manifest = raw;
  const ignored: string[] = [];
  const standard = new Map<string, Omit<License, "url">>();
  for (const [id, value] of entries(manifest.licenses)) {
    const parsed = Predicate.isObject(value) ? restrictions(value.restrictions) : undefined;
    const name = Predicate.isObject(value) ? value.name : undefined;
    if (parsed && Predicate.isString(name)) standard.set(id, { name, restrictions: parsed });
    else ignored.push(`licenses/${id}`);
  }
  const languages = new Map<string, string>();
  for (const [code, value] of entries(manifest.languages)) {
    const language: { [key: string]: unknown } = Predicate.isObject(value) ? value : {};
    const local = stringOr(language.local) || stringOr(language.english);
    if (local) languages.set(code, stringOr(language.english) || local);
    else ignored.push(`languages/${code}`);
  }
  const bibles: Bible[] = [];
  for (const [id, value] of entries(manifest.bibles)) {
    // A dot segment changes the path, and encodeURIComponent throws on lone surrogates.
    const validSegment = id !== "." && id !== ".." && !/\p{Surrogate}/u.test(id);
    const bible = validSegment && languages.has(id.slice(0, 3)) ? readBible(id, value, standard) : undefined;
    if (!bible) ignored.push(`bibles/${id}`);
    else {
      const licenses = bible.licenses.filter(allows(usage));
      if (licenses.length) bibles.push({ ...bible, licenses });
    }
  }
  bibles.sort((a, b) => a.name.local.localeCompare(b.name.local));
  return { bibles: new Map(bibles.map((bible) => [bible.id, bible])), languages, ignored };
}

// Index 0 is a placeholder at both levels. Empty verse slots stay. An omitted end verse means the end of the chapter.
const verseSlots = <A>(contents: readonly (readonly A[])[], chapter: number, first = 1, last?: number) =>
  (contents[chapter]?.slice(first, last === undefined ? undefined : last + 1) ?? []).map((content, index) => ({ verse: first + index, content }));
// HTML verses are [opening, contents, closing]. The client, not the CDN, adds the chapter wrapper.
function htmlPassage(contents: readonly (readonly (readonly string[])[])[], chapter: number, first?: number, last?: number) {
  const slots = verseSlots(contents, chapter, first, last);
  return slots.length ? `<div class="fb-chapter" data-c="${chapter}">${slots[0]!.content[0]}${slots.map(({ content }) => content[1]).join("")}${slots.at(-1)!.content[2]}</div>` : "";
}
const htmlAttribution = (bible: Bible, license: License) => `
            <div class="fb-attribution">
                <a href="${escapeHtml(bible.attributionUrl)}" target="_blank">${escapeHtml(bible.attribution)}</a>
                (<a href="${escapeHtml(license.url)}" target="_blank">${escapeHtml(license.name)}</a>)
            </div>
        `;

const textPart = Schema.Union([Schema.String, Schema.Struct({ type: Schema.Literals(["heading", "note"]), contents: Schema.String })]);
// A book needs at least one chapter after the placeholder; the client failed on `[[]]` too.
const chapters = <S extends Schema.Top>(verse: S) => Schema.Array(Schema.Array(verse)).check(Schema.isMinLength(2));
const textBookResponse = decodeResponse(Schema.Struct({ contents: chapters(Schema.Array(textPart)) }));
const htmlBookResponse = decodeResponse(Schema.Struct({ contents: chapters(Schema.Array(Schema.String)) }));
// A malformed name falls back to English, as upstream, instead of failing the book list.
const extraResponse = decodeResponse(Schema.Struct({ book_names: Schema.Record(Schema.String, Schema.Unknown) }));
const languagesResponse = decodeResponse(Schema.Array(SourceLanguage));
const invalidManifest = () => new ScriptureError({ code: "invalid_response", message: "fetch.bible returned an invalid manifest." });
// fetch.bible serves its HTML collection browser with status 200 for any path it lacks.
const missingFile: HttpGetOptions["check"] = ({ status, headers }) =>
  status === 200 && /^text\/html\s*(?:;|$)/i.test(headers["content-type"] ?? "") ? new ScriptureError({ code: "unavailable", message: "fetch.bible does not have this file." }) : undefined;

export function createFetchBibleProvider(options: FetchBibleOptions) {
  // Snapshot configuration so mutation cannot let cached resources bypass usage filtering.
  const usage: Usage = { ...{ commercial: false, attributionless: false, derivatives: false, limitless: true }, ...options.usage };
  const cache = requestCache();
  const endpoint = options.baseUrl === undefined ? "https://v1.fetch.bible/" : `${providerBaseUrl(options.baseUrl)}/`;
  const css = new URL(options.stylesheetUrl ?? stylesheet);
  if (!/^https?:$/.test(css.protocol) || css.username || css.password) {
    throw new TypeError("stylesheetUrl must be an HTTP(S) URL without credentials.");
  }
  const redirect = options.baseUrl === undefined ? undefined : "error";
  const get = (operation: string, path: string) => httpGetJson(operation, `${endpoint}${path}`, { check: missingFile, redirect });
  const version = (bible: Bible) => ({
    id: bible.id, title: bible.name.local || bible.name.english,
    abbreviation: bible.name.localAbbrev || bible.name.englishAbbrev || bible.id,
    language: new Intl.Locale(bible.language).language,
  });
  const catalog = Effect.fn("fetchBible.catalog")(function*() {
    return yield* cache.get("catalog", () => Effect.gen(function*() {
      const manifest = readManifest(yield* get("fetchBible.collection", "manifest.json"), usage);
      if (!manifest) return yield* invalidManifest();
      if (manifest.ignored.length) yield* Effect.logWarning(`fetch.bible: ignored ${manifest.ignored.length} invalid manifest entries: ${manifest.ignored.slice(0, 10).join(", ")}${manifest.ignored.length > 10 ? "…" : ""}`);
      yield* languagesResponse([...manifest.bibles.values()].map((bible) => bible.language));
      return manifest;
    }));
  });
  // Unknown versions and books fail before any book request.
  const availableBible = Effect.fnUntraced(function*(versionId: string, book?: string) {
    const { bibles } = yield* catalog();
    const bible = bibles.get(versionId);
    if (!bible) return yield* new ScriptureError({ code: "unavailable", message: "Version is unavailable for this usage configuration." });
    if (book && !bible.books.has(book)) return yield* new ScriptureError({ code: "unavailable", message: "Book is not available in this version." });
    return bible;
  });
  const bookPath = (versionId: string, book: string, format: "txt" | "html") => `bibles/${encodeURIComponent(versionId)}/${format}/${book}.json`;
  const textBook = Effect.fn("fetchBible.textBook")(function*(versionId: string, book: string) {
    const bible = yield* availableBible(versionId, book);
    const { contents } = yield* cache.get(JSON.stringify([versionId, book, "txt"]), () => get("fetchBible.textBook", bookPath(versionId, book, "txt")).pipe(Effect.flatMap(textBookResponse)));
    return { bible, contents };
  });
  const htmlBook = Effect.fnUntraced(function*(versionId: string, book: string) {
    yield* availableBible(versionId, book);
    return (yield* cache.get(JSON.stringify([versionId, book, "html"]), () => get("fetchBible.htmlBook", bookPath(versionId, book, "html")).pipe(Effect.flatMap(htmlBookResponse)))).contents;
  });
  // Local book names, falling back to English when a name is empty.
  const bookList = (versionId: string) => cache.get(JSON.stringify([versionId, "books"]), () => Effect.gen(function*() {
    const bible = yield* availableBible(versionId);
    const extra = yield* get("fetchBible.extras", `bibles/${encodeURIComponent(versionId)}/extra.json`).pipe(Effect.flatMap(extraResponse));
    return books.filter((book) => bible.books.has(book)).map((book) => ({ id: book, name: stringOr(Predicate.isObject(extra.book_names[book]) ? (extra.book_names[book] as { normal?: unknown }).normal : undefined) || englishNames.get(book)! }));
  }));
  const effects: BibleDisplayProvider & { readonly id: "fetch-bible" } = {
    id: "fetch-bible", defaultVersionId: "eng_bsb", notes: true,
    clearCache: cache.clear,
    listVersions: Effect.fn("fetchBible.listVersions")(function*() {
      const { bibles, languages } = yield* catalog();
      return [...bibles.values()].map((bible) => ({ ...version(bible), languageName: languages.get(bible.language) }));
    }),
    listBooks: Effect.fn("fetchBible.listBooks")(function*(versionId: string) {
      return (yield* bookList(versionId)).map((book) => ({ id: book.id.toUpperCase(), title: book.name }));
    }),
    listChapters: Effect.fn("fetchBible.listChapters")(function*(versionId: string, book: string) {
      const id = yield* bookId(book);
      const { contents } = yield* textBook(versionId, id.toLowerCase());
      return contents.flatMap((verses, number) => number > 0 && verses.length > 1 ? [{ number, passageId: `${book}.${number}` }] : []);
    }),
    getPassageData: Effect.fn("fetchBible.getPassageData")(function*(versionId, passageId, options) {
      const { book, chapter, first, last } = yield* passageRange(passageId);
      const nativeBook = book.toLowerCase();
      const { bible, contents } = yield* textBook(versionId, nativeBook);
      yield* validateVerses(verseSlots(contents, chapter).map(({ verse }) => verse), first, last);
      let text = "";
      // TXT conflates editorial headings with canonical Psalm superscriptions.
      // Native HTML identifies the latter as USFM descriptive titles (.fb-d).
      if (book === "PSA" && (first === undefined || first === 1)) {
        const html = yield* htmlBook(versionId, nativeBook);
        const titles: string[] = [];
        sanitizeHtml(htmlPassage(html, chapter, 1, 1), {
          allowedTags: sanitizeHtml.defaults.allowedTags,
          allowedAttributes: { "*": ["class"] },
          exclusiveFilter: (frame) => {
            const classes = frame.attribs.class?.split(/\s+/) ?? [];
            if (classes.includes("fb-d")) { titles.push(frame.text.trim()); return true; }
            return frame.tag === "sup" || classes.includes("fb-note");
          },
        });
        if (titles.length) text = `${titles.join("\n")}\n\n`;
      }
      // Notes sit inside verse content. Keep them out of the Scripture text.
      const notes: PublisherNote[] = [];
      for (const { verse, content } of verseSlots(contents, chapter, first, last)) {
        for (const part of content) {
          if (typeof part === "string") text += part;
          else if (options?.includeNotes && part.type === "note") {
            const body = part.contents.trim().replace(new RegExp(`^${chapter}:${verse}\\s+`), "");
            if (body) notes.push({ passageId: `${book}.${chapter}.${verse}`, offset: text.trimStart().length, text: body });
          }
        }
      }
      text = text.trim();
      for (const note of notes) note.offset = Math.min(note.offset, text.length);
      // The first license that passes the usage filter, in the client's text format.
      const attribution = `[${bible.licenses[0]!.name} - ${bible.attribution}]`;
      const name = (yield* bookList(versionId)).find((entry) => entry.id === nativeBook)!.name;
      const sourceLimitations = [
        { versions: ["eng_bstj", "eng_bstjb", "grc_lxx"], book: "EXO", firstChapter: 35, firstVerse: 1, lastChapter: 40, lastVerse: 38 },
        { versions: ["eng_bst", "eng_bstb", "eng_bstj", "eng_bstjb", "grc_bre", "grc_lxx"], book: "JER", firstChapter: 25, firstVerse: 14, lastChapter: 52, lastVerse: 34 },
      ].filter((limit) => limit.versions.includes(versionId)).map((limit) => ({
        kind: "source-trimming" as const,
        startPassageId: `${limit.book}.${limit.firstChapter}.${limit.firstVerse}`,
        endPassageId: `${limit.book}.${limit.lastChapter}.${limit.lastVerse}`,
        appliesToRequest: book === limit.book && chapter >= limit.firstChapter && chapter <= limit.lastChapter
          && (chapter !== limit.firstChapter || last === undefined || last >= limit.firstVerse)
          && (chapter !== limit.lastChapter || first === undefined || first <= limit.lastVerse),
      }));
      const nativeHtml = {
        containerAttributes: { class: "fetch-bible fb-plain scripture-bible no-notes no-chapters" },
        stylesheets: [{ kind: "bible" as const, href: css.href }],
      };
      return {
        provider: "fetch-bible", source: { url: `${endpoint}${bookPath(versionId, nativeBook, "txt")}`, versionId: bible.id },
        requestedPassageId: passageId, passageId,
        reference: `${name} ${chapter}${first === undefined ? "" : `:${first}${last !== first ? `-${last}` : ""}`}`,
        text, ...(options?.includeNotes && { notes }), version: { ...version(bible), sourceLanguage: bible.language },
        attribution: { text: `${attribution} · Source: fetch.bible`, urls: [bible.attributionUrl, ...bible.licenses.map((license) => license.url), "https://fetch.bible/"].filter(Boolean) },
        licenses: bible.licenses.map((license) => ({ name: license.name, url: license.url, restrictions: { ...license.restrictions } })),
        numbering: "kjv", sourceLimitations,
        display: { format: "text", whitespace: "pre-wrap", attributionPlacement: "after-passage", direction: bible.direction, language: version(bible).language, nativeHtml },
        instructions: [
          ...textInstructions(),
          { code: "fetch-bible-normalization", level: "notice", appliesTo: "all", text: "The official collection uses KJV-normalized numbering, retains empty verse slots, and contains only the Protestant 66-book canon. sourceLimitations identifies documented trimmed ranges for this edition and whether the request overlaps them, not why an individual verse is empty. This is not an exhaustive lossless-source guarantee.", urls: ["https://fetch.bible/content/", "https://fetch.bible/access/"] },
          { code: "fetch-bible-license", level: "required", appliesTo: "all", text: "Usage filtering does not verify legal permission. Check the returned licenses and restrictions for the selected translation, including commercial, derivative, attribution, and share-alike conditions.", urls: ["https://fetch.bible/legal/terms/"] },
          { code: "fetch-bible-native-html", level: "required", appliesTo: "html", text: "If you request native HTML through the display provider, apply its returned .fetch-bible container class and client stylesheet. The stylesheet separates notes from Scripture. Do not append inline attribution when displaying the separate attribution field.", urls: ["https://fetch.bible/access/client/"] },
        ],
      };
    }),
    getPassageDisplay: Effect.fn("fetchBible.getPassageDisplay")(function*(versionId: string, passageId: string) {
      const data = yield* effects.getPassageData(versionId, passageId);
      const nativeHtml = data.display.nativeHtml!;
      const { book, chapter, first, last } = yield* passageRange(passageId);
      const contents = yield* htmlBook(versionId, book.toLowerCase());
      const bible = yield* availableBible(versionId);
      return {
        html: sanitizePassage(htmlPassage(contents, chapter, first, last), {
          allowedTags: sanitizeHtml.defaults.allowedTags,
          allowedAttributes: { "*": ["class", "data-c", "data-v", "dir", "lang"], a: ["href"] },
          allowedSchemes: ["http", "https"],
        }, "fetch-bible", book).html,
        version: data.version, attribution: data.attribution.text,
        attributionHtml: `${sanitizeHtml(htmlAttribution(bible, bible.licenses[0]!), { allowedTags: ["a"], allowedAttributes: { a: ["href"] }, allowedSchemes: ["http", "https"] }).trim()} · Source: ${attributionLink("fetch.bible", "https://fetch.bible/")}`,
        instructions: data.instructions, licenses: data.licenses,
        direction: data.display.direction,
        containerAttributes: { ...nativeHtml.containerAttributes, lang: data.display.language || "" },
        stylesheets: nativeHtml.stylesheets,
      };
    }),
  };
  return withPromises(effects);
}
