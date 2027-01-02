#!/usr/bin/env node
// Compares the built TypeScript adapters with the Blood SDK on synthetic fixtures.
// Never contacts a Bible provider. Requires `pnpm build`, Blood 0.0.30, and
// `blood build --release` in experiments/blood-sdk.

import { strict as assert } from "node:assert";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const dist = join(root, "dist");
const bloodBin = process.env.BLOOD_BIN ?? join(here, "bible_sdk");
const tsOnly = process.argv.includes("--ts-only");

if (!existsSync(join(dist, "data.js"))) throw new Error("Run `pnpm build` from the repository root first.");
if (!tsOnly && !existsSync(bloodBin)) throw new Error("Run `blood build --release` in experiments/blood-sdk first.");

const { createScriptureClient } = await import(join(dist, "data.js"));
const { createAOLabProvider } = await import(join(dist, "providers/ao-lab.js"));
const { createYouVersionProvider } = await import(join(dist, "providers/youversion.js"));
const { createApiBibleProvider } = await import(join(dist, "providers/api-bible.js"));
const { createFetchBibleProvider } = await import(join(dist, "providers/fetch-bible.js"));
const { createBibleApiProvider } = await import(join(dist, "providers/bible-api.js"));

const dayOfYear = (year, month, day) => Math.round((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86_400_000) + 1;
const today = new Date();
const calendarYear = today.getFullYear();
const calendarDate = `${calendarYear}-01-06`;
const calendarDay = dayOfYear(calendarYear, 1, 6);

function route(pathOrTarget, body, options = {}) {
  const key = options.target ? "target" : "path";
  const isText = typeof body === "string";
  return {
    [key]: pathOrTarget,
    status: options.status ?? 200,
    body: isText ? body : JSON.stringify(body),
    contentType: options.contentType ?? (isText && options.html ? "text/html" : "application/json"),
  };
}

const publicDomain = {
  publicDomain: true,
  copyleft: false,
  commercialUse: "allowed",
  derivatives: "allowed",
  attribution: "not-required",
};

const aoTranslation = {
  id: "syn_ao",
  name: "Synthetic Bible",
  shortName: "SYN",
  language: "tam",
  languageName: "Tamil",
  languageEnglishName: "Tamil",
  license: publicDomain,
  licenseUrl: "https://example.test/ao-license",
  website: "https://example.test/ao",
  licenseNotice: null,
  licenseNotes: null,
};

const aoChapter = {
  translation: { ...aoTranslation, textDirection: "ltr" },
  book: { id: "JHN", name: "Synthetic John", translationId: "syn_ao" },
  thisChapterReference: { translationId: "syn_ao", book: "JHN", chapter: 3 },
  chapter: {
    number: 3,
    content: [
      { type: "heading", content: ["Synthetic heading"] },
      { type: "verse", number: 16, content: ["Synthetic café 🕊 sixteen.", { noteId: 1 }, " Continued."] },
      { type: "verse", number: 17, content: ["Synthetic verse seventeen."] },
    ],
    footnotes: [{ noteId: 1, text: "Synthetic footnote." }],
  },
  numberOfVerses: 2,
};

const youVersionPassagePath = "/v1/bibles/9001/passages/JHN.3.16-17";
const youVersionTextTarget = `${youVersionPassagePath}?format=text&include_headings=false&include_notes=false`;
const youVersionHtmlTarget = `${youVersionPassagePath}?format=html&include_headings=false&include_notes=true`;
const youVersionIntroPath = "/v1/bibles/9001/passages/JHN.INTRO";
const youVersionIntroTextTarget = `${youVersionIntroPath}?format=text&include_headings=false&include_notes=false`;
const youVersionIntroHtmlTarget = `${youVersionIntroPath}?format=html&include_headings=false&include_notes=true`;

const apiBiblePassagePath = "/v1/bibles/synapi/passages/JHN.3.16-JHN.3.17";
const apiBibleNoNotesTarget = `${apiBiblePassagePath}?content-type=json&include-notes=false&include-titles=true&include-chapter-numbers=false&include-verse-numbers=true`;
const apiBibleNotesTarget = `${apiBiblePassagePath}?content-type=json&include-notes=true&include-titles=true&include-chapter-numbers=false&include-verse-numbers=true`;
const apiBibleChapterTarget = "/v1/bibles/synapi/chapters/JHN.3?content-type=json&include-notes=false&include-titles=true&include-chapter-numbers=false&include-verse-numbers=true";
const apiBibleIntroPath = "/v1/bibles/synapi/chapters/JHN.intro";
const apiBibleIntroNoNotesTarget = `${apiBibleIntroPath}?content-type=json&include-notes=false&include-titles=true&include-chapter-numbers=false&include-verse-numbers=true`;
const apiBibleIntroNotesTarget = `${apiBibleIntroPath}?content-type=json&include-notes=true&include-titles=true&include-chapter-numbers=false&include-verse-numbers=true`;

const apiBible = {
  id: "synapi",
  name: "Synthetic Bible",
  nameLocal: null,
  abbreviation: "SYN",
  abbreviationLocal: null,
  language: { id: "swh", name: "Swahili", scriptDirection: "ltr" },
  copyright: "Synthetic copyright notice.",
  info: '<p>Synthetic publisher <a href="https://example.test/api-bible-publisher">information</a></p>',
};

const apiBibleIntroContent = () => ({
  data: {
    id: "JHN.intro",
    bibleId: "synapi",
    reference: "Introduction to Synthetic John",
    copyright: "Synthetic passage copyright.",
    content: [
      {
        type: "tag",
        name: "para",
        attrs: { style: "ip" },
        items: [{ type: "text", text: "Synthetic introduction 文 🕊.", attrs: {} }],
      },
      {
        type: "tag",
        name: "para",
        attrs: { style: "p" },
        items: [
          { type: "text", text: "Synthetic introduction note anchor.", attrs: {} },
          {
            type: "tag",
            name: "note",
            attrs: { style: "f" },
            items: [{ type: "text", text: "Synthetic introduction note.", attrs: {} }],
          },
        ],
      },
    ],
  },
  meta: { fumsToken: "synthetic-intro-fums-token" },
});

const apiBibleContent = (includeNotes, chapter = false) => {
  const items = [
    { type: "text", text: "Synthetic café 🕊 sixteen. ", attrs: { verseId: "JHN.3.16" } },
  ];
  if (includeNotes) {
    items.push({
      type: "tag",
      name: "note",
      attrs: { style: "f", verseId: "JHN.3.16" },
      items: [{ type: "text", text: "Synthetic footnote." }],
    });
  }
  items.push({ type: "text", text: "Synthetic verse seventeen.", attrs: { verseId: "JHN.3.17" } });
  return {
    data: {
      id: chapter ? "JHN.3" : "JHN.3.16-JHN.3.17",
      bibleId: "synapi",
      reference: chapter ? "Synthetic John 3" : "Synthetic John 3:16-17",
      copyright: "Synthetic passage copyright.",
      content: [{ type: "tag", name: "para", attrs: { style: "p" }, items }],
      verseCount: 2,
    },
    meta: { fumsToken: "synthetic-fums-token" },
  };
};

const fetchRestrictions = {
  forbid_limitless: false,
  forbid_commercial: false,
  forbid_derivatives: false,
  forbid_attributionless: false,
  forbid_other: false,
};

const fetchManifest = {
  licenses: { public: { name: "Public domain", restrictions: fetchRestrictions } },
  languages: { tgl: { local: "Filipino", english: "Filipino" } },
  book_names_english: { jhn: "John" },
  bibles: {
    tgl_syn: {
      name: { local: "Synthetic Bible", local_abbrev: "SYN", english: "Synthetic Bible", english_abbrev: "SYN" },
      year: 2026,
      books_ot: [],
      books_nt: ["jhn"],
      partial: [],
      direction: "ltr",
      copyright: {
        attribution: "Synthetic Owner",
        attribution_url: "https://example.test/fb-owner",
        licenses: [{ license: "public", url: "https://example.test/fb-license" }],
      },
    },
  },
};

const fetchChapter3 = Array.from({ length: 18 }, () => []);
fetchChapter3[16] = ["Synthetic café 🕊 sixteen. "];
fetchChapter3[17] = ["Synthetic verse ", { type: "note", contents: "Synthetic footnote." }, "seventeen."];
const fetchTxt = { book: "jhn", name: { normal: "Synthetic John" }, contents: [[], [], [], fetchChapter3] };

const bibleApiTranslation = {
  identifier: "syn",
  name: "Synthetic Bible",
  language: "English",
  language_code: "eng",
  license: "Public Domain",
};

const providers = [
  {
    key: "ao-lab",
    bloodName: "ao-lab",
    version: "syn_ao",
    notes: true,
    daily: true,
    spec: "openapi/ao-lab/openapi.json",
    createClient: () => createScriptureClient({ provider: createAOLabProvider() }),
    routes: [
      route("/api/available_translations.json", { translations: [aoTranslation] }),
      route("/api/syn_ao/books.json", {
        translation: { id: "syn_ao" },
        books: [{ id: "JHN", name: "Synthetic John", firstChapterNumber: 1, lastChapterNumber: 3 }],
      }),
      route("/api/syn_ao/JHN/3.json", aoChapter),
      route("/api/d/verse-of-the-day/verses.json", { verses: [{ book: "JHN", chapter: 3, verse: 16 }], holidays: [] }),
    ],
  },
  {
    key: "youversion",
    bloodName: "youversion",
    version: "9001",
    notes: true,
    daily: true,
    spec: "openapi/youversion/openapi.json",
    createClient: () => createScriptureClient({
      provider: createYouVersionProvider({ yvpPublicAppKey: "synthetic-public-key" }),
    }),
    routes: [
      route("/v1/bibles", {
        data: [{ id: 9001, localized_title: "Synthetic Bible", localized_abbreviation: "SYN", language_tag: "fil" }],
        next_page_token: null,
      }),
      route("/v1/bibles/9001", {
        id: 9001,
        localized_title: "Synthetic Bible",
        localized_abbreviation: "SYN",
        language_tag: "fil",
        copyright: "Synthetic copyright notice.",
        publisher_url: "https://example.test/youversion-publisher",
        promotional_content: null,
      }),
      route("/v1/bibles/9001/books", { data: [{ id: "JHN", title: "Synthetic John" }], next_page_token: null }),
      route("/v1/bibles/9001/books/JHN", {
        id: "JHN",
        intro: { id: "INTRO", passage_id: "JHN.INTRO", title: "Introduction" },
      }),
      route("/v1/bibles/9001/books/JHN/chapters", { data: [{ id: "3", passage_id: "JHN.3" }], next_page_token: null }),
      route("/v1/bibles/9001/books/JHN/chapters/3/verses", {
        data: [{ id: "16" }, { id: "17" }],
        next_page_token: null,
      }),
      route(youVersionTextTarget, {
        id: "JHN.3.16-17",
        reference: "Synthetic John 3:16-17",
        content: "Synthetic café 🕊 sixteen. Synthetic verse seventeen.",
      }, { target: true }),
      route(youVersionHtmlTarget, {
        id: "JHN.3.16-17",
        reference: "Synthetic John 3:16-17",
        content:
          '<span class="yv-v" v="16"></span>Synthetic café 🕊 sixteen.<span class="yv-n f">Synthetic footnote.</span> Synthetic verse seventeen.',
      }, { target: true }),
      route(youVersionIntroTextTarget, {
        id: "JHN.INTRO1",
        reference: "Introduction to Synthetic John",
        content: "Synthetic introduction 文 🕊.",
      }, { target: true }),
      route(youVersionIntroHtmlTarget, {
        id: "JHN.INTRO1",
        reference: "Introduction to Synthetic John",
        content:
          '<p>Synthetic introduction 文 🕊.<span class="yv-n fe"><span class="fr">1 </span><span class="ft">Synthetic introduction endnote.</span></span></p>',
      }, { target: true }),
      route("/v1/bibles/9001/passages/JHN.3.16?format=text&include_headings=false&include_notes=false", {
        id: "JHN.3.16",
        reference: "Synthetic John 3:16",
        content: "Synthetic café 🕊 sixteen.",
      }, { target: true }),
      route(`/v1/verse-of-the-days/${calendarDay}`, { day: calendarDay, passage_id: "JHN.3.16" }),
    ],
    extraOperations: [
      {
        name: "passage-intro",
        blood: ["passage", "JHN.INTRO", "9001"],
        ts: (client) => client.getPassage({ versionId: "9001", passageId: "JHN.INTRO" }),
      },
      {
        name: "passage-intro-notes",
        blood: ["passage", "JHN.INTRO", "9001", "--notes"],
        ts: (client) => client.getPassage({ versionId: "9001", passageId: "JHN.INTRO", includeNotes: true }),
      },
    ],
  },
  {
    key: "api-bible",
    bloodName: "api-bible",
    version: "synapi",
    notes: true,
    daily: false,
    spec: "openapi/api-bible/openapi.json",
    createClient: () => createScriptureClient({
      provider: createApiBibleProvider({ apiKey: "synthetic-private-key", defaultVersionId: "synapi" }),
    }),
    routes: [
      route("/v1/bibles", { data: [apiBible] }),
      route("/v1/bibles/synapi", { data: apiBible }),
      route("/v1/bibles/synapi/books", { data: [{ id: "JHN", name: "Synthetic John" }] }),
      route("/v1/bibles/synapi/books/JHN/chapters", {
        data: [{ id: "JHN.intro", number: "intro" }, { id: "JHN.3", number: "3" }],
      }),
      route(apiBibleNoNotesTarget, apiBibleContent(false), { target: true }),
      route(apiBibleNotesTarget, apiBibleContent(true), { target: true }),
      route(apiBibleChapterTarget, apiBibleContent(false, true), { target: true }),
      route(apiBibleIntroNoNotesTarget, apiBibleIntroContent(), { target: true }),
      route(apiBibleIntroNotesTarget, apiBibleIntroContent(), { target: true }),
    ],
    extraOperations: [
      {
        name: "passage-chapter",
        blood: ["passage", "JHN.3", "synapi"],
        ts: (client) => client.getPassage({ versionId: "synapi", passageId: "JHN.3" }),
      },
      {
        name: "passage-intro",
        blood: ["passage", "JHN.INTRO", "synapi"],
        ts: (client) => client.getPassage({ versionId: "synapi", passageId: "JHN.INTRO" }),
      },
      {
        name: "passage-intro-notes",
        blood: ["passage", "JHN.INTRO", "synapi", "--notes"],
        ts: (client) => client.getPassage({ versionId: "synapi", passageId: "JHN.INTRO", includeNotes: true }),
      },
    ],
  },
  {
    key: "fetch-bible",
    bloodName: "fetch-bible",
    version: "tgl_syn",
    notes: true,
    daily: false,
    spec: "openapi/fetch-bible/openapi.json",
    createClient: () => createScriptureClient({
      provider: createFetchBibleProvider({
        usage: { commercial: false, attributionless: false, derivatives: false, limitless: true },
      }),
    }),
    routes: [
      route("/manifest.json", fetchManifest),
      route("/bibles/tgl_syn/extra.json", { book_names: { jhn: { normal: "Synthetic John" } } }),
      route("/bibles/tgl_syn/txt/jhn.json", fetchTxt),
    ],
  },
  {
    key: "bible-api",
    bloodName: "bible-api",
    version: "syn",
    notes: false,
    daily: false,
    spec: "openapi/bible-api/openapi.json",
    createClient: () => createScriptureClient({ provider: createBibleApiProvider() }),
    routes: [
      route("/data", { translations: [bibleApiTranslation] }),
      route("/data/syn", { translation: bibleApiTranslation, books: [{ id: "JHN", name: "Synthetic John" }] }),
      route("/data/syn/JHN", { translation: bibleApiTranslation, chapters: [{ book_id: "JHN", chapter: 3 }] }),
      route("/data/syn/JHN/3", {
        translation: bibleApiTranslation,
        verses: [
          { book_id: "JHN", book: "Synthetic John", chapter: 3, verse: 16, text: "Synthetic café 🕊 sixteen." },
          { book_id: "JHN", book: "Synthetic John", chapter: 3, verse: 17, text: "Synthetic verse seventeen." },
        ],
      }),
    ],
  },
];

function findRoute(routes, url) {
  const exactTarget = routes.find((item) => item.target === url.pathname + url.search);
  if (exactTarget) return exactTarget;
  return routes.find((item) => item.path === url.pathname);
}

function installFetch(routes) {
  const requests = [];
  globalThis.fetch = async (input, init = {}) => {
    const requestUrl = new URL(input instanceof Request ? input.url : String(input));
    const headers = new Headers(init.headers ?? (input instanceof Request ? input.headers : undefined));
    const method = (init.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    requests.push({ method, url: requestUrl.href, headers: [...headers].map(([name, value]) => ({ name, value })) });
    const found = findRoute(routes, requestUrl);
    if (!found) {
      if (process.env.DEBUG_COMPARE) console.error(`No synthetic route for ${requestUrl.pathname}${requestUrl.search}`);
      throw new Error(`No synthetic route for ${requestUrl.pathname}${requestUrl.search}`);
    }
    return new Response(found.body, {
      status: found.status,
      headers: { "content-type": found.contentType },
    });
  };
  return requests;
}

function normalizeTimestamps(value) {
  if (Array.isArray(value)) return value.map(normalizeTimestamps);
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = key === "expiresAt" && typeof item === "number" ? "<epoch-ms>" : normalizeTimestamps(item);
    }
    return out;
  }
  return value;
}

