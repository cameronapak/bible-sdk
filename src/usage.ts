import type { BibleVersion, VersionUsage } from "./data-types.js";

const reviewedAt = {
  helloao: "2026-12-22",
  "fetch-bible": "2026-12-22",
  "bible-api": "2026-12-21",
  youversion: "2026-12-21",
  "api-bible": "2026-12-22",
};
export const apiBibleCacheGuide = "https://github.com/americanbible/api-bible-sdks/blob/ts-v2.0.2/skills/api-bible/references/errors-and-quotas.md#caching";
const decision = (status: VersionUsage["commercial"]["status"], reason: string) => ({ status, reason });
const noReports = () => ({ kind: "none" as const, text: "No view reports required." });
const source = (label: string, url: string) => ({ label, url });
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

export function disputedBSB(item: EditionEvidence) {
  return (item.shortName !== undefined && item.shortName !== "BSB")
    || (item.englishName !== undefined && item.englishName !== "Berean Standard Bible")
    || [item.languageName, item.languageEnglishName].some(name => name && name !== "English")
    || Object.keys(item.license ?? {}).some(key => !["attribution", "commercialUse", "derivatives", "copyleft", "publicDomain"].includes(key));
}

export function aoUsage(version: BibleVersion, item: EditionEvidence & {
  licenseUrl?: string | null; licenseNotice?: string | null; licenseNotes?: string | null; website?: string | null;
}, hosted: boolean): VersionUsage {
  const { license, licenseUrl, licenseNotice, licenseNotes } = item;
  const links = [...(licenseUrl ? [source("Edition license", licenseUrl)] : []),
    ...(item.website && item.website !== licenseUrl ? [source("Publisher", item.website)] : [])];
  const restriction = license?.commercialUse === "not-allowed" ? decision("prohibited", "The edition excludes commercial use.") : undefined;
  const attribution = ["Keep the edition notice and license links below the text.", licenseNotice, licenseNotes].filter(Boolean).join(" ");
  if (!hosted) return localUsage("helloao", version, attribution, links, "", restriction);
  // Only the reviewed publisher edition with matching live evidence gets the BSB answers.
  const bsb = version.id === "BSB" && version.language === "en" && !disputedBSB(item)
    && version.title === "Berean Standard Bible" && licenseUrl === "https://berean.bible/"
    && license?.publicDomain === true && license.commercialUse === "allowed" && license.attribution === "not-required"
    && license.derivatives === "allowed" && license.copyleft === false && !licenseNotice && !licenseNotes;
  const review = decision("unknown", "Free Use Bible API permits this, but check the edition’s license first.");
  return {
    provider: "helloao", version, reviewedAt: reviewedAt.helloao,
    commercial: restriction ?? (bsb ? decision("allowed", "The publisher dedicated BSB to the public domain.")
      : version.id !== "BSB" && license?.commercialUse === "allowed" && licenseUrl && usableSource(licenseUrl) && !licenseNotes && !licenseNotice
        ? decision("conditional", "The catalog permits commercial use. Check all edition conditions.") : review),
    offline: bsb ? decision("allowed", "Download or self-host the translation.") : review,
    cache: bsb ? decision("allowed", `No provider expiry. ${refreshCatalog}`)
      : decision("unknown", `Free Use Bible API sets no expiry. Verify the edition’s retention rules. ${refreshCatalog}`),
    ai: {
      prompt: bsb ? decision("allowed", "Use BSB in model context. Rename any altered translation.") : review,
      training: bsb ? decision("allowed", "Free Use Bible API permits model development with this public-domain text.") : review,
    },
    attribution: bsb ? "Publisher credit is optional. Bible SDK shows the edition and Free Use Bible API source." : attribution,
    reporting: bsb ? noReports() : { kind: "unknown", text: `Free Use Bible API requires no view reports. ${checkReporting.text}` },
    privacy: "Direct requests reveal IP, edition and chapter to the host infrastructure. AO Lab receives aggregate statistics.",
    sources: [source("Provider terms", "https://bible.helloao.org/docs/terms.html"), source("Privacy", "https://bible.helloao.org/docs/privacy.html"),
      ...links, ...(bsb ? [source("BSB publisher", "https://berean.bible/terms.htm")] : [])],
  };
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
    sources: [source("Provider terms", "https://fetch.bible/legal/terms/"), source("Privacy", "https://fetch.bible/legal/privacy/"),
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
    commercial: decision("conflicting", "The FAQ prohibits monetization. The paid-app disclosure is not permission. Confirm Tool, account and publisher terms with YouVersion. If authorized, clearly state that the YouVersion Bible App is free."),
    offline: decision("unknown", "Permanent copies and bulk downloads are prohibited. Confirm any other offline use separately."),
    cache: { status: "conditional", followResponseHeaders: true, reason: "Never reuse no-store or no-cache responses, even with max-age. Never store 5xx responses. Otherwise respect private and Vary, subtract Age from max-age and skip reuse without max-age. SDK results omit headers. Only cache at an HTTP layer that enforces these rules." },
    ai: {
      prompt: decision("conditional", "Open-ended chat is prohibited except for exact, unaltered Scripture retrieval and display. Other unlisted uses need prior written approval."),
      training: decision("prohibited", "Do not train, develop, refine or improve models with the Tools."),
    },
    attribution: notice || "Check the publisher notice before display. Do not assume branding rights.",
    reporting: { kind: "youversion", text: "Maintain built-in reporting. Confirm requirements for your Tool and account." },
    privacy: `YouVersion receives the requester’s IP, public app key, SDK version, requested edition, passages or searches, and a persistent browser installation ID when local storage works. Publishers may receive developer details for licensing.${youVersionAssets}`,
    sources: [source("Platform terms", "https://platform.youversion.com/terms"), source("FAQ", "https://www.youversion.com/platform"),
      source("Caching", "https://developers.youversion.com/guides/caching"), source("Privacy", "https://www.bible.com/privacy"),
      ...(publisher ? [source("Publisher", publisher)] : [])],
  };
}

