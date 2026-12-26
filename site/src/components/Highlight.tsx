import { splitHighlights } from "../lib/highlight.ts";

/** Text with the words that matched the query marked. `terms` come from a search hit. */
export function Highlight({ text, terms }: { text: string; terms: readonly string[] }) {
  if (terms.length === 0) return text;
  return splitHighlights(text, terms).map((part, i) => (part.hit ? <mark key={i}>{part.text}</mark> : part.text));
}
