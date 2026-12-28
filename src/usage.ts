import { Option, Schema } from "effect";
import type { BibleVersion, VersionUsage, usageKeys } from "./data-types.js";

const reviewedAt = {
  helloao: "2026-12-28",
  "fetch-bible": "2026-12-22",
  "bible-api": "2026-12-21",
  youversion: "2026-12-28",
  "api-bible": "2026-12-28",
};
export const apiBibleCommercialGuide = "https://care.api.bible/article/384-understanding-commercial-use";
export const apiBibleCacheGuide = "https://github.com/americanbible/api-bible-sdks/blob/ts-v2.0.2/skills/api-bible/references/errors-and-quotas.md#caching";
const decision = (status: VersionUsage["commercial"]["status"], reason: string) => ({ status, reason });
const noReports = () => ({ kind: "none" as const, text: "No view reports required." });
type Use = typeof usageKeys[number];
const source = (label: string, url: string, uses?: Use[]) => ({ label, url, ...(uses && { uses }) });
export const usageLabels = {
  allowed: "Allowed", conditional: "Limited", required: "Permission required",
  prohibited: "Prohibited", unknown: "Unknown", conflicting: "Unknown · conflicting terms",
};

// Keep the public status conditional. Name its specific prerequisite in human guidance.
export function usageVerdict(provider: string, use: string, status: VersionUsage["commercial"]["status"]): keyof typeof usageLabels {
  return provider === "api-bible" && use === "redistribution" && status === "conditional" ? "required" : status;
}

const missingRights = decision("unknown", "Sharing unchanged text has not been confirmed.");
const unavailable = decision("unknown", "Check the provider’s terms before use.");
/** Normalize optional rights without inferring a grant. Keep cache limits separate from offline rights. */
export function usageDecisions(report: Omit<VersionUsage, "version">) {
  const sources = report.sources.filter(s => usableSource(s.url));
  const cite = <T extends VersionUsage["commercial"]>(use: Use, answer: T) => ({
    ...answer, sources: sources.filter(s => !s.uses || s.uses.includes(use)),
  });
  return {
    commercial: cite("commercial", report.commercial), offline: cite("offline", report.offline),
    cache: cite("cache", report.cache), "ai.prompt": cite("ai.prompt", report.ai.prompt),
    "ai.training": cite("ai.training", report.ai.training),
    redistribution: cite("redistribution", report.redistribution ?? missingRights),
  };
}

const columns = [
  ["commercial", "Commercial use", "Paid"], ["ai.prompt", "AI prompts", "Prompts"],
  ["ai.training", "AI training", "Training"], ["offline", "Offline storage", "Offline"],
  ["redistribution", "Redistribution", "Bundle"],
] as const;
export function usageRows(usage?: Omit<VersionUsage, "version">, uses?: string[]) {
  const decisions = usage && usageDecisions(usage);
  return columns.filter(([key]) => !uses || uses.includes(key))
    .map(([key, label, short]) => [key, label, decisions?.[key] ?? unavailable, short] as const);
}

export function allowsUses(usage: VersionUsage, uses: string[]) {
  const selected = usageRows(usage, uses);
  return selected.length === uses.length && selected.every(([, , result]) => result.status === "allowed");
}

