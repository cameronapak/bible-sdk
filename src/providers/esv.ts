import { Clock, Duration, Effect, Redacted, Schema } from "effect";
import { BOOK_VERSE_COUNTS, OSIS_BOOK_CODES, OSIS_BOOK_NAMES, formatPassageForDisplay, isOsisBookCode, tryParsePassage } from "grab-bcv";
import sanitizeHtml from "sanitize-html";
import { attributionLink, chapterSlices, displayCredit, passageRange, passageReference, textInstructions } from "../data-helpers.js";
import { ScriptureError, type BibleDisplayProvider, type ScripturePassage, type VersionUsage } from "../data-types.js";
import { httpGetJson, withPromises } from "../runtime.js";
import { unsupportedSearch, type PassageHit } from "../search.js";

const terms = "https://api.esv.org/";
const permissions = "https://www.crossway.org/permissions/";
const site = "https://www.esv.org/";
const version = { id: "ESV", abbreviation: "ESV", title: "English Standard Version", language: "en", languageName: "English" };
const credit = "English Standard Version (ESV) · Source: Crossway";
const attribution = "Keep the ESV notice with each quotation, link to www.esv.org on each page and include Crossway’s standard notice on your copyright page. Preserve wording. Mark omissions with an ellipsis without changing meaning.";
const limits = "Use at most 500 verses or half a book, whichever is less, per query, per page and in total local storage. Clear caches regularly. Share limits across servers: 60 requests/minute, 1,000/hour and 5,000/day.";
const ai = { status: "prohibited", reason: "No AI access or processing, including prompts, training, debugging, interpretation, summaries or answers. No TTS or synthetic speech. Keep responses out of logs and fixtures." } as const;
const commercial = "Only qualifying non-commercial use under the standard API terms. Get a formal license for commercial use.";
const response = Schema.decodeUnknownOption(Schema.Struct({
  parsed: Schema.Tuple([Schema.Tuple([Schema.Int, Schema.Int])]),
  passages: Schema.Tuple([Schema.String]),
}));
// Select only reference metadata. Never attach a decoding failure containing excerpts to an error.
const searchResponse = Schema.decodeUnknownOption(Schema.Struct({
  page: Schema.Int, total_pages: Schema.Int, total_results: Schema.Int,
  results: Schema.Array(Schema.Struct({ reference: Schema.NonEmptyString })),
}));
const unavailable = () => new ScriptureError({ code: "unavailable", message: "Choose an available ESV book, chapter or verse." });
const edition = (id: string) => id === version.id ? Effect.void : Effect.fail(unavailable());
const invalid = () => new ScriptureError({ code: "invalid_response", message: "Crossway did not return the requested passage with its ESV notice." });

function displayHtml(body: string) {
  let hasContent = false;
  const html = sanitizeHtml(body, {
    allowedTags: ["div", "p", "br", "span", "sup", "sub", "b", "i", "em", "strong", "small", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6", "a"],
    allowedAttributes: { "*": ["class"], a: ["href"] },
    allowedClasses: { "*": ["scripture-heading", "scripture-verse-number", "poetry", "line", "indent", "small-caps", "chapter-num"] },
    nonTextTags: ["script", "style", "textarea", "option", "xmp", "iframe", "template", "svg", "math"],
    exclusiveFilter(frame) {
      if (frame.tag === "p" && /\p{L}/u.test(frame.text.replace(/\(ESV\)\s*$/, ""))) hasContent = true;
      return false;
    },
    transformTags: {
      "*": (tagName, attrs) => {
        if (tagName === "a" && !attrs.href?.startsWith(site)) return { tagName: "span", attribs: {} };
        if (/^h[1-6]$/.test(tagName)) attrs.class = "scripture-heading";
        else if (attrs.class?.split(/\s+/).includes("verse-num")) attrs.class = "scripture-verse-number";
        return { tagName, attribs: attrs };
      },
    },
  });
  // Check the visible notice after sanitization, including when the label is a link.
  const visible = sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} });
  if (!hasContent || !visible.trimEnd().endsWith("(ESV)")) throw invalid();
  return html;
}

