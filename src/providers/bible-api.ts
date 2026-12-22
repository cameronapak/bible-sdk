import { Clock, Effect, Schema } from "effect";
import { ScriptureError, type BibleDisplayProvider, type ScripturePassage } from "../data-types.js";
import { attributionLink, bookId, displayCredit, escapeHtml, passageChapters, passageRange, requestCache, SourceLanguage, textInstructions } from "../data-helpers.js";
import { decodeResponse, httpGetJson, providerBaseUrl, withPromises } from "../runtime.js";
import { bibleApiUsage, localUsage } from "../usage.js";

export type BibleApiOptions = {
  /** HTTP(S) origin and optional path of a self-hosted Bible API deployment. */
  baseUrl?: string;
};

const ttl = "24 hours";
const ttlMillis = 24 * 60 * 60 * 1000;
const termsUrl = "https://bible-api.com/";
const rightsUrl = "https://github.com/seven1m/open-bibles#translation-details";
const formatNotice = "Plain-text extract: Psalm superscriptions, headings, notes, translator emphasis and poetry structure may be missing. Verse-per-line layout is SDK formatting, not publisher layout.";
const hebrewWarning = "Source text warning: the Leningrad source contains joined words and slash markers. Text is returned unchanged; it is not a verified reader-quality Hebrew edition.";
// tftp's combined verses (<v id="6-8"/>) in open-bibles 3c3298f. bible-api.com's importer stores each under its first number.
const tftpRanges = (book: string, chapter: number) => "MAT.7.13-14 MAT.9.20-21 MAT.10.9-10 MAT.10.11-12 MAT.11.29-30 MAT.13.20-21 MAT.14.3-4 MAT.15.37-38 MAT.23.13-14 MAT.24.37-39 MRK.1.1-2 MRK.2.1-2 MRK.15.42-43 LUK.1.1-2 LUK.1.54-55 LUK.2.6-7 LUK.2.22-23 LUK.2.29-32 LUK.5.8-9 LUK.8.28-29 LUK.17.35-36 LUK.21.3-4 JHN.4.1-2 JHN.4.6-8 JHN.4.43-44 JHN.5.3-4 JHN.11.56-57 ACT.1.24-25 ACT.4.21-22 ACT.7.49-50 ACT.8.1-2 ACT.8.36-37 ACT.13.38-39 ACT.15.33-34 ACT.21.27-29 ACT.28.28-29 ROM.9.11-12 ROM.16.23-24 1CO.11.11-12 2CO.1.15-16 2CO.12.3-4 EPH.5.22-23 EPH.5.29-30 PHP.1.15-16 PHP.2.29-30 TIT.3.4-5 HEB.3.3-4 1JN.2.12-13 REV.4.7-8 REV.4.9-10 REV.16.15-16 REV.18.12-13".split(" ").flatMap((id) => {
  const [b, c, first, last] = id.split(/[.-]/);
  return b === book && Number(c) === chapter ? [[Number(first), Number(last)] as const] : [];
});
const positive = Schema.Int.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(Number.MAX_SAFE_INTEGER));
const translation = Schema.Struct({
  identifier: Schema.NonEmptyString, name: Schema.NonEmptyString,
  language: Schema.String, language_code: SourceLanguage, license: Schema.NonEmptyString,
});
const catalogResponse = decodeResponse(Schema.Struct({ translations: Schema.Array(translation) }));
const booksResponse = decodeResponse(Schema.Struct({ translation, books: Schema.Array(Schema.Struct({ id: Schema.NonEmptyString, name: Schema.String })) }));
const chaptersResponse = decodeResponse(Schema.Struct({ translation, chapters: Schema.Array(Schema.Struct({ book_id: Schema.String, chapter: positive })) }));
const chapterResponse = decodeResponse(Schema.Struct({ translation, verses: Schema.Array(Schema.Struct({
  book_id: Schema.String, book: Schema.NonEmptyString, chapter: positive, verse: positive, text: Schema.String,
})) }));
const version = (item: typeof translation.Type) => ({
  id: item.identifier, title: item.name, abbreviation: item.identifier,
  language: new Intl.Locale(item.language_code).toString(), languageName: item.language,
});
// The public service needs no credential; its abuse middleware may return 403.
const denied = ({ status }: { status: number }) => status === 401 || status === 403
  ? new ScriptureError({ code: "unavailable", message: "Bible API denied this request. Check access and hosted-service limits." }) : undefined;
