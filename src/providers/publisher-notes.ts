import sanitizeHtml from "sanitize-html";
import { tryParsePassage } from "grab-bcv";
import { noteReference, publisherNote } from "../providers.js";

export type PublisherNote = { passageId: string; offset: number; text: string };

// Keep provider HTML on its original allowlist. Only the SDK may insert buttons.
export function sanitizePassage(html: string, options: sanitizeHtml.IOptions, source: "fetch-bible" | "api-bible", book: string, passageReference: string) {
  const verseIds = new Set<string>();
  const inserts: { at: number; html: string }[] = [];
  const fetchBible = source === "fetch-bible";
  const marker = fetchBible ? "fb-note" : "f";
  const reference = fetchBible ? "fb-fr" : "fr";
  const crossReference = fetchBible ? "fb-x" : "x";
  let verse: string | undefined;
  let noteDepth = 0;
  const clean = sanitizeHtml(html, {
    ...options,
    nonTextTags: ["script", "style", "textarea", "option", "xmp", "iframe"],
    onOpenTag(tag, attrs) {
      const classes = attrs.class?.split(/\s+/) ?? [];
      if (noteDepth || classes.includes(marker) || classes.includes(reference) || classes.includes(crossReference)) {
        noteDepth++;
      } else if (fetchBible && tag === "sup") {
        verse = attrs["data-v"] && `${book}.${attrs["data-v"].replace(":", ".")}`;
      } else if (!fetchBible && tag === "span" && attrs["data-verse-id"]) {
        verse = attrs["data-verse-id"];
        verseIds.add(verse);
      }
    },
    onCloseTag() { if (noteDepth) noteDepth--; },
    exclusiveFilter(frame) {
      const classes = frame.attribs.class?.split(/\s+/) ?? [];
      if (classes.includes(reference) || classes.includes(crossReference)) return true;
      if (!classes.includes(marker)) return false;
      const text = frame.text.trim();
      if (!noteDepth && text && verse && (fetchBible || verse === frame.attribs["data-verse-id"])) {
        const parsed = tryParsePassage(verse);
        if (parsed.ok) {
          const { chapter, verse } = parsed.value.start;
          inserts.push({ at: frame.tagPosition, html: publisherNote(noteReference(passageReference, chapter, String(verse)), text) });
        }
      }
      return true;
    },
  });
  let result = "", start = 0;
  for (const insert of inserts) {
    result += clean.slice(start, insert.at) + insert.html;
    start = insert.at;
  }
  return { html: result + clean.slice(start), verseIds };
}