/** Server only. Use your own private key. Never send ESV responses to AI or synthetic speech. */
export function createEsvProvider({ apiKey }: { apiKey: string | Redacted.Redacted<string> }) {
  if (typeof window !== "undefined" || "importScripts" in globalThis) {
    throw new ScriptureError({ code: "unsupported", message: "Use the ESV provider on your server only." });
  }
  const key = Redacted.isRedacted(apiKey) ? apiKey : Redacted.make(apiKey);
  if (!Redacted.value(key) || !/^[!-~]+$/.test(Redacted.value(key))) {
    throw new ScriptureError({ code: "authentication", message: "Supply your application's private Crossway API key." });
  }
  const starts: number[] = [];
  const load = Effect.fnUntraced(function*(url: string) {
    const now = yield* Clock.currentTimeMillis;
    while (starts.length && starts[0] <= now - 86_400_000) starts.shift();
    if (starts.length >= 5000 || starts.at(-1000)! > now - 3_600_000 || starts.at(-60)! > now - 60_000) {
      return yield* new ScriptureError({ code: "rate_limit", message: limits });
    }
    starts.push(now);
    return yield* httpGetJson("esv.passage", url, {
      sensitive: true, retry: false, redirect: "error",
      setHeaders: headers => headers.set("Authorization", `Token ${Redacted.value(key)}`),
    });
  });
  const passage = Effect.fnUntraced(function*(id: string, passageId: string, format: "text" | "html") {
    yield* edition(id);
    const range = yield* passageRange(passageId, true);
    const { book, chapter, first = 1, endChapter = chapter } = range;
    if (!isOsisBookCode(book)) return yield* unavailable();
    const counts = BOOK_VERSE_COUNTS[book];
    const last = range.last ?? counts[endChapter];
    if (!counts[chapter] || !counts[endChapter] || first > counts[chapter] || last > counts[endChapter]) return yield* unavailable();
    const size = chapterSlices(range).reduce((sum, part) => sum + (part.last ?? counts[part.chapter]) - (part.first ?? 1) + 1, 0);
    const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
    if (size > Math.min(500, total / 2)) return yield* new ScriptureError({ code: "unsupported", message: limits });

    const reference = passageReference(OSIS_BOOK_NAMES[book], range);
    const query = new URLSearchParams({
      q: reference, "include-passage-references": "false", "include-verse-numbers": String(format === "html"),
      "include-headings": String(format === "html"), "include-footnotes": "false",
      "include-short-copyright": "true", "include-copyright": "false",
    });
    if (format === "text") query.set("line-length", "0");
    else {
      query.set("include-audio-link", "false");
      query.set("include-css-link", "false");
      query.set("inline-styles", "false");
    }
    const url = `${terms}v3/passage/${format}/?${query}`;
    const result = response(yield* load(url));
    // Never include the response or a schema error containing it in diagnostics.
    if (result._tag === "None") return yield* invalid();
    const { parsed: [[start, end]], passages: [body] } = result.value;
    const prefix = (OSIS_BOOK_CODES.indexOf(book) + 1) * 1_000_000;
    if (start !== prefix + chapter * 1000 + first || end !== prefix + endChapter * 1000 + last) return yield* invalid();
    return {
      body, url, reference, version: { ...version },
      licenses: [{ name: "Crossway ESV API terms", url: terms }],
      instructions: [
        { code: "esv-terms", level: "required", appliesTo: "all", text: `${commercial} ${attribution} ${limits}`, urls: [site, terms] },
        { code: "esv-no-ai", level: "required", appliesTo: "all", text: ai.reason, urls: [terms, permissions] },
      ] satisfies ScripturePassage["instructions"],
    };
  });
  const effects: BibleDisplayProvider & { readonly id: "esv" } = {
    id: "esv", defaultVersionId: version.id, crossChapter: true, cacheTimeToLive: Duration.zero, clearCache: Effect.void,
    search: {
      capabilities: { passages: { scope: "version", maxPageSize: 100 } },
      run: Effect.fn("esv.search")(function*(options, token) {
        if ((options.kind !== undefined && options.kind !== "passages") || options.apiBible || options.youversion) return yield* unsupportedSearch();
        yield* edition(options.versionId ?? version.id);
        const page = Number(token ?? 1);
        if (token !== undefined && (!Number.isSafeInteger(page) || page < 2 || String(page) !== token)) {
          return yield* new ScriptureError({ code: "invalid_reference", message: "Invalid ESV search cursor." });
        }
        const size = options.pageSize ?? 25;
        const query = new URLSearchParams({ q: options.query, page: String(page), "page-size": String(size) });
        const result = searchResponse(yield* load(`${terms}v3/passage/search/?${query}`));
        const badPage = () => new ScriptureError({ code: "invalid_response", message: "Crossway returned invalid search metadata." });
        if (result._tag === "None") return yield* badPage();
        const { page: actual, total_pages: pages, total_results: total, results } = result.value;
        if (actual !== page || total < 0 || !Number.isSafeInteger(total) || results.length > size ||
            (total === 0 ? page !== 1 || pages < 0 || pages > 1 || results.length !== 0 :
              pages !== Math.ceil(total / size) || page > pages || !results.length || (page - 1) * size + results.length > total)) {
          return yield* badPage();
        }
        const items: PassageHit[] = [];
        for (const { reference } of results) {
          const parsed = tryParsePassage(reference);
          if (!parsed.ok || parsed.value.rangeType !== "single") return yield* badPage();
          const passageId = parsed.value.canonical;
          items.push({ sourceId: passageId, passageId, reference: formatPassageForDisplay(parsed.value) });
        }
        return { kind: "passages", items, total, nextToken: page < pages ? String(page + 1) : null } as const;
      }),
    },
    listVersions: () => Effect.sync(() => [{ ...version }]),
    listBooks: id => Effect.map(edition(id), () => OSIS_BOOK_CODES.map(id => ({ id, title: OSIS_BOOK_NAMES[id] }))),
    listChapters: (id, book) => Effect.gen(function*() {
      yield* edition(id);
      if (!isOsisBookCode(book)) return yield* unavailable();
      return Object.keys(BOOK_VERSE_COUNTS[book]).map(n => ({ number: Number(n), passageId: `${book}.${n}` }));
    }),
    getUsage: id => Effect.map(edition(id), (): VersionUsage => ({
      provider: "esv", version: { ...version }, reviewedAt: "2026-12-25", attribution,
      commercial: { status: "prohibited", reason: commercial }, cache: { status: "conditional", reason: limits },
      offline: { status: "prohibited", reason: "No full offline Bible under the standard API terms. Check separate distribution rights." },
      ai: { prompt: { ...ai }, training: { ...ai } }, reporting: { kind: "none", text: "No view reporting specified by the API terms." },
      privacy: "Crossway receives your server IP and requested reference or search query. Keep keys, queries, cursors and responses out of logs and AI.",
      sources: [{ label: "ESV API terms", url: terms }, { label: "Digital permissions", url: permissions }],
    })),
    getPassageData: (id, passageId) => Effect.gen(function*(): Effect.fn.Return<ScripturePassage, ScriptureError> {
      const { body, url, instructions, ...metadata } = yield* passage(id, passageId, "text");
      const notice = /\(ESV\)\s*$/.exec(body);
      const text = notice && body.slice(0, notice.index).trimEnd();
      if (!text?.trim()) return yield* invalid();
      return {
        ...metadata, provider: "esv", source: { versionId: id, url }, requestedPassageId: passageId, passageId, text,
        numbering: "unknown", attribution: { text: credit, urls: [site, terms] }, instructions: [...textInstructions(), ...instructions],
        display: { format: "text", whitespace: "pre-wrap", attributionPlacement: "after-passage", direction: "ltr", language: "en" },
      };
    }),
    getPassageDisplay: (id, passageId) => Effect.gen(function*() {
      const { body, reference, version, instructions, licenses } = yield* passage(id, passageId, "html");
      const html = yield* Effect.try({ try: () => displayHtml(body), catch: invalid });
      return {
        html, reference, version, attribution: credit, instructions, licenses,
        ...displayCredit(attributionLink("English Standard Version (ESV)", site, "translation"), attributionLink("Crossway", terms, "provider")),
        direction: "ltr" as const, containerAttributes: { class: "scripture-bible", lang: "en" },
      };
    }),
  };
  return withPromises(effects);
}
