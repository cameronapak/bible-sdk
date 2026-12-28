import { apiBibleCommercialGuide, apiBibleTerms, apiBibleUsage, cambridgePermissions, nivCommercialGuide, usageDecisions, usageVerdict, youVersionUsage, type usageLabels, type usageRows } from "./usage.js";

// Public licensing routes are guidance, never evidence that an app accepted a license.
type Use = ReturnType<typeof usageRows>[number][0];
type Answer = [keyof typeof usageLabels, string, string];
type Route = { title: string; description: string; links: [string, string][]; displayOnly?: boolean };
type Listing = { name: string; url: string; status: "Listed" | "Unavailable" | "Unconfirmed"; note: string };
type Guide = {
  title: string;
  reviewedAt: string;
  routes: Route[];
  quotation?: Route & { digital?: boolean };
  scope: string;
  api: Listing & { usage?: ReturnType<typeof apiBibleUsage> };
  youVersion?: Listing & { usage: ReturnType<typeof youVersionUsage> };
} & ({ answers: Record<Use, Answer> } | { answers: undefined; api: { usage: ReturnType<typeof apiBibleUsage> } });

const apiListing = { name: "API.Bible", status: "Listed", url: "https://api.bible/bibles" } as const;
const platform = { name: "YouVersion Platform", status: "Listed", usage: youVersionUsage(), note: "Confirm the license for your app." } as const;
export function providerListings(guide: Guide) {
  return [guide.youVersion ?? { name: platform.name, status: "Unconfirmed" as const, url: "https://platform.youversion.com/content-library/bibles", usage: undefined, note: "Check the developer library. Bible App access is separate." }, guide.api];
}

const crossway = "https://www.crossway.org/permissions/";
const esvApi = "https://api.esv.org/";
const aiPolicy = "https://biblica.com/publisher-ai-policy/";
const berean = "https://berean.bible/terms.htm";
const expressLicense = "https://care.api.bible/article/385-how-to-use-an-express-license";
const biblicaRequest = "https://biblica.com/permission-request-form/";
const reviewedAt = "2026-12-28";
export const nivExpress = "NIV Express covers noncommercial apps and sites displaying the NIV online without AI or machine learning features.";
function express(edition: "nlt" | "csb" | "nkjv", title: string, request?: Route, quotation?: Guide["quotation"]): Guide {
  const api = apiBibleUsage(undefined, edition);
  return {
    title, reviewedAt: api.reviewedAt, quotation,
    routes: [{ title: "Fast route: license through API.Bible", description: `Select the ${edition.toUpperCase()} for your app and review the license. For a paid app, check the commercial plan.`,
      links: [["API.Bible", expressLicense], ["Pro Commercial", apiBibleCommercialGuide]] }, ...(request ? [request] : [])],
    scope: "API.Bible · standard licensing",
    api: { ...apiListing, usage: api, url: edition === "nkjv" ? apiBibleTerms : apiBibleCommercialGuide, note: edition === "nkjv"
      ? "Noncommercial apps must stay within 5,000 monthly end users. Above that, stop using the NKJV or switch to a commercial plan and license (§9.11)."
      : "Commercial licensing is available on Pro. Select the translation for your app." },
    answers: undefined,
  };
}