export function usableSource(value: string) {
  if (!/^https?:\/\//i.test(value) || !URL.canParse(value)) return false;
  const url = new URL(value);
  return !url.username && !url.password;
}
const refreshCatalog = "Catalog and license data can persist until eviction. Run client.clearCache() before rechecking usage and on catalog or license changes. Schedule routine refreshes on servers or between reading sessions in browsers. Clearing removes passages sharing that provider, not those owned by a separate script. Confirm access before showing text again.";
const checkReporting = { kind: "unknown" as const, text: "Check the edition’s reporting requirements with the publisher." };

/** A mirror can serve different editions under the same identifiers. */
export function localUsage(provider: keyof typeof reviewedAt, version: BibleVersion, attribution: string, sources: VersionUsage["sources"], assets = "", restriction?: VersionUsage["commercial"]): VersionUsage {
  const review = decision("unknown", "Check the configured host and original edition license.");
  return {
    provider, version, reviewedAt: reviewedAt[provider], attribution, commercial: restriction ?? review, offline: review,
    cache: provider === "helloao" || provider === "fetch-bible" ? decision("unknown", `${review.reason} ${refreshCatalog}`) : review,
    ai: { prompt: review, training: review }, sources,
    reporting: { kind: "unknown", text: "Review the host and publisher’s reporting policies." },
    privacy: `The configured host receives the requester’s IP and requested path. Check its logs and retention.${assets}`,
  };
}

type EditionEvidence = {
  shortName?: string; englishName?: string;
  languageName?: string; languageEnglishName?: string;
  license?: Readonly<Record<string, string | boolean>> | null;
};

const aoLicense = Schema.Struct({
  publicDomain: Schema.Boolean, copyleft: Schema.Boolean,
  commercialUse: Schema.Literals(["allowed", "not-allowed"]),
  derivatives: Schema.Literals(["allowed", "not-allowed"]),
  attribution: Schema.Literals(["required", "not-required"]),
});
const decodeLicense = Schema.decodeUnknownOption(aoLicense, { onExcessProperty: "error" });

export function disputedBSB(item: EditionEvidence) {
  return (item.shortName !== undefined && item.shortName !== "BSB")
    || (item.englishName !== undefined && item.englishName !== "Berean Standard Bible")
    || [item.languageName, item.languageEnglishName].some(name => name && name !== "English")
    || Object.keys(item.license ?? {}).some(key => !Object.hasOwn(aoLicense.fields, key));
}

type AOLabRights = EditionEvidence & {
  licenseUrl?: string | null; licenseNotice?: string | null; licenseNotes?: string | null; website?: string | null;
};

// Remove each exception when AO Lab supplies the qualification (upstream #194).
export const cambridgePermissions = "https://www.cambridge.org/gb/universitypress/bibles/about/rights-and-permissions";
const uk = {
  reason: "In the United Kingdom, check Cambridge’s conditions for reproduction by any means. Obtain written permission outside those terms.",
  link: source("KJV permissions", cambridgePermissions),
};
const wordproject = source("AO Lab territorial guidance", "https://github.com/HelloAOLab/bible-api/blob/be9350aa1dbc6d8295dcf89a3d610e57d15f1177/packages/helloao-cli/wordproject-licenses.md#L35-L40");
const us = { reason: "Check copyright in the United States before using this edition there.", link: wordproject };
const territories = new Map([
  ["eng_kjv", uk], ["eng_kja", uk], ["eng_cpb", uk], ["fin_wp", us], ["sin_wp", us],
  ["ron_wp", { reason: "Check copyright in countries where the term runs from the translator’s death.", link: wordproject }],
]);

// Evidence and removal criteria: openapi/ao-lab/README.md. Never use IDs to grant rights.
const unresolved = new Map([
  ["car_wbt", decision("conflicting", "The linked publisher rights disagree with the catalog license.")],
  ["ron_bayash", decision("unknown", "The linked edition terms are unavailable.")],
  ["ARBNAV", decision("unknown", "Verify the required trademark and copyright statements.")],
  ["amh_amh", decision("unknown", "Obtain the full required copyright statement.")],
  ["eng_leb", decision("unknown", "Confirm the edition’s attribution and reporting requirements.")],
]);

export function aoTerms(version: BibleVersion, item: AOLabRights, hosted: boolean): {
  usage: VersionUsage;
  licenseLabel?: string;
  readingConditions?: string;
  /** A bounded explanation for the verified reader, never raw publisher input. */
  passageIssue: string | null;
} {
  const { licenseUrl, licenseNotice, licenseNotes } = item;
  const links = [...(licenseUrl ? [source("Edition license", licenseUrl)] : []),
    ...(item.website && item.website !== licenseUrl ? [source("Publisher", item.website)] : [])];
  // Even an incomplete record can establish an explicit prohibition.
  const lexham = hosted && version.id === "eng_leb";
  if (lexham) links.push(source("Lexham license", "https://biblia.com/books/leb/article/TITLE"));
  const restriction = item.license?.commercialUse === "not-allowed" ? decision("prohibited", lexham
    ? "AO Lab excludes commercial use. The Lexham license allows some sales, but confirm the exact edition, attribution and reporting rules before relying on it."
    : "The edition excludes commercial use.") : undefined;
  const noDerivatives = item.license?.derivatives === "not-allowed";
  // A standard identifier can supply a label or contradict the catalog. It isn't the grant.
  const url = licenseUrl && usableSource(licenseUrl) ? new URL(licenseUrl) : undefined;
  const ccPath = url && /^(www\.)?creativecommons\.org\.?$/.test(url.hostname) ? url.pathname : "";
  const cc = /^\/licenses\/(by(?:-nc)?(?:-nd|-sa)?)(?:\/|$)/i.exec(ccPath)?.[1].toLowerCase();
  const details = cc && /^\/licenses\/[^/]+\/(\d+\.\d+)(?:\/([a-z]{2,3}(?:-[a-z]+)?))?\/?$/i.exec(ccPath);
  const licenseLabel = details ? `CC ${cc?.toUpperCase()} ${details[1]}${details[2] ? ` ${details[2].toUpperCase()}` : ""}` : undefined;
  const obligations = [
    restriction && "Noncommercial only.",
    item.license?.attribution === "required" && "Give attribution.",
    item.license?.copyleft === true && (licenseLabel === "CC BY-SA 4.0"
      ? "Share adaptations under the same license, a later CC BY-SA version or a compatible license."
      : "Share adaptations under the same license."),
    noDerivatives && "Use unchanged copies. Check the edition license before creating or distributing adaptations.",
  ].filter(Boolean).join(" ");
  const attribution = [`Credit ${version.title.trim() || version.id} and ${hosted ? "the Free Use Bible API" : "the configured host"}.`,
    "Keep the edition notice and license links below the text.", obligations,
    hosted && !noDerivatives && "Rename any altered translation.", licenseNotice, licenseNotes].filter(Boolean).join(" ");
  if (!hosted) return { usage: localUsage("helloao", version, attribution, links, "", restriction), passageIssue: "Check the configured host’s terms." };
  const qualification = territories.get(version.id);
  if (qualification) links.push(qualification.link);

  const license = Option.getOrUndefined(decodeLicense(item.license));
  const hold = unresolved.get(version.id);
  const documented = version.title.trim() && url && !hold;
  const passageIssue = item.website && !usableSource(item.website) ? "Verify the publisher link before requesting this passage." : null;
  const incompleteCC = cc && !details;
  const conflict = license && (license.publicDomain
    ? cc || restriction || license.attribution === "required" || noDerivatives || license.copyleft
    : cc && (license.attribution !== "required" || cc.includes("-nc") !== !!restriction
      || cc.includes("-nd") !== (license.derivatives === "not-allowed") || cc.includes("-sa") !== license.copyleft));
  const shared = {
    provider: "helloao", version, reviewedAt: reviewedAt.helloao,
    reporting: { kind: "none" as const, text: "AO Lab requires no view reports. Follow any separate edition requirements." },
    privacy: "Direct requests reveal IP, edition and chapter to the host infrastructure. AO Lab receives aggregate statistics.",
    sources: [source("Provider terms", "https://bible.helloao.org/docs/terms.html"), source("Privacy", "https://bible.helloao.org/docs/privacy.html", []), ...links],
  };
  const conditions = [qualification?.reason, licenseNotes && `License notes: ${licenseNotes}`].filter(Boolean).join(" ");
  const reviewAI = (terms: string) => {
    const review = decision("conditional", `Review the edition’s terms before AI use. Check both inputs and outputs. ${terms}`);
    return { prompt: review, training: review };
  };
  if (documented && license?.publicDomain && !conflict) {
    const grant = (reason: string) => conditions ? decision("conditional", `${reason} ${conditions}`) : decision("allowed", reason);
    const usage: VersionUsage = {
      ...shared,
      attribution: licenseNotice || licenseNotes ? attribution : `Publisher credit is optional. Bible SDK shows ${version.title} and the Free Use Bible API source. Rename any altered translation.`,
      commercial: grant("AO Lab identifies this edition as public domain."),
      offline: grant("Download or self-host the translation."),
      redistribution: grant("Share unchanged text with its credit and source links."),
      cache: grant(`No provider expiry. ${refreshCatalog}`),
      ai: conditions ? reviewAI(conditions) : {
        prompt: decision("allowed", "Use the text in model context. Rename any altered translation."),
        training: decision("allowed", "Free Use Bible API permits model development with this public-domain text."),
      },
    };
    return { usage, readingConditions: qualification?.reason, passageIssue };
  }

  if (documented && license && !conflict && !incompleteCC) {
    const terms = [licenseLabel, obligations, "Keep notices, source and license links with unchanged excerpts. Indicate changes and do not restrict recipients’ rights.", conditions].filter(Boolean).join(" ");
    const credited = decision("conditional", terms);
    return { passageIssue, licenseLabel, readingConditions: [obligations, qualification?.reason].filter(Boolean).join(" "), usage: {
      ...shared, attribution, commercial: restriction ?? credited, offline: credited, redistribution: credited,
      cache: decision("conditional", `${credited.reason} ${refreshCatalog}`), ai: reviewAI(terms),
    } };
  }

  let review = decision("unknown", "Check the edition’s identity and full license. The available metadata does not establish this use.");
  if (conflict) {
    review = decision("conflicting", "The catalog and edition terms disagree. Resolve the discrepancy before use.");
  } else if (hold) {
    review = hold;
  } else if (incompleteCC) {
    review = decision("unknown", "Verify the edition’s Creative Commons license link before use.");
  } else if (licenseNotice || licenseNotes) {
    review = decision("unknown", "Review the supplied notice, notes and edition license for additional conditions before use.");
  }
  if (qualification) review = decision(review.status, `${review.reason} ${qualification.reason}`);
  return { passageIssue: review.reason, usage: {
    ...shared, attribution, commercial: restriction ?? review, offline: review,
    cache: decision(review.status, `${review.reason} ${refreshCatalog}`),
    ai: { prompt: review, training: review },
  } };
}

export function fetchUsage(version: BibleVersion, licenses: readonly {
  name: string; url: string; restrictions: { forbid_commercial: boolean; forbid_other: boolean };
}[], attribution: string, publisher: string, assets: string, hosted: boolean): VersionUsage {
  const links = [...(publisher ? [source("Publisher", publisher)] : []), ...licenses.map(l => source(l.name || "License", l.url))];
  const restriction = licenses.every(l => l.restrictions.forbid_commercial) ? decision("prohibited", "All matching licenses exclude commercial use.") : undefined;
  if (!hosted) return localUsage("fetch-bible", version, attribution || "Check the edition notice.", links, assets, restriction);
  const ai = decision("unknown", "Confirm model use with the rights holder. Catalog filters do not check AI rights.");
  return {
    provider: "fetch-bible", version, reviewedAt: reviewedAt["fetch-bible"],
    commercial: restriction ?? (licenses.some(l => usableSource(l.url) && !l.restrictions.forbid_commercial && !l.restrictions.forbid_other)
        ? decision("conditional", "Verify a matching license. The provider does not guarantee its filters.")
        : decision("unknown", "Check the full license and any additional restrictions.")),
    offline: decision("conditional", "Check edition storage and redistribution rights before bundling the collection and CSS."),
    cache: decision("unknown", `No published provider deadline. Check the license. ${refreshCatalog}`),
    ai: { prompt: ai, training: ai },
    attribution: `Keep credit and license links. Check change notices and share-alike conditions. ${attribution}`.trim(),
    reporting: checkReporting,
    privacy: `Gracious Tech may log IP, browser version and time. Paths identify the edition and whole book.${assets}`,
    sources: [source("Provider terms", "https://fetch.bible/legal/terms/"), source("Privacy", "https://fetch.bible/legal/privacy/", []),
      ...links],
  };
}

export function bibleApiUsage(version: BibleVersion, web: boolean, attribution: string, rightsUrl: string): VersionUsage {
  const ai = decision("unknown", "The service gives no AI guidance. Review the original edition and intended use.");
  return {
    provider: "bible-api", version, reviewedAt: reviewedAt["bible-api"],
    commercial: web ? decision("conditional", "WEB is public domain. Use its name only for faithful copies and respect hosted limits.")
      : decision("unknown", "Verify the original license. The catalog may omit conditions."),
    offline: decision("conditional", "Never download a whole Bible from this API. Get licensed source files from open-bibles instead."),
    cache: decision("unknown", "No published retention limit. The SDK’s 24-hour refresh is technical only."),
    ai: { prompt: ai, training: ai }, attribution, reporting: web ? noReports() : checkReporting,
    privacy: "bible-api.com logs IP, requested URL (including chapter), time, client, referrer, status and errors for 30 days.",
    sources: [source("Terms and privacy", "https://bible-api.com/"), source("Edition notices", rightsUrl),
      ...(web ? [source("WEB publisher", "https://worldenglish.bible/")] : [])],
  };
}

export const youVersionAssets = " HTML requests CSS from cdn.youversion.com and sends the public app key in the font stylesheet URL to the API host. Confirm credential confidentiality and reader consent requirements.";
export function youVersionUsage(notice = "", publisher?: string | null): Omit<VersionUsage, "version"> {
  return {
    provider: "youversion", reviewedAt: reviewedAt.youversion,
    commercial: decision("conflicting", "YouVersion Platform is free to use. Its public FAQ prohibits commercial use, including subscriptions, purchases, ads, sponsorships and indirect revenue. It lists no tip exception. Confirm your app’s eligibility and translation license with YouVersion. If YouVersion authorizes a paid app, you must clearly tell users that the YouVersion Bible App is free. That disclosure alone doesn’t grant permission."),
    offline: decision("unknown", "You can temporarily cache responses only as their Cache-Control headers allow. Don’t download Bibles in bulk or store Bible text permanently. Check your license before offering offline reading."),
    redistribution: decision("prohibited", "Ordinary Platform access forbids bulk downloads and permanent copies. Don’t package a Bible from this API."),
    cache: { status: "conditional", followResponseHeaders: true, reason: "Never reuse no-store or no-cache responses, even with max-age. Never store 5xx responses. Otherwise respect private and Vary, subtract Age from max-age and skip reuse without max-age. SDK results omit headers. Only cache at an HTTP layer that enforces these rules." },
    ai: {
      prompt: decision("conditional", "Open-ended chat is prohibited except for exact, unaltered Scripture retrieval and display. Other unlisted uses need prior written approval."),
      training: decision("prohibited", "Do not train, develop, refine or improve models with the Tools."),
    },
    attribution: notice || "Check the publisher notice before display. Do not assume branding rights.",
    reporting: { kind: "youversion", text: "Maintain built-in reporting. Confirm requirements for your Tool and account." },
    privacy: `YouVersion receives the requester’s IP, public app key, SDK version, requested edition, passages or searches, and a persistent browser installation ID when local storage works. Publishers may receive developer details for licensing.${youVersionAssets}`,
    sources: [source("Platform terms", "https://platform.youversion.com/terms"), source("FAQ", "https://www.youversion.com/platform", ["commercial"]),
      source("Caching", "https://developers.youversion.com/guides/caching", ["offline", "cache", "redistribution"]), source("Privacy", "https://www.bible.com/privacy", []),
      ...(publisher ? [source("Publisher", publisher)] : [])],
  };
}

export const apiBibleTerms = "https://api.bible/terms-and-conditions";
export const apiBibleCache = "https://care.api.bible/article/401-caching-content";
export const apiBibleFums = "https://care.api.bible/article/417-understanding-fums";
export const apiBibleMetadataDays = 14;
const refreshWithinDays = 30;
export const apiBibleFAQ = "https://care.api.bible/article/405-express-licensing-faqs";
export const nivCommercialGuide = "https://care.api.bible/article/394-commercial-licensing-for-the-niv";
// Only pass an edition for a reviewed guide. A notice or abbreviation alone isn't license evidence.
export function apiBibleUsage(notice?: string, guide?: "niv" | "nlt" | "csb" | "nkjv"): Omit<VersionUsage, "version"> {
  const plan = "Starter is noncommercial even for public-domain editions. The exception for small, unobtrusive donation links can be withdrawn and does not cover in-app purchases or for-profit companies. With Pro Commercial, select and license eligible translations for commercial use. Noncommercial licenses don’t transfer automatically. Verify your app’s plan, territory and translation license.";
  return {
    provider: "api-bible", reviewedAt: reviewedAt["api-bible"],
    commercial: guide === "niv" ? decision("prohibited", "API.Bible’s commercial plan excludes the NIV. Apply directly to Biblica.")
      : notice === undefined ? decision("conditional", plan)
      : decision("unknown", `Review the publisher’s terms before commercial use. ${plan} Edition notice: ${notice || "No readable notice available."}`),
    offline: decision("conditional", `Confirm storage rights, DRM, territory and device limits. Refresh within ${refreshWithinDays} days. On termination stop use immediately and permanently delete all copies (§18.8). §§11 and 13 can require removal within 24 hours. The 72-hour provision in §10 never extends permission.`),
    redistribution: decision("conditional", "A temporary cache isn’t a distributable copy. Get API.Bible’s written approval under §4.2 and check the edition license."),
    cache: { status: "conditional", refreshWithinDays, reason: `The Terms require refreshing metadata and content within ${refreshWithinDays} days. API.Bible recommends 14 days or less. Bible SDK uses ${apiBibleMetadataDays} days for metadata. Refresh downstream copies by the original cache.expiresAt and honor earlier removal or revocation deadlines. API.Bible’s official SDK advises hosts to cache fewer than 500 consecutive verses per translation across responses. Each passage response is capped at 200 verses.` },
    ai: {
      prompt: guide ? decision("prohibited", "API.Bible’s FAQ bars sending copyrighted Scripture to an LLM. Keep this text out of prompts.")
        : decision("conditional", "The FAQ permits public-domain prompts and excludes copyrighted text, including Creative Commons. Verify the edition first."),
      training: decision("conflicting", "Section 9.2 permits public-domain, qualifying Creative Commons or expressly authorized training. The FAQ bans copyrighted training, including Creative Commons. Resolve with API.Bible first."),
    },
    attribution: `Identify the edition and link its full copyright on every quotation page. Keep the publisher notice. Bible SDK includes an API.Bible link. Check your plan’s branding rules. ${notice ?? ""}`.trim(),
    reporting: { kind: "api-bible-fums", text: "Your app must report every actual web or embedded web view to FUMS, including cache hits. Fetching is not a view. Fully native mobile apps without web views are exempt." },
    privacy: "Your server receives reader requests and sends edition, passage or query to API.Bible. FUMS receives a view token, anonymous device and session IDs, and optionally an anonymized user ID. Never send personal details. HTML may load CSS from jsDelivr.",
    sources: [source("Terms", apiBibleTerms), source("AI FAQ", apiBibleFAQ, ["ai.prompt", "ai.training"]),
      source("Commercial licensing", apiBibleCommercialGuide, ["commercial"]),
      ...(guide === "niv" ? [source("NIV commercial licensing", nivCommercialGuide, ["commercial"])] : []),
      source("Caching", apiBibleCache, ["cache"]), source("SDK cache guidance", apiBibleCacheGuide, ["cache"]),
      source("FUMS", apiBibleFums, [])],
  };
}