function normalizeRequests(requests) {
  return requests
    .map((request) => {
      const url = new URL(request.url);
      const search = [...url.searchParams.entries()]
        .map(([key, value]) => `${key}=${value}`)
        .sort();
      const headers = request.headers
        .map(({ name, value }) => ({
          name: name.toLowerCase(),
          value: /^(api-key|x-yvp-app-key|authorization)$/i.test(name)
            ? "<redacted>"
            : /^x-yvp-sdk$/i.test(name) && /^BibleSDK=/.test(value)
              ? "BibleSDK=<sdk-version>"
              : value,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
      return {
        method: request.method,
        path: url.pathname,
        query: search,
        headers,
      };
    })
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
}

function operations(provider) {
  const list = [
    { name: "versions", blood: ["versions"], ts: (client) => client.listVersions() },
    {
      name: "books",
      blood: ["books", provider.version],
      ts: (client) => client.listBooks({ versionId: provider.version }),
    },
    {
      name: "chapters",
      blood: ["chapters", "JHN", provider.version],
      ts: (client) => client.listChapters({ versionId: provider.version, bookId: "JHN" }),
    },
    {
      name: "passage",
      blood: ["passage", "JHN.3.16-17", provider.version],
      ts: (client) => client.getPassage({ versionId: provider.version, passageId: "JHN.3.16-17" }),
    },
  ];
  if (provider.notes) {
    list.push({
      name: "passage-notes",
      blood: ["passage", "JHN.3.16-17", provider.version, "--notes"],
      ts: (client) => client.getPassage({ versionId: provider.version, passageId: "JHN.3.16-17", includeNotes: true }),
    });
  }
  list.push({
    name: "usage",
    blood: ["usage", provider.version],
    ts: (client) => client.getUsage({ versionId: provider.version }),
  });
  if (provider.daily) {
    list.push({
      name: "verse-of-day",
      blood: ["verse-of-day", calendarDate, provider.version],
      ts: (client) => client.getVerseOfTheDay({ versionId: provider.version, date: calendarDate, calendarSource: "provider" }),
    });
  }
  // The Blood CLI checks usage guidance before fetching Scripture, so the
  // TypeScript side calls getUsage on the same client to compare like requests.
  return [...list, ...(provider.extraOperations ?? [])].map((operation) => {
    if (operation.blood[0] !== "passage" && operation.blood[0] !== "verse-of-day") return operation;
    const invoke = operation.ts;
    return {
      ...operation,
      ts: async (client) => {
        await client.getUsage({ versionId: provider.version });
        return invoke(client);
      },
    };
  });
}

function openApiPatterns(specPath) {
  const spec = JSON.parse(readFileSync(join(root, specPath), "utf8"));
  const base = (spec.servers?.[0]?.url ?? "/").replace(/^https?:\/\/[^/]+/, "").replace(/\/$/, "");
  return Object.keys(spec.paths).map((path) => new RegExp(`^${base}${path.replace(/\{[^}]+\}/g, "[^/]+")}$`));
}

if (!tsOnly) {
  const tempDir = mkdtempSync(join(tmpdir(), "blood-sdk-permission-"));
  const path = join(tempDir, "fixture.json");
  const run = (status, ...args) => {
    const result = spawnSync(bloodBin, ["--fixture", path, "ao-lab", ...args], { encoding: "utf8" });
    assert.equal(result.status, status, result.stderr || result.stdout);
    return JSON.parse(result.stdout);
  };
  try {
    const fixture = JSON.parse(readFileSync(join(here, "example.json"), "utf8"));
    writeFileSync(path, JSON.stringify(fixture));
    const read = ["passage", "JHN.3.16", "syn", "--verify", "--require", "offline"];
    const allowed = run(0, ...read);
    assert.equal(allowed.value.text, "Synthetic example.");
    assert(allowed.value.attribution.urls.includes("https://example.test/license"));
    assert.equal(allowed.requests.length, 2);
    for (const args of [["passage", "JHN.INTRO"], ["passage", "bad"], ["verse-of-day", "2026-02-29"], ["passage", "JHN.3", "--require", "typo"]]) {
      assert.deepEqual(run(1, ...args).requests, []);
    }
    // Leave the chapter accessible, but remove the catalog's grant.
    const catalog = JSON.parse(fixture.routes[0].body);
    delete catalog.translations[0].license;
    fixture.routes[0].body = JSON.stringify(catalog);
    writeFileSync(path, JSON.stringify(fixture));
    const guidance = run(3, "usage", "syn", "--use", "offline");
    assert.equal(guidance.value.status, "unknown");
    assert(guidance.value.sources.length && guidance.value.cache.reason);
    for (const args of [read, ["verse-of-day", calendarDate, "syn", "--require", "offline"]]) {
      const blocked = run(1, ...args);
      assert.equal(blocked.value, undefined);
      assert.deepEqual(blocked.requests.map(({ url }) => new URL(url).pathname), [fixture.routes[0].path]);
    }
    console.log("Offline example, invalid inputs and withdrawn grant: passed");
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

let failures = 0;
for (const provider of providers) {
  const patterns = openApiPatterns(provider.spec);
  console.log(`\n${provider.key}`);
  for (const op of operations(provider)) {
    try {
      const tsRequests = installFetch(provider.routes);
      const client = provider.createClient();
      const tsValue = normalizeTimestamps(await op.ts(client));
      const tsRecorded = normalizeRequests(tsRequests);

      for (const request of tsRequests) {
        const path = new URL(request.url).pathname;
        assert(patterns.some((pattern) => pattern.test(path)), `TypeScript request outside ${provider.spec}: ${path}`);
      }

      if (tsOnly) {
        console.log(`  ${op.name}: ts ok (${tsRecorded.length} requests)`);
        continue;
      }

      const fixture = JSON.stringify({
        routes: provider.routes.map((item) => ({
          ...(item.target ? { target: item.target } : { path: item.path }),
          status: item.status,
          body: item.body,
        })),
      });
      const tempDir = mkdtempSync(join(tmpdir(), "blood-sdk-compare-"));
      const fixturePath = join(tempDir, "fixture.json");
      writeFileSync(fixturePath, fixture);
      let raw;
      try {
        raw = execFileSync(bloodBin, ["--fixture", fixturePath, provider.bloodName, ...op.blood], {
          cwd: here,
          encoding: "utf8",
          maxBuffer: 4 * 1024 * 1024,
        });
      } finally {
        rmSync(tempDir, { recursive: true, force: true });
      }
      const envelope = JSON.parse(raw);
      assert.equal(envelope.ok, true, `Blood error: ${JSON.stringify(envelope.error)}`);
      const bloodValue = normalizeTimestamps(envelope.value);
      const bloodRecorded = normalizeRequests(envelope.requests ?? []);

      for (const request of envelope.requests ?? []) {
        const path = new URL(request.url).pathname;
        assert(patterns.some((pattern) => pattern.test(path)), `Blood request outside ${provider.spec}: ${path}`);
      }

      assert.deepEqual(bloodValue, tsValue, `${provider.key} ${op.name}: response mismatch`);
      assert.deepEqual(bloodRecorded, tsRecorded, `${provider.key} ${op.name}: request mismatch`);
      console.log(`  ${op.name}: matches (${tsRecorded.length} requests)`);
    } catch (error) {
      failures += 1;
      console.log(`  ${op.name}: MISMATCH`);
      console.log(String(error?.stack ?? error).split("\n").slice(0, 12).map((line) => `    ${line}`).join("\n"));
    }
  }
}

if (failures) {
  console.error(`\n${failures} provider-operation comparisons failed.`);
  process.exitCode = 1;
} else if (tsOnly) {
  console.log("\nTypeScript-only fixture pass complete.");
} else {
  console.log("\nAll provider operations match the TypeScript adapters and their OpenAPI paths.");
}