const invalidResponse = () => new ScriptureError({ code: "invalid_response", message: "Bible API returned inconsistent passage or discovery data." });

/** Key-free JSON provider. Shared by DOM-free data clients and browser displays. */
export function createBibleApiProvider({ baseUrl = termsUrl }: BibleApiOptions = {}) {
  const endpoint = providerBaseUrl(baseUrl);
  const hosted = `${endpoint}/` === termsUrl;
  const provider = attributionLink(hosted ? "bible-api.com" : "Bible API", endpoint, "provider");
  const cache = requestCache(ttl);
  const requestStarts: number[] = [];
  // IDs are path segments, not references or URLs. Reject dot segments before URL parsing.
  const versionId = (id: string) => /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(id)
    ? Effect.void : Effect.fail(new ScriptureError({ code: "unavailable", message: "Use a Bible API translation identifier." }));
  const url = (...parts: (string | number)[]) => `${endpoint}/data${parts.map((part) => `/${encodeURIComponent(part)}`).join("")}`;
  const load = <A>(sourceUrl: string, decode: (value: unknown) => Effect.Effect<A, ScriptureError>) => cache.get(sourceUrl, () => Effect.gen(function*() {
    // Count only actual loads, including discovery. Other clients on this IP may exhaust the quota sooner.
    if (hosted) {
      const now = yield* Clock.currentTimeMillis;
      while (requestStarts.length && requestStarts[0] <= now - 30_000) requestStarts.shift();
      if (requestStarts.length >= 15) return yield* new ScriptureError({ code: "rate_limit", message: "bible-api.com allows 15 requests per 30 seconds per IP. Try again later." });
      requestStarts.push(now);
    }
    const value = yield* httpGetJson("bibleApi.fetch", sourceUrl, { retry: false, check: denied });
    const data = yield* decode(value);
    return { data, expiresAt: (yield* Clock.currentTimeMillis) + ttlMillis };
  }));
  const checkTranslation = (actual: string, expected: string) => actual === expected ? Effect.void : Effect.fail(invalidResponse());
  const isWeb = (item: typeof translation.Type) => hosted && item.identifier === "web" && item.name === "World English Bible"
    && new Intl.Locale(item.language_code).language === "en" && item.language === "English" && item.license === "Public Domain";
  const chapter = (id: string, book: string, number: number) => Effect.gen(function*() {
    yield* versionId(id);
    return yield* load(url(id, book, number), (value) => chapterResponse(value).pipe(Effect.flatMap((data) => {
      const verses = data.verses;
      return data.translation.identifier !== id || !verses.length || verses.some((verse, index) =>
        verse.book_id !== book || verse.chapter !== number || (index > 0 && verse.verse <= verses[index - 1].verse))
        ? Effect.fail(invalidResponse()) : Effect.succeed(data);
    })));
  });
  const passage = Effect.fnUntraced(function*(id: string, passageId: string) {
    const load = (book: string, number: number) => Effect.gen(function*() {
      const { data, expiresAt } = yield* chapter(id, book, number);
      const numbers = data.verses.map((v) => v.verse);
      // Trust a pinned range only while this chapter still matches that import: first verse present, the rest absent.
      const bridges = id === "tftp" ? tftpRanges(book, number).filter(([first, last]) => numbers.includes(first) && !numbers.some((n) => n > first && n <= last)) : [];
      // The numbers a combined verse covers are present, so a range may start or end on them.
      const covered = bridges.flatMap(([first, last]) => Array.from({ length: last - first }, (_, index) => first + index + 1));
      return { ...data, expiresAt, name: data.verses[0].book, numbers: [...numbers, ...covered], bridges, url: url(id, book, number) };
    });
    // A request that starts or ends inside a combined verse resolves to the whole combined verse.
    const range = yield* passageRange(passageId, true);
    const endChapter = range.endChapter ?? range.chapter;
    const widen = (chapter: number, verse: number | undefined, end: 0 | 1) =>
      verse === undefined || id !== "tftp" ? verse : tftpRanges(range.book, chapter).find(([first, last]) => verse >= first && verse <= last)?.[end] ?? verse;
    const first = widen(range.chapter, range.first, 0), last = widen(endChapter, range.last, 1);
    const widened = first !== range.first || last !== range.last
      ? `${range.book}.${range.chapter}.${first}${range.endChapter ? `-${range.endChapter}.${last}` : last !== first ? `-${last}` : ""}` : undefined;
    let resolvedId = widened ?? passageId;
    let selection = yield* passageChapters(resolvedId, id, load);
    const confirms = (chapter: number, end: 0 | 1, verse?: number) => selection.parts.find(({ number }) => number === chapter)!.payload.bridges.some((bridge) => bridge[end] === verse);
    if (widened && !((first === range.first || confirms(range.chapter, 0, first)) && (last === range.last || confirms(endChapter, 1, last)))) {
      selection = yield* passageChapters(resolvedId = passageId, id, load);
    }
    const { parts, source, reference } = selection;
    // Other gaps (omitted verses, or ranges the table doesn't confirm) leave the verse's extent unknown.
    const chapters = parts.map(({ payload, includes }) => payload.verses.flatMap((v, index) => {
      const end = payload.bridges.find(([start]) => start === v.verse)?.[1] ?? v.verse;
      const next = payload.verses[index + 1]?.verse;
      return includes(v.verse) ? [{ ...v, label: end > v.verse ? `${v.verse}-${end}` : `${v.verse}`, skipped: next !== undefined && next > end + 1 ? `${end + 1}${next > end + 2 ? `-${next - 1}` : ""}` : undefined }] : [];
    }));
    const gaps = chapters.flat().flatMap((v) => v.skipped ? [`${v.book_id}.${v.chapter}.${v.skipped}`] : []);
    const expiresAt = Math.min(...parts.map(({ payload }) => payload.expiresAt));
    const item = parts[0].payload.translation;
    const licenseLinks = [...item.license.matchAll(/https?:\/\/[^\s)]+/g)].map(([link]) => link);
    const hebrew = item.identifier === "leningrad";
    // WEB's publisher confirms public domain status. Don't infer that from other imports.
    const compact = isWeb(item);
    const attribution = `${item.name}. ${item.license} · Source: Bible API${hebrew ? ` · ${hebrewWarning}` : ""}`;
    const result: ScripturePassage = {
      provider: "bible-api", source, requestedPassageId: passageId, passageId: resolvedId, reference,
      // An empty verse (blt's empty source markers) adds no line, so the SDK never makes a blank line inside a chapter.
      text: chapters.map((verses) => verses.flatMap((verse) => verse.text.trim() ? [verse.text] : []).join("\n")).filter(Boolean).join("\n\n"),
      version: { ...version(item), sourceLanguage: item.language_code },
      attribution: { text: attribution, urls: [...new Set([endpoint, rightsUrl, ...licenseLinks])] },
      licenses: [{ name: item.license, url: licenseLinks[0] || rightsUrl }],
      cache: { expiresAt }, numbering: "unknown",
      display: { format: "text", whitespace: "pre-wrap", attributionPlacement: "after-passage", language: version(item).language, direction: new Intl.Locale(item.language_code).language === "he" ? "rtl" : "ltr" },
      instructions: [
        ...textInstructions(),
        { code: "bible-api-source", level: "notice", appliesTo: "all", text: `${formatNotice} Received verse strings, including Unicode, punctuation and internal line breaks, are preserved; the SDK adds a line break between verses that have text. Missing content and red-letter markers cannot be reconstructed from this JSON. Source numbering is not mapped to another edition. This is SDK guidance, not an edition attribution notice.`, urls: [termsUrl, rightsUrl] },
        { code: "bible-api-hosted-limits", level: "required", appliesTo: "all", text: "The public bible-api.com service allows 15 requests per 30 seconds per IP, prohibits whole-Bible downloads, and guarantees neither availability nor correctness. This adapter does not retry automatically. Independent clients can share an IP quota; self-hosted deployments have their own policies.", urls: [termsUrl] },
        { code: "bible-api-license", level: "required", appliesTo: "all", text: compact
          ? "World English Bible is public domain. Use its name only for faithful copies of the translation."
          : `Preserve this edition's notice: ${item.license}. Follow its source terms. Creative Commons editions require attribution and license links and may require change notices and share-alike licensing of adaptations. A Public Domain label is the provider's assertion, not a worldwide rights guarantee.`, urls: [rightsUrl, ...licenseLinks] },
        ...(gaps.length ? [{ code: "bible-api-verse-gap", level: "notice" as const, appliesTo: "all" as const, text: `This source has no ${gaps.join(", ")}. bible-api.com does not say whether the verse before each gap also contains the missing verses (a combined range stored under its first number) or the edition omits them. Labels and references follow the received numbers, and displays give those preceding verses no text target.`, urls: [rightsUrl] }] : []),
        ...(hebrew ? [{ code: "bible-api-hebrew-source", level: "notice" as const, appliesTo: "all" as const, text: hebrewWarning, urls: ["https://github.com/seven1m/open-bibles#hebrew-leningrad-codex"] }] : []),
      ],
    };
    return { data: result, chapters, compact };
  });
  const effects: BibleDisplayProvider & { readonly id: "bible-api" } = {
    id: "bible-api", defaultVersionId: "web", crossChapter: true, cacheTimeToLive: ttl, clearCache: cache.clear,
    getUsage: Effect.fn("bibleApi.getUsage")(function*(id) {
      const matches = (yield* load(url(), catalogResponse)).data.translations.filter(t => t.identifier === id);
      if (matches.length > 1) return yield* invalidResponse();
      const [item] = matches;
      if (!item) return yield* new ScriptureError({ code: "unavailable", message: "Unknown Bible API edition." });
      const notice = `Preserve the edition notice and source links: ${item.license}${hosted && id === "leningrad" ? ` ${hebrewWarning}` : ""}`;
      const links = [...item.license.matchAll(/https?:\/\/[^\s)]+/g)].map(([url]) => ({ label: "Edition license", url }));
      if (!hosted) return localUsage("bible-api", version(item), notice, links);
      const usage = bibleApiUsage(version(item), isWeb(item), notice, rightsUrl);
      return { ...usage, sources: [...usage.sources, ...links] };
    }),
    listVersions: Effect.fn("bibleApi.listVersions")(function*() {
      return (yield* load(url(), catalogResponse)).data.translations.map(version);
    }),
    listBooks: Effect.fn("bibleApi.listBooks")(function*(id) {
      yield* versionId(id);
      const { data } = yield* load(url(id), (value) => booksResponse(value).pipe(Effect.tap((data) => checkTranslation(data.translation.identifier, id))));
      return data.books.map((book) => ({ id: book.id, title: book.name }));
    }),
    listChapters: Effect.fn("bibleApi.listChapters")(function*(id, book) {
      yield* versionId(id);
      yield* bookId(book);
      const { data } = yield* load(url(id, book), (value) => chaptersResponse(value).pipe(Effect.flatMap((data) =>
        data.translation.identifier !== id || data.chapters.some((item, index) => item.book_id !== book || (index > 0 && item.chapter <= data.chapters[index - 1].chapter))
          ? Effect.fail(invalidResponse()) : Effect.succeed(data))));
      return data.chapters.map(({ chapter: number }) => ({ number, passageId: `${book}.${number}` }));
    }),
    getPassageData: Effect.fn("bibleApi.getPassageData")(function*(id, passageId) {
      return (yield* passage(id, passageId)).data;
    }),
    getPassageDisplay: Effect.fn("bibleApi.getPassageDisplay")(function*(id, passageId) {
      const { data, chapters, compact } = yield* passage(id, passageId);
      const license = data.licenses[0];
      const attribution = displayCredit(
        `${escapeHtml(data.version.title)}. ${attributionLink(license.name!, license.url)}${license.url !== rightsUrl ? ` · <span data-credit="rights">${attributionLink("Imported source/rights", rightsUrl)}</span>` : ""}`,
        provider, id === "leningrad" ? hebrewWarning : undefined,
      );
      return {
        html: chapters.map((verses) => verses.map((verse) => {
          const address = verse.text.trim() && !verse.skipped ? ` data-scripture-passage-id="${verse.book_id}.${verse.chapter}.${verse.label}"` : "";
          return `<span class="scripture-verse"${address} style="white-space:pre-wrap;overflow-wrap:anywhere"><sup class="scripture-verse-number">${verse.label}</sup> ${escapeHtml(verse.text)}</span>`;
        }).join("<br>")).join("<br><br>"),
        reference: data.reference, version: data.version, attribution: data.attribution.text,
        attributionHtml: attribution.attributionHtml,
        credit: compact ? { editionHtml: attributionLink(data.version.title, rightsUrl, "translation"), providerHtml: provider, inline: true } : attribution.credit,
        instructions: data.instructions, licenses: data.licenses,
        direction: data.display.direction, containerAttributes: { class: "scripture-bible", lang: data.display.language || "" }, cache: data.cache,
      };
    }),
  };
  return withPromises(effects);
}
