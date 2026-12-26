import { Option, Schema } from "effect";
import type { BibleVersion, VersionUsage } from "./data-types.js";

const reviewedAt = {
  helloao: "2026-12-26",
  "fetch-bible": "2026-12-22",
  "bible-api": "2026-12-21",
  youversion: "2026-12-27",
  "api-bible": "2026-12-27",
};
export const apiBibleCommercialGuide = "https://care.api.bible/article/384-understanding-commercial-use";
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

export function aoUsage(version: BibleVersion, item: EditionEvidence & {
  licenseUrl?: string | null; licenseNotice?: string | null; licenseNotes?: string | null; website?: string | null;
}, hosted: boolean): VersionUsage {
  const { licenseUrl, licenseNotice, licenseNotes } = item;
  const links = [...(licenseUrl ? [source("Edition license", licenseUrl)] : []),
    ...(item.website && item.website !== licenseUrl ? [source("Publisher", item.website)] : [])];
  // Even an incomplete record can establish an explicit prohibition.
  const restriction = item.license?.commercialUse === "not-allowed" ? decision("prohibited", "The edition excludes commercial use.") : undefined;
  const noDerivatives = item.license?.derivatives === "not-allowed";
  const obligations = [
    item.license?.attribution === "required" && "Give attribution.",
    item.license?.copyleft === true && "Share adaptations under the same license.",
    noDerivatives && "Use unchanged copies. Check the edition license before creating or distributing adaptations.",
  ].filter(Boolean).join(" ");
  const attribution = [`Credit ${version.title.trim() || version.id} and ${hosted ? "the Free Use Bible API" : "the configured host"}.`,
    "Keep the edition notice and license links below the text.", obligations,
    hosted && !noDerivatives && "Rename any altered translation.", licenseNotice, licenseNotes].filter(Boolean).join(" ");
  if (!hosted) return localUsage("helloao", version, attribution, links, "", restriction);
  const kjv = ["eng_kjv", "eng_kja", "eng_cpb"].includes(version.id);
  if (kjv) links.push(source("KJV permissions", "https://www.cambridge.org/gb/bibles/about/rights-and-permissions/rights-and-permissions-kjv"));

  const license = Option.getOrUndefined(decodeLicense(item.license));
  const bsb = version.id === "BSB";
  const aab = version.id === "AAB";
  const aabLicense = "https://github.com/HelloAOLab/bible-translations/blob/main/translations/AAB/LICENSE";
  const matchesEdition = version.language === "en" && (bsb
    ? !disputedBSB(item) && version.title === "Berean Standard Bible" && licenseUrl === "https://berean.bible/"
    : aab && version.title === "Accessible Ancients Bible" && item.shortName === "AAB" && item.englishName === version.title
      && [item.languageName, item.languageEnglishName].every(name => !name || name === "English")
      && (licenseUrl === aabLicense || licenseUrl === "https://github.com/HelloAOLab/bibles/blob/main/AAB/LICENSE"));
  const url = licenseUrl && usableSource(licenseUrl) ? new URL(licenseUrl) : undefined;
  const documented = version.title.trim() && url && (!(bsb || aab) || matchesEdition) && !licenseNotice && !licenseNotes;
  // Compare standardized license identifiers only. Never extract permissions from prose.
  const cc = url && /^(www\.)?creativecommons\.org$/.test(url.hostname)
    ? /^\/licenses\/(by(?:-nc)?(?:-nd|-sa)?)(?:\/|$)/i.exec(url.pathname)?.[1].toLowerCase() : undefined;
  const conflict = license && (license.publicDomain
    ? cc || restriction || license.attribution === "required" || noDerivatives || license.copyleft
    : cc && (license.attribution !== "required" || cc.includes("-nc") !== !!restriction
      || cc.includes("-nd") !== (license.derivatives === "not-allowed") || cc.includes("-sa") !== license.copyleft));
  const shared = {
    provider: "helloao", version, reviewedAt: reviewedAt.helloao,
    privacy: "Direct requests reveal IP, edition and chapter to the host infrastructure. AO Lab receives aggregate statistics.",
    sources: [source("Provider terms", "https://bible.helloao.org/docs/terms.html"), source("Privacy", "https://bible.helloao.org/docs/privacy.html"), ...links],
  };
  if (matchesEdition && documented && license?.publicDomain && !conflict) {
    if (bsb) shared.sources.push(source("BSB publisher", "https://berean.bible/terms.htm"));
    else if (licenseUrl !== aabLicense) shared.sources.push(source("AAB dedication", aabLicense));
    return {
      ...shared, reporting: noReports(),
      attribution: `Publisher credit is optional. Bible SDK shows ${version.title} and the Free Use Bible API source. Rename any altered translation.`,
      commercial: decision("allowed", bsb ? "The publisher dedicated BSB to the public domain." : "AO Lab dedicated AAB to the public domain under CC0."),
      offline: decision("allowed", "Download or self-host the translation."),
      redistribution: item.website && !usableSource(item.website)
        ? decision("unknown", "Verify the publisher link before sharing unchanged text.")
        : decision("allowed", "Share unchanged text with its credit and source links."),
      cache: decision("allowed", `No provider expiry. ${refreshCatalog}`),
      ai: {
        prompt: decision("allowed", `Use ${version.abbreviation} in model context. Rename any altered translation.`),
        training: decision("allowed", "Free Use Bible API permits model development with this public-domain text."),
      },
    };
  }

  // AO Lab's summary has no territorial scope or marker for additional conditions.
  let review = decision("unknown", "Check the edition’s identity and full license. The available metadata does not establish this use.");
  if (conflict) {
    review = decision("conflicting", "The catalog and edition terms disagree. Resolve the discrepancy before use.");
  } else if (licenseNotice || licenseNotes) {
    review = decision("unknown", "Review the supplied notice, notes and edition license for additional conditions before use.");
  } else if (documented && license?.publicDomain) {
    review = decision("conditional", "AO Lab identifies this edition as public domain. Confirm that status in each territory where you use or distribute it.");
  }
  if (kjv) review = decision(review.status, `${review.reason} In the United Kingdom, check Cambridge’s conditions for reproduction by any means. Obtain written permission outside those terms.`);
  let storage = review;
  let ai = review;
  if (documented && license && !license.publicDomain && !conflict && !restriction && !bsb && !aab && !kjv && obligations) {
    review = decision("conditional", `AO Lab lists commercial use as permitted under the edition license. ${obligations}`);
    storage = decision("conditional", `AO Lab permits storing unchanged copies under the edition license. ${obligations}`);
    ai = decision("unknown", "AO Lab permits AI use subject to the edition license. Check how its conditions apply to model inputs and outputs.");
  }
  return {
    ...shared, attribution, commercial: restriction ?? review, offline: storage,
    cache: decision(storage.status, `${storage.reason} ${refreshCatalog}`),
    ai: { prompt: ai, training: ai },
    reporting: { kind: "unknown", text: `Free Use Bible API requires no view reports. ${checkReporting.text}` },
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
    commercial: decision("conflicting", "YouVersion Platform is free to use. Its public FAQ prohibits commercial use, including subscriptions, ads and indirect revenue. Confirm your app’s eligibility and translation license with YouVersion. If YouVersion authorizes a paid app, you must clearly tell users that the YouVersion Bible App is free. That disclosure alone doesn’t grant permission."),
    offline: decision("unknown", "You can temporarily cache responses only as their Cache-Control headers allow. Don’t download Bibles in bulk or store Bible text permanently. Check your license before offering offline reading."),
    cache: { status: "conditional", followResponseHeaders: true, reason: "Never reuse no-store or no-cache responses, even with max-age. Never store 5xx responses. Otherwise respect private and Vary, subtract Age from max-age and skip reuse without max-age. SDK results omit headers. Only cache at an HTTP layer that enforces these rules." },
    ai: {
      prompt: decision("conditional", "Open-ended chat is prohibited except for exact, unaltered Scripture retrieval and display. Other unlisted uses need prior written approval."),
      training: decision("prohibited", "Do not train, develop, refine or improve models with the Tools."),
    },
    attribution: notice || "Check the publisher notice before display. Do not assume branding rights.",
    reporting: { kind: "youversion", text: "Maintain built-in reporting. Confirm requirements for your Tool and account." },
    privacy: `YouVersion receives the requester’s IP, public app key, SDK version, requested edition, passages or searches, and a persistent browser installation ID when local storage works. Publishers may receive developer details for licensing.${youVersionAssets}`,
    sources: [source("Platform terms", "https://platform.youversion.com/terms"), source("FAQ", "https://www.youversion.com/platform"),
      source("Platform services", "https://help.youversion.com/l/en/article/19cjoyrsie-platform-services"),
      source("Caching", "https://developers.youversion.com/guides/caching"), source("Privacy", "https://www.bible.com/privacy"),
      ...(publisher ? [source("Publisher", publisher)] : [])],
  };
}

export function apiBibleUsage(notice?: string): Omit<VersionUsage, "version"> {
  const plan = "Starter is noncommercial even for public-domain editions. The donation link exception does not cover in-app purchases or for-profit companies. With Pro Commercial, select and license eligible translations for commercial use. Verify your app’s plan, territory and translation license.";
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
      source("Commercial licensing", apiBibleCommercialGuide),
      source("Caching", "https://care.api.bible/article/401-caching-content"), source("SDK cache guidance", apiBibleCacheGuide),
      source("FUMS", "https://care.api.bible/article/417-understanding-fums")],
  };
}
