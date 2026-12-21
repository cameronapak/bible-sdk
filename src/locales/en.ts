import { passageError } from "../passage-error";

export const english = {
  ...passageError,
  "card.close": "Close",
  "passage.loading": "Loading Bible text",
  "passage.missing": "Set passage-id to display Bible text.",
  "passage.cleared": "Bible text was cleared. Reload the passage after reviewing access.",
  "passage.note": "Note for {reference}",
  "attribution.via": "{translation} · {provider}",
  "attribution.provider": "{provider}",
  "attribution.providerDescription": "Bible text provider",
  "attribution.website": "Translation website",
  "attribution.rights": "Imported source/rights",
  "attribution.copyright": "Copyright information",
  "passageInput.label": "Bible passage",
  "passageInput.empty": "No passage matches",
  "passageInput.range": "Choose verses within one chapter.",
  "passageInput.invalid": "Enter a Bible passage, such as Romans 8.",
  "versionInput.label": "Bible translation",
  "versionInput.list": "Bible translations",
  "versionInput.language": "Translation language",
  "versionInput.all": "All languages",
  "versionInput.search": "Search translations",
  "versionInput.retry": "Retry",
  "versionInput.loading": "Loading translations",
  "versionInput.empty": "No matching translations. Try another search or language.",
  "versionInput.invalid": "This translation is not available from the selected provider.",
  "versionInput.error": "Unable to load translations.",
  "versionInput.available": { one: "{count} translation available", other: "{count} translations available" },
  "versionInput.matches": { one: "{count} translation", other: "{count} translations" },
  "passageInput.chapters": { one: "{count} chapter", other: "{count} chapters" },
  "passageInput.verses": { one: "{count} verse", other: "{count} verses" },
};

type Forms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
export type Messages = { [K in keyof typeof english]: typeof english[K] extends string ? string : Forms };
export type CountKey = { [K in keyof Messages]: Messages[K] extends Forms ? K : never }[keyof Messages];
