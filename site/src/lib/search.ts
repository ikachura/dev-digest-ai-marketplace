import MiniSearch from "minisearch";
import type { Entry, EntryType, PluginEntry, Status } from "../types";
import { splitWords } from "./highlight";

/** An empty list means "no filter". A value that no entry has matches nothing: drop unknown values first. */
export interface Filters {
  types: readonly string[];
  statuses: readonly string[];
  plugins: readonly string[];
  keywords: readonly string[];
}

export interface Facets {
  types: EntryType[];
  statuses: Status[];
  plugins: string[];
  keywords: string[];
}

/** `terms`: the catalog words that matched, in the form `splitHighlights` expects. Empty without a query. */
export interface Hit {
  entry: Entry;
  terms: string[];
}

export type Search = (query: string, filters: Filters) => Hit[];

const TYPES: EntryType[] = ["plugin", "skill", "agent"];
const STATUSES: Status[] = ["approved", "experimental", "deprecated"];
const IGNORED_WORDS = new Set(["a", "an", "the", "for", "to", "of", "in", "with", "i", "need"]);
const FUZZY_FROM_LENGTH = 5;

/** Best field first: this order decides between entries that match the same number of words. */
const FIELDS = ["name", "keywords", "description", "text"] as const;

interface Candidate {
  entry: Entry;
  exactName: boolean;
  words: number;
  /** How many query words have their best match in the field of the same position in FIELDS. */
  bestFields: number[];
  score: number;
  terms: Set<string>;
}

const byText = new Intl.Collator("en").compare;

function byTypeAndName(a: Entry, b: Entry): number {
  return (
    TYPES.indexOf(a.type) - TYPES.indexOf(b.type) ||
    byText(a.name, b.name) ||
    byText(a.plugin, b.plugin) ||
    byText(a.id, b.id)
  );
}

function byRank(a: Candidate, b: Candidate): number {
  // An entry that matches every word also matches the most words, so the count alone forms the groups.
  const first = Number(b.exactName) - Number(a.exactName) || b.words - a.words;
  if (first !== 0) return first;
  for (let i = 0; i < FIELDS.length; i++) {
    const difference = b.bestFields[i] - a.bestFields[i];
    if (difference !== 0) return difference;
  }
  return b.score - a.score || byTypeAndName(a.entry, b.entry);
}

function queryWords(query: string): string[] {
  const words = [...new Set(splitWords(query).map((word) => word.term))];
  const meaningful = words.filter((word) => !IGNORED_WORDS.has(word));
  return meaningful.length > 0 ? meaningful : words;
}

function pluginsByName(entries: readonly Entry[]): Map<string, PluginEntry> {
  return new Map(entries.filter((entry) => entry.type === "plugin").map((entry) => [entry.name, entry]));
}

function createSearch(entries: readonly Entry[]): Search {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const plugins = pluginsByName(entries);
  const sorted = [...entries].sort(byTypeAndName);

  const index = new MiniSearch<Entry>({
    fields: [...FIELDS],
    extractField: (entry, field) => {
      if (field === "keywords") return entry.type === "plugin" ? entry.keywords.join(" ") : "";
      return entry[field as "id" | "name" | "description" | "text"];
    },
    tokenize: (text) => splitWords(text).map((word) => word.term),
    processTerm: (term) => term,
    searchOptions: { prefix: true, fuzzy: (term) => ([...term].length >= FUZZY_FROM_LENGTH ? 1 : false) },
  });
  index.addAll(entries);

  function passes(entry: Entry, filters: Filters): boolean {
    const allows = (selected: readonly string[], values: readonly string[]) =>
      selected.length === 0 || values.some((value) => selected.includes(value));
    const plugin = plugins.get(entry.plugin);
    return (
      allows(filters.types, [entry.type]) &&
      allows(filters.plugins, [entry.plugin]) &&
      allows(filters.statuses, plugin ? [plugin.status] : []) &&
      allows(filters.keywords, plugin?.keywords ?? [])
    );
  }

  return (query, filters) => {
    const wantedName = query.trim().toLowerCase();
    if (wantedName === "") {
      return sorted.filter((entry) => passes(entry, filters)).map((entry) => ({ entry, terms: [] }));
    }

    const allowed = new Set(entries.filter((entry) => passes(entry, filters)).map((entry) => entry.id));
    const candidates = new Map<string, Candidate>();
    for (const word of queryWords(query)) {
      for (const result of index.search(word, { filter: (found) => allowed.has(found.id) })) {
        let candidate = candidates.get(result.id);
        if (!candidate) {
          const entry = byId.get(result.id)!;
          candidate = {
            entry,
            exactName: entry.name.toLowerCase() === wantedName,
            words: 0,
            bestFields: FIELDS.map(() => 0),
            score: 0,
            terms: new Set(),
          };
          candidates.set(result.id, candidate);
        }
        const matchedFields = new Set(Object.values(result.match).flat());
        candidate.words += 1;
        candidate.bestFields[FIELDS.findIndex((field) => matchedFields.has(field))] += 1;
        candidate.score += result.score;
        for (const term of result.terms) candidate.terms.add(term);
      }
    }
    return [...candidates.values()].sort(byRank).map(({ entry, terms }) => ({ entry, terms: [...terms] }));
  };
}

const cache = new WeakMap<readonly Entry[], Search>();

/** Builds the index on the first call for a list of entries; later calls with the same array reuse it. */
export function getSearch(entries: readonly Entry[]): Search {
  let search = cache.get(entries);
  if (!search) {
    search = createSearch(entries);
    cache.set(entries, search);
  }
  return search;
}

/** The filter values that exist in the catalog, in display order. */
export function facets(entries: readonly Entry[]): Facets {
  const plugins = [...pluginsByName(entries).values()];
  return {
    types: TYPES.filter((type) => entries.some((entry) => entry.type === type)),
    statuses: STATUSES.filter((status) => plugins.some((plugin) => plugin.status === status)),
    plugins: plugins.map((plugin) => plugin.name).sort(byText),
    keywords: [...new Set(plugins.flatMap((plugin) => plugin.keywords))].sort(byText),
  };
}
