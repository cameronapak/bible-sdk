export function tokens(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

// One edit on a staggered English QWERTY keyboard. Higher scores win.
export function rankWord(word: string, term: string): number {
  if (!term || Math.abs(word.length - term.length) > 1) return 0;
  if (word === term) return 5;
  if (term.length < 3) return 0;
  let i = 0;
  while (word[i] === term[i]) i++;
  if (word.length !== term.length) {
    const skip = word.length > term.length;
    return word.slice(skip ? i + 1 : i) === term.slice(skip ? i : i + 1) ? 2 : 0;
  }
  if (word.slice(i + 1) !== term.slice(i + 1)) {
    return word[i] === term[i + 1] && word[i + 1] === term[i] && word.slice(i + 2) === term.slice(i + 2) ? 3 : 0;
  }
  const keys = "qwertyuiopasdfghjkl zxcvbnm";
  const a = keys.indexOf(word[i]);
  const b = keys.indexOf(term[i]);
  const left = Math.min(a, b);
  if (left < 0) return 1;
  const gap = Math.abs(a - b);
  const sameRow = Math.floor(a / 10) === Math.floor(b / 10);
  const adjacent = sameRow ? gap === 1 : gap === 10 || (left % 10 > 0 && gap === 9);
  return adjacent ? 4 : 1;
}

type Index = {
  refs: readonly string[];
  lengths: readonly number[];
  books: Readonly<Record<string, string>>;
  postings: Readonly<Record<string, readonly number[]>>;
};

export function createLookup(index: Index, rank?: (term: string) => Uint8Array) {
  const { refs, books, postings, lengths } = index;
  const words = Object.keys(postings);
  const references = new Map<string, number>();
  const names = refs.map((id, i) => {
    const [book, chapter, verse] = id.split(".");
    const name = `${books[book]} ${chapter}:${verse}`;
    references.set(name.toLowerCase(), i);
    references.set(id.toLowerCase(), i);
    return name;
  });
  function search(input: string, fuzzy = true) {
    const ref = input.trim().toLowerCase().replace(/\s+/g, " ");
    const matches = new Map<string, { term: string; score: number }>();
    if (/\d+[:.]\d+$/.test(ref)) {
      const row = references.get(ref);
      return { rows: row === undefined ? [] : [row], matches };
    }
    let scores: Map<number, number> | undefined;
    for (const term of new Set(tokens(input))) {
      const candidates = new Map<string, number>();
      if (Object.hasOwn(postings, term)) {
        candidates.set(term, 5);
      } else if (fuzzy && /^[a-z]{3,}$/.test(term)) {
        const hits = rank?.(term);
        for (let i = 0; i < words.length; i++) {
          const score = hits ? hits[i] : rankWord(words[i], term);
          if (score) candidates.set(words[i], score);
        }
      }
      // Intersect the term lists, counting only the best correction per verse.
      const next = new Map<number, number>();
      for (const [word, score] of candidates) {
        matches.set(word, { term, score });
        let row = 0;
        for (const delta of postings[word]) {
          row += delta;
          if (scores && !scores.has(row)) continue;
          const total = (scores?.get(row) ?? 0) + score;
          if (total > (next.get(row) ?? 0)) next.set(row, total);
        }
      }
      scores = next;
      if (!scores.size) break;
    }
    const rows = scores ? [...scores.keys()] : [];
    rows.sort((a, b) => scores!.get(b)! - scores!.get(a)! || lengths[a] - lengths[b] || a - b);
    return { rows, matches };
  }
  return { names, search };
}
