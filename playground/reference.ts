import { tryParsePassage } from "grab-bcv";

export function parseReference(input: string) {
  const parsed = tryParsePassage(input.trim().replace(/[–—]/g, "-"));
  if (!parsed.ok) return { error: "Enter a reference like Romans 8:28–30. For a word like hope, choose Search." };
  if (parsed.value.rangeType === "chapter_range" || parsed.value.rangeType === "cross_reference") {
    return { error: "Split this range into separate chapters, then read one at a time." };
  }
  return { id: parsed.value.canonical };
}