export const publisherGuides: Record<string, Guide> = {
  niv: {
    title: "New International Version", reviewedAt,
    routes: [
      { title: "Fast route: license through a platform", displayOnly: true, description: `${nivExpress} No separate request to Biblica is needed for the use it covers.`, links: [["YouVersion Platform", "https://platform.youversion.com/"], ["API.Bible", expressLicense]] },
      { title: "Uses outside Express", description: "Biblica grants full Bible and New Testament licenses only to registered legal entities.", links: [["Ask Biblica for written permission", biblicaRequest]] },
    ],
    quotation: { digital: true, title: "Just quoting?", description: "Biblica’s general guidelines include paid and free apps. Quote the latest edition verbatim with credit. Count repeats and future additions across the app: at most 500 verse occurrences, no complete book and less than 25% of the written content. Biblica’s permissions page also calls for written permission for apps. Confirm your use with Biblica before publishing.", links: [["Biblica’s guidelines", "https://www.biblica.com/general-use-guidelines/"], ["App permissions", "https://www.biblica.com/permissions/"]] },
    scope: "Biblica · NIV Express and direct licensing",
    youVersion: { ...platform, url: "https://developers.youversion.com/overview" },
    api: { ...apiListing, usage: apiBibleUsage(undefined, "niv"), url: nivCommercialGuide, note: "NIV Express is noncommercial. For commercial use, apply to Biblica." },
    answers: {
      commercial: ["required", "Express is noncommercial. Apply directly to Biblica for a paid or ad-supported Bible reader.", nivCommercialGuide],
      "ai.prompt": ["required", "Express excludes AI features. Get a Biblica license covering inference and how you handle outputs.", aiPolicy],
      "ai.training": ["required", "Ask Biblica to authorize training explicitly. Its policy alone grants no rights. Check provider restrictions too.", aiPolicy],
      offline: ["required", "Express covers online display. Ask Biblica for download and storage rights.", biblicaRequest],
      redistribution: ["required", "Request app distribution rights from Biblica, even for unchanged text.", "https://www.biblica.com/permissions/"],
    },
  },
  nlt: express("nlt", "New Living Translation",
    { title: "Standard route: ask Tyndale", description: "Tyndale directs app developers to API.Bible. If the license doesn’t cover your use, describe it to Tyndale. Mention any offline downloads.", links: [["Tyndale’s questionnaire", "https://tyndale.com/permissions/form"]] },
    { title: "Quoting in print or an ebook?", description: "Up to 500 verses and up to 25% of the work, with credit and no complete Bible book. Preserve punctuation and formatting. Commercial commentaries and Bible reference works need written permission.", links: [["Tyndale’s guidelines", "https://www.tyndale.com/permissions"]] }),
  esv: {
    title: "English Standard Version", reviewedAt,
    api: { name: apiListing.name, status: "Unavailable", url: apiBibleCommercialGuide, note: "API.Bible directs developers to Crossway’s ESV API." },
    routes: [
      { title: "Fast route: register for the ESV API", displayOnly: true, description: "Qualifying noncommercial apps can use the API without a separate request.", links: [["Crossway’s API", "https://www.esv.org/api/"]] },
      { title: "Standard route: ask Crossway", description: "Crossway offers digital licenses beyond the API terms to organizations, not individual developers.", links: [["Digital licenses", crossway]] },
    ],
    quotation: { digital: true, title: "Just quoting?", description: "Paid digital works may qualify for standard quotations with credit: up to 500 verses, at most half of any book (or the equivalent in bytes) and less than 25% of your text. This excludes commentaries, biblical reference works, Creative Commons publications, translation and AI use. The free API has separate limits.", links: [["Crossway’s quotation rules", crossway], ["API terms", esvApi]] },
    scope: "Crossway · ESV API and digital permissions",
    answers: {
      commercial: ["required", "The free API excludes sales, ads and sponsorships. Organizations can request a digital license from Crossway.", crossway],
      "ai.prompt": ["prohibited", "Crossway forbids AI systems from accessing or processing ESV text. Keep it out of prompts, even for retrieval.", crossway],
      "ai.training": ["prohibited", "Crossway forbids developing, training or fine-tuning models with ESV text. Exclude it from training data.", crossway],
      offline: ["conditional", "Store at most 500 verses or half of any book, whichever is less. A full offline reader needs a separate license.", esvApi],
      redistribution: ["conditional", "Only limited noncommercial excerpts: up to 500 verses, less than half of any book and less than half of the receiving work’s text. Keep credit and confirm installer rights before bundling.", esvApi],
    },
  },
  nkjv: express("nkjv", "New King James Version"),
  csb: express("csb", "Christian Standard Bible",
    { title: "Standard route: ask Holman", description: "If the license doesn’t cover your use, ask for written permission. Include what readers can save and share.", links: [["Email the CSB team", "mailto:contact@csbible.com"]] },
    { digital: true, title: "Just quoting?", description: "Electronic and print quotations may include up to 1,000 verses and up to 50% of your work, with the required credit and no complete Bible book. This doesn’t authorize shipping a Bible dataset.", links: [["Holman’s guidelines", "https://csbible.com/about-the-csb/faqs/#faq/may-i-use-the-christian-standard-bible-in-my-writing"]] }),
  bsb: {
    title: "Berean Standard Bible", reviewedAt,
    youVersion: { ...platform, url: "https://developers.youversion.com/api-usage" },
    api: { ...apiListing, usage: apiBibleUsage(), note: "The text is public domain. API.Bible’s service terms still apply." },
    routes: [{ title: "Use a source that permits downloads", description: "You can include the complete text in a paid or free app, even offline. Services can limit bulk requests. CC0 supplies a fallback license where the dedication doesn’t apply. Berean asks that you rename altered editions.", links: [["Berean", berean], ["CC0", "https://creativecommons.org/publicdomain/zero/1.0/legalcode.en"]] }],
    scope: "Berean public-domain dedication",
    answers: {
      commercial: ["allowed", "You can charge for an app using the Berean text. Check the service supplying it separately.", berean],
      "ai.prompt": ["allowed", "You can use the text as context. Keep generated commentary separate from Scripture.", berean],
      "ai.training": ["allowed", "The dedication covers model development. AO Lab also expressly permits it.", "https://bible.helloao.org/docs/terms.html"],
      offline: ["allowed", "Save the complete text from a source that permits downloads.", "https://berean.bible/downloads.htm"],
      redistribution: ["allowed", "You can include the entire unchanged text. Credit Berean and your source.", berean],
    },
  },
  kjv: {
    title: "King James Version", reviewedAt,
    api: { ...apiListing, usage: apiBibleUsage(), url: apiBibleTerms, note: "API.Bible excludes the UK, Crown Dependencies and specified overseas territories, even for free apps (§9.8)." },
    routes: [
      { title: "Historic KJV text in the US", description: "You don’t need a copyright license for the historic text. Check any added notes, recordings and provider terms separately. Check Gutenberg’s terms before distributing its branded ebook.", links: [["Project Gutenberg", "https://www.gutenberg.org/ebooks/10"], ["Gutenberg’s terms", "https://www.gutenberg.org/policy/license.html"]] },
      { title: "Reaching UK readers?", description: "Check the Crown’s rights and Cambridge’s quotation conditions. Seek written permission for a full reader.", links: [["Crown rights", "#kjv"], ["Cambridge", cambridgePermissions]] },
    ],
    scope: "United Kingdom · Crown rights",
    answers: {
      commercial: ["required", "For a UK commercial reader, request written approval from Cambridge.", cambridgePermissions],
      "ai.prompt": ["unknown", "Cambridge’s UK quotation rules don’t address model context. Confirm before sending text.", cambridgePermissions],
      "ai.training": ["required", "Copying a full training corpus falls outside UK quotation rights. Ask Cambridge first.", cambridgePermissions],
      offline: ["conditional", "Only qualifying UK quotations fit the published limits. Request permission for a full offline reader.", cambridgePermissions],
      redistribution: ["required", "Get written approval before shipping a full book or Bible in the UK.", cambridgePermissions],
    },
  },
};

export function publisherAnswer(edition: string, key: Use, book?: string) {
  const guide = publisherGuides[edition];
  if (guide.answers) {
    const [status, reason, url]: Answer = edition === "esv" && book && (key === "offline" || key === "redistribution")
      ? ["required", `A complete book exceeds the API’s half-book limit. Ask Crossway for a digital license before including all of ${book}.`, esvApi]
      : guide.answers[key];
    return { status, reason, sources: [{ label: "Source", url }] };
  }
  const provider = guide.api.usage;
  const { status, reason, sources } = usageDecisions(provider)[key];
  return { status: usageVerdict(provider.provider, key, status), reason, sources };
}
