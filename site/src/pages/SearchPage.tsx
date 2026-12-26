import { useEffect, useMemo, useRef, useState } from "react";
import { EmptyCatalog } from "../components/CatalogProblem.tsx";
import { EntryCard, LoadingCards } from "../components/EntryCard.tsx";
import { SearchIcon } from "../components/Marks.tsx";
import { Button } from "../components/ui/button.tsx";
import { EmptyState } from "../components/ui/empty-state.tsx";
import { FilterMenu, type FilterGroup, type FilterValue } from "../components/ui/filter-menu.tsx";
import { Loading, Skeleton } from "../components/ui/skeleton.tsx";
import { TextField } from "../components/ui/text-field.tsx";
import type { Catalog } from "../lib/catalog.tsx";
import { href, readSearch, replaceSearch, useSearch, type SearchState } from "../lib/router.ts";
import { facets, getSearch, type Facets } from "../lib/search.ts";
import { strings } from "../strings.ts";
import "./SearchPage.css";

const PAGE_SIZE = 50;
const EMPTY_SEARCH: SearchState = { q: "", types: [], statuses: [], plugins: [], keywords: [] };

/** `catalog` is null while it loads. The query and the filters live in the address only. */
export function SearchPage({ catalog }: { catalog: Catalog | null }) {
  const search = useSearch();
  const field = useRef<HTMLInputElement>(null);

  const clearAll = () => {
    replaceSearch(EMPTY_SEARCH);
    field.current?.focus();
  };

  return (
    <div className="search">
      <h1>{strings.search.title}</h1>
      {catalog?.index.entries.length === 0 ? (
        <EmptyCatalog />
      ) : (
        <>
          <div role="search">
            <TextField
              ref={field}
              size="lg"
              aria-label={strings.search.label}
              placeholder={strings.search.placeholder}
              prefix={<SearchIcon />}
              clearLabel={strings.search.clearQuery}
              autoComplete="off"
              spellCheck={false}
              value={search.q}
              onChange={(event) => replaceSearch({ ...readSearch(), q: event.target.value })}
            />
          </div>
          {catalog ? <Results catalog={catalog} search={search} onClearAll={clearAll} /> : <LoadingResults />}
        </>
      )}
    </div>
  );
}

function Results({ catalog, search, onClearAll }: { catalog: Catalog; search: SearchState; onClearAll: () => void }) {
  const { entries } = catalog.index;
  const existing = useMemo(() => facets(entries), [entries]);
  const known = useMemo(() => withoutUnknown(search, existing), [search, existing]);
  const hits = useMemo(() => getSearch(entries)(known.q, known), [entries, known]);

  // "Show more" counts only for the search it was pressed in
  const searchKey = href({ screen: "search", search: known });
  const [more, setMore] = useState({ searchKey, limit: PAGE_SIZE });
  const limit = more.searchKey === searchKey ? more.limit : PAGE_SIZE;

  // The button moves down or goes away, so the focus goes to the first card it added
  const list = useRef<HTMLUListElement>(null);
  const firstAdded = useRef<number | null>(null);
  useEffect(() => {
    if (firstAdded.current === null) return;
    list.current?.children[firstAdded.current]?.querySelector("a")?.focus();
    firstAdded.current = null;
  }, [limit]);
  const showMore = () => {
    firstAdded.current = limit;
    setMore({ searchKey, limit: limit + PAGE_SIZE });
  };

  return (
    <>
      <div className="search__filters">
        <FilterMenu
          groups={filterGroups(existing)}
          value={{ types: known.types, statuses: known.statuses, plugins: known.plugins, keywords: known.keywords }}
          onChange={(value) => replaceSearch({ q: known.q, ...pickedValues(value, existing) })}
          title={strings.search.filters.title}
          clearAllLabel={strings.search.filters.clear}
          removeLabel={strings.search.filters.remove}
          pickedLabel={strings.search.filters.groupCount}
        />
        <p className="search__count" role="status">
          {strings.search.results(hits.length)}
        </p>
      </div>
      <section aria-labelledby="search-results">
        <h2 id="search-results" className="sr-only">
          {strings.search.resultsHeading}
        </h2>
        {hits.length > 0 ? (
          <ul ref={list} className="card-grid">
            {hits.slice(0, limit).map(({ entry, terms }) => (
              <EntryCard key={entry.id} catalog={catalog} entry={entry} terms={terms} />
            ))}
          </ul>
        ) : (
          <EmptyState
            titleAs="h2"
            icon={<SearchIcon />}
            title={strings.search.nothingFoundTitle}
            text={strings.search.nothingFound(known.q)}
            action={<Button onClick={onClearAll}>{strings.search.clearAll}</Button>}
          />
        )}
        {hits.length > limit && (
          <div className="search__more">
            <Button variant="secondary" size="lg" onClick={showMore}>
              {strings.common.showMore}
            </Button>
          </div>
        )}
      </section>
    </>
  );
}

/** Keeps the box and the line of the count where they will be. */
function LoadingResults() {
  return (
    <>
      <Loading label={strings.common.loading} className="search__filters">
        <Skeleton className="search__filters-shape" radius="var(--aui-radius-lg)" height="" />
        <Skeleton className="search__count" line={24} width={90} />
      </Loading>
      <LoadingCards count={6} />
    </>
  );
}

/** Values of the address that no entry has are ignored. */
function withoutUnknown(search: SearchState, existing: Facets): SearchState {
  return {
    q: search.q,
    types: search.types.filter((value) => existing.types.includes(value)),
    statuses: search.statuses.filter((value) => existing.statuses.includes(value)),
    plugins: search.plugins.filter((value) => existing.plugins.includes(value)),
    keywords: search.keywords.filter((value) => existing.keywords.includes(value)),
  };
}

/** The menu's answer as address values, in the order of the menu. */
function pickedValues(value: FilterValue, existing: Facets): Omit<SearchState, "q"> {
  const picked = <T extends string>(group: keyof Facets, options: readonly T[]) =>
    options.filter((option) => value[group]?.includes(option));
  return {
    types: picked("types", existing.types),
    statuses: picked("statuses", existing.statuses),
    plugins: picked("plugins", existing.plugins),
    keywords: picked("keywords", existing.keywords),
  };
}

function filterGroups(existing: Facets): FilterGroup[] {
  const texts = strings.search.filters;
  const same = (id: string) => ({ id, label: id });
  const groups: (FilterGroup & { id: keyof Facets })[] = [
    { id: "types", label: texts.type, options: existing.types.map((id) => ({ id, label: strings.types[id] })) },
    { id: "statuses", label: texts.status, options: existing.statuses.map((id) => ({ id, label: strings.statuses[id] })) },
    { id: "plugins", label: texts.plugin, options: existing.plugins.map(same) },
    { id: "keywords", label: texts.keyword, options: existing.keywords.map(same) },
  ];
  return groups.filter((group) => group.options.length > 0).map((group) => ({ ...group, chipPrefix: `${group.label}: ` }));
}