export function apiBibleUsage(notice?: string): Omit<VersionUsage, "version"> {
  const plan = "Starter is noncommercial even for public-domain editions. Verify your application, plan, territory and translation license.";
  return {
    provider: "api-bible", reviewedAt: reviewedAt["api-bible"],
    commercial: notice === undefined ? decision("conditional", plan)
      : decision("unknown", `Review the publisher’s terms before commercial use. ${plan} Edition notice: ${notice || "No readable notice available."}`),
    offline: decision("conditional", "Confirm storage rights, DRM and device limits. On termination stop use immediately and permanently delete all copies (§18.8). §§11 and 13 can require removal within 24 hours. The 72-hour provision in §10 never extends permission."),
    cache: { status: "conditional", refreshWithinDays: 30, reason: "The Terms require refreshing metadata and content within 30 days. API.Bible recommends 14 days or less. Bible SDK uses 14 days for metadata. Refresh downstream copies by the original cache.expiresAt and honor earlier removal or revocation deadlines. API.Bible’s official SDK advises hosts to cache fewer than 500 consecutive verses per translation across responses. Each passage response is capped at 200 verses." },
    ai: {
      prompt: decision("conditional", "The FAQ permits public-domain prompts and excludes copyrighted text, including Creative Commons. Verify the edition first."),
      training: decision("conflicting", "Section 9.2 permits public-domain, qualifying Creative Commons or expressly authorized training. The FAQ bans copyrighted training, including Creative Commons. Resolve with API.Bible first."),
    },
    attribution: `Identify the edition and link its full copyright on every quotation page. Keep the publisher notice. Bible SDK includes an API.Bible link. Check your plan’s branding rules. ${notice ?? ""}`.trim(),
    reporting: { kind: "api-bible-fums", text: "Your app must report every actual web or embedded web view to FUMS, including cache hits. Fetching is not a view. Fully native mobile apps without web views are exempt." },
    privacy: "Your server receives reader requests and sends edition, passage or query to API.Bible. FUMS receives a view token, anonymous device and session IDs, and optionally an anonymized user ID. Never send personal details. HTML may load CSS from jsDelivr.",
    sources: [source("Terms", "https://api.bible/terms-and-conditions"), source("AI FAQ", "https://care.api.bible/article/405-express-licensing-faqs"),
      source("Caching", "https://care.api.bible/article/401-caching-content"), source("SDK cache guidance", apiBibleCacheGuide),
      source("FUMS", "https://care.api.bible/article/417-understanding-fums")],
  };
}
