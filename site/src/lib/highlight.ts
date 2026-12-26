export interface Word {
  term: string; // normalised form: what the index stores and what is compared
  start: number;
  end: number;
}

/** The one tokenizer for catalog texts, queries and highlighting. Offsets refer to `text`. */
export function splitWords(text: string): Word[] {
  return Array.from(text.matchAll(/[\p{L}\p{N}\p{M}]+/gu), (match) => ({
    term: match[0].normalize("NFC").toLowerCase(),
    start: match.index,
    end: match.index + match[0].length,
  }));
}

/** Cuts `text` into parts; a part is a hit when it is a whole word listed in `terms` (see `Hit.terms`). */
export function splitHighlights(text: string, terms: readonly string[]): { text: string; hit: boolean }[] {
  const wanted = new Set(terms);
  const parts: { text: string; hit: boolean }[] = [];
  let done = 0;
  for (const { term, start, end } of splitWords(text)) {
    if (!wanted.has(term)) continue;
    if (start > done) parts.push({ text: text.slice(done, start), hit: false });
    parts.push({ text: text.slice(start, end), hit: true });
    done = end;
  }
  if (done < text.length) parts.push({ text: text.slice(done), hit: false });
  return parts;
}
