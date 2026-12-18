export type CalendarVerse = {
  readonly book: string;
  readonly chapter: number;
  readonly verse: number;
  readonly endVerse?: number | undefined;
  readonly categories?: readonly string[] | null | undefined;
  readonly addedIn?: number | null | undefined;
  readonly removedIn?: number | null | undefined;
};
export type CalendarHoliday = {
  readonly id: string;
  readonly month?: number | null | undefined;
  readonly day?: number | null | undefined;
  readonly dates?: readonly string[] | null | undefined;
};

// Only the YYYY-MM-DD path is ported; callers validate the date first. The selection must stay
// identical to AO Lab's, so change it only to follow upstream.
/*! @license Daily verse selection ported from AO Lab's free-use-bible-api 1.16.0 (src/verseOfTheDay.ts).
 * MIT License. Copyright (c) 2022 AO Lab
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
 * associated documentation files (the "Software"), to deal in the Software without restriction,
 * including without limitation the rights to use, copy, modify, merge, publish, distribute,
 * sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
 * NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT
 * OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
export function pickVerseOfTheDay<V extends CalendarVerse>(verses: readonly V[], date: string, holidays: readonly CalendarHoliday[] = []): V | null {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const dayOfYear = daysSinceEpoch(year, month, day) - daysSinceEpoch(year, 1, 1);
  const inUse = verses.filter((v) => (v.addedIn == null || v.addedIn <= year) && (v.removedIn == null || year < v.removedIn));
  const holiday = holidays.find((h) => (h.month === month && h.day === day) || !!h.dates?.includes(date));
  if (holiday) {
    const holidayVerses = inUse.filter((v) => !!v.categories?.includes(holiday.id));
    if (holidayVerses.length > 0) {
      const sorted = sortByKey(holidayVerses, `|${holiday.id}`);
      return sorted[mod(holidayPosition(holiday, year, date), sorted.length)]!;
    }
  }
  const holidayIds = new Set(holidays.map((h) => h.id));
  const candidates = inUse.filter((v) => !v.categories?.some((c) => holidayIds.has(c)));
  if (candidates.length <= 0) return null;
  return sortByKey(candidates, `|${year}`)[dayOfYear % candidates.length]!;
}

function holidayPosition(holiday: CalendarHoliday, year: number, date: string): number {
  if (!holiday.dates) return year;
  const datesInYear = holiday.dates.filter((d) => d.startsWith(date.slice(0, -5)));
  return year * datesInYear.length + datesInYear.filter((d) => d < date).length;
}

function sortByKey<V extends CalendarVerse>(verses: readonly V[], prefix: string): V[] {
  return verses
    .map((verse) => {
      const key = `${prefix}|${verse.book} ${verse.chapter}:${verse.verse}`;
      return { verse, key, hash: hashKey(key) };
    })
    .sort((a, b) => (a.hash !== b.hash ? a.hash - b.hash : a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map((x) => x.verse);
}

const mod = (value: number, n: number) => ((value % n) + n) % n;

function daysSinceEpoch(year: number, month: number, day: number): number {
  const utc = new Date(0);
  utc.setUTCFullYear(year, month - 1, day);
  return Math.round(utc.getTime() / 864e5);
}

function hashKey(key: string): number {
  let hash = 2166136261;
  for (const byte of new TextEncoder().encode(key)) {
    hash ^= byte;
    hash = Math.imul(hash, 16777619);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 2246822507);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 3266489909);
  hash ^= hash >>> 16;
  return hash >>> 0;
}
