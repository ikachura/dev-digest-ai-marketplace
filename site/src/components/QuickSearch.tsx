import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { useCatalog, type Catalog } from "../lib/catalog.tsx";
import { href, navigate, useRoute, type Route } from "../lib/router.ts";
import { getSearch, type Filters, type Hit } from "../lib/search.ts";
import { strings } from "../strings.ts";
import { CatalogProblem, EmptyCatalog } from "./CatalogProblem.tsx";
import { entryRoute } from "./EntryCard.tsx";
import { Highlight } from "./Highlight.tsx";
import { ArrowIcon, SearchIcon, TypeIcon } from "./Marks.tsx";
import { Badge } from "./ui/badge.tsx";
import { Button, ButtonLink } from "./ui/button.tsx";
import { Dialog } from "./ui/dialog.tsx";
import { EmptyState } from "./ui/empty-state.tsx";
import { ScrollArea } from "./ui/scroll-area.tsx";
import { Loading, Skeleton } from "./ui/skeleton.tsx";
import { TextField } from "./ui/text-field.tsx";
import "./QuickSearch.css";

const MOST_ENTRIES = 8;
/** After the screen is painted: with 500 entries the search index takes about 0.2 s to build. */
const PREPARE_AFTER_MS = 100;
const NO_FILTERS: Filters = { types: [], statuses: [], plugins: [], keywords: [] };

/** The search window of Cmd+K and Ctrl+K. */
export function QuickSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [returnFocus, setReturnFocus] = useState(true);
  const route = useRoute();
  const state = useCatalog();
  const entries = state.status === "ready" ? state.catalog.index.entries : null;

  // Builds the index ahead, so the first opening does not wait for it
  useEffect(() => {
    if (!entries) return;
    const timer = window.setTimeout(() => getSearch(entries), PREPARE_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [entries]);

  const close = () => {
    setReturnFocus(true);
    onClose();
  };
  /** A new screen takes the focus itself; on the same screen it goes back to where it was. */
  const closeFor = (target: Route) => {
    setReturnFocus(screenOf(target) === screenOf(route));
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      returnFocus={returnFocus}
      title={strings.quickSearch.title}
      description={strings.quickSearch.keysHint}
      closeLabel={strings.common.close}
      size="lg"
      placement="top"
    >
      <Panel onOpened={closeFor} />
    </Dialog>
  );
}

/** Address without the query: a change of the query is not a new screen. */
const screenOf = (route: Route) => href(route).split("?", 1)[0];

/** Mounted only while the window is open, so it always starts empty. */
function Panel({ onOpened }: { onOpened: (target: Route) => void }) {
  const state = useCatalog();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();
  const optionId = (index: number) => `${listId}-${index}`;

  const catalog = state.status === "ready" ? state.catalog : null;
  const hits = useMemo(() => (catalog ? getSearch(catalog.index.entries)(query, NO_FILTERS) : []), [catalog, query]);
  const shown = hits.slice(0, MOST_ENTRIES);

  useEffect(() => {
    list.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, [selected, hits]);

  const clear = () => {
    setQuery("");
    field.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || shown.length === 0) return;
    if (event.key === "ArrowDown") setSelected((selected + 1) % shown.length);
    else if (event.key === "ArrowUp") setSelected((selected - 1 + shown.length) % shown.length);
    else if (event.key === "Enter") {
      const target = entryRoute(shown[selected]!.entry);
      navigate(target);
      onOpened(target);
    } else return;
    event.preventDefault();
  };

  const allResults: Route = { screen: "search", search: { q: query.trim() } };

  return (
    <div className="quick-search">
      <TextField
        ref={field}
        size="lg"
        role="combobox"
        aria-label={strings.quickSearch.label}
        aria-autocomplete="list"
        aria-expanded={shown.length > 0}
        aria-controls={shown.length > 0 ? listId : undefined}
        aria-activedescendant={shown.length > 0 ? optionId(selected) : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder={strings.quickSearch.placeholder}
        prefix={<SearchIcon />}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setSelected(0);
        }}
        onKeyDown={onKeyDown}
      />
      <p className="sr-only" role="status">
        {catalog ? strings.quickSearch.resultsCount(hits.length) : ""}
      </p>
      {state.status === "loading" && <LoadingRows />}
      {(state.status === "error" || state.status === "updated") && <CatalogProblem state={state} titleAs="h2" bare />}
      {catalog?.index.entries.length === 0 && <EmptyCatalog bare />}
      {catalog && catalog.index.entries.length > 0 && shown.length === 0 && (
        <EmptyState
          titleAs="h2"
          bare
          icon={<SearchIcon />}
          title={strings.search.nothingFoundTitle}
          text={strings.search.nothingFound(query.trim())}
          action={<Button onClick={clear}>{strings.search.clearQuery}</Button>}
        />
      )}
      {catalog && shown.length > 0 && (
        <>
          <ScrollArea className="quick-search__scroll" maxHeight="min(50vh, 432px)">
            <div ref={list} id={listId} className="quick-search__list" role="listbox" aria-label={strings.quickSearch.results}>
              {shown.map((hit, i) => (
                <Option key={hit.entry.id} id={optionId(i)} catalog={catalog} hit={hit} selected={i === selected} onOpened={onOpened} />
              ))}
            </div>
          </ScrollArea>
          <div className="quick-search__all">
            <ButtonLink
              variant="ghost"
              iconRight={<ArrowIcon />}
              href={href(allResults)}
              onClick={(event) => {
                if (opensHere(event)) onOpened(allResults);
              }}
            >
              {strings.quickSearch.allResults}
            </ButtonLink>
          </div>
        </>
      )}
    </div>
  );
}

type OptionProps = { id: string; catalog: Catalog; hit: Hit; selected: boolean; onOpened: (target: Route) => void };

/** The keyboard focus stays in the text field; a click works like on any link. */
function Option({ id, catalog, hit: { entry, terms }, selected, onOpened }: OptionProps) {
  const target = entryRoute(entry);
  const plugin = catalog.pluginByName.get(entry.plugin);
  return (
    <a
      id={id}
      className="quick-search__option"
      role="option"
      aria-selected={selected}
      tabIndex={-1}
      href={href(target)}
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        if (opensHere(event)) onOpened(target);
      }}
    >
      <span className="quick-search__icon">
        <TypeIcon type={entry.type} />
      </span>
      <span className="quick-search__texts">
        <span className="quick-search__name">
          <Highlight text={entry.name} terms={terms} />
        </span>
        <span className="quick-search__about">
          {entry.type !== "plugin" && plugin && <span className="quick-search__plugin">{strings.card.partOf(plugin.name)}</span>}
          <span className="quick-search__description">
            <Highlight text={entry.description} terms={terms} />
          </span>
        </span>
      </span>
      <Badge>{strings.types[entry.type]}</Badge>
    </a>
  );
}

/** Not a click that opens a new tab or window. */
function opensHere(event: MouseEvent): boolean {
  return !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
}

function LoadingRows() {
  return (
    <Loading label={strings.common.loading} className="quick-search__list">
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="quick-search__option">
          <Skeleton width={32} height={32} radius={8} />
          <span className="quick-search__texts">
            <Skeleton line={22} width="35%" />
            <Skeleton line={20} width="80%" />
          </span>
        </div>
      ))}
    </Loading>
  );
}
