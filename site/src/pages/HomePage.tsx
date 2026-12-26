import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { EmptyCatalog } from "../components/CatalogProblem.tsx";
import { EntryCard, LoadingCards } from "../components/EntryCard.tsx";
import { ArrowIcon, SearchIcon, TypeIcon } from "../components/Marks.tsx";
import { Button, ButtonLink } from "../components/ui/button.tsx";
import { Skeleton } from "../components/ui/skeleton.tsx";
import { TextField } from "../components/ui/text-field.tsx";
import { VersionMark } from "../components/VersionMark.tsx";
import type { Catalog } from "../lib/catalog.tsx";
import { renderMarkdown } from "../lib/markdown.ts";
import { href, navigate, type Route } from "../lib/router.ts";
import { strings } from "../strings.ts";
import type { EntryType, PluginEntry, Release, Stats } from "../types.ts";
import "./HomePage.css";

const PLUGINS_SHOWN = 6;
const RELEASES_SHOWN = 3;
const ALL_PLUGINS: Route = { screen: "search", search: { types: ["plugin"] } };

/** `catalog` is null while it loads. */
export function HomePage({ catalog }: { catalog: Catalog | null }) {
  return (
    <div className="home">
      <section className="home__hero">
        <h1>{strings.home.title}</h1>
        <p className="lead">{strings.home.intro}</p>
        <SearchForm />
        <Statistics stats={catalog?.stats ?? null} />
      </section>
      {catalog?.stats.plugins === 0 ? <EmptyCatalog /> : <Plugins catalog={catalog} />}
      {/* Its place depends on the number of cards, so the heading waits for them instead of moving */}
      {catalog && catalog.releases.items.length > 0 && <WhatsNew catalog={catalog} />}
    </div>
  );
}

function SearchForm() {
  const [query, setQuery] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    navigate({ screen: "search", search: { q: query.trim() } });
  };
  return (
    <form className="home__search" role="search" onSubmit={submit}>
      <TextField
        className="home__field"
        size="lg"
        aria-label={strings.home.searchLabel}
        placeholder={strings.home.searchPlaceholder}
        prefix={<SearchIcon />}
        enterKeyHint="search"
        autoComplete="off"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <Button className="home__submit" type="submit" size="lg">
        {strings.home.searchButton}
      </Button>
    </form>
  );
}

const STATISTICS: { type: EntryType; key: Exclude<keyof Stats, "buildId"> }[] = [
  { type: "plugin", key: "plugins" },
  { type: "skill", key: "skills" },
  { type: "agent", key: "agents" },
];

function Statistics({ stats }: { stats: Stats | null }) {
  return (
    <section className="home__statistics" aria-labelledby="home-statistics">
      <h2 id="home-statistics" className="sr-only">
        {strings.home.statistics}
      </h2>
      <ul aria-busy={stats ? undefined : true}>
        {STATISTICS.map(({ type, key }) => (
          <li key={type}>
            <a className="home__statistic" href={href({ screen: "search", search: { types: [type] } })}>
              <TypeIcon type={type} />
              {stats ? <span className="home__number">{stats[key]}</span> : <Skeleton className="home__number" line width={28} height={20} />}{" "}
              <span>{strings.home.statisticLabel(type, stats?.[key] ?? 0)}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SectionHead({ id, title, link }: { id: string; title: string; link: ReactNode }) {
  return (
    <div className="home__head">
      <h2 id={id}>{title}</h2>
      {link}
    </div>
  );
}

function MoreLink({ to, children }: { to: Route; children: string }) {
  return (
    <ButtonLink variant="ghost" iconRight={<ArrowIcon />} href={href(to)}>
      {children}
    </ButtonLink>
  );
}

function Plugins({ catalog }: { catalog: Catalog | null }) {
  const plugins = useMemo(() => (catalog ? firstPlugins(catalog) : []), [catalog]);
  return (
    <section aria-labelledby="home-plugins">
      <SectionHead id="home-plugins" title={strings.home.plugins} link={<MoreLink to={ALL_PLUGINS}>{strings.home.allPlugins}</MoreLink>} />
      {catalog ? (
        <ul className="card-grid">
          {plugins.map((plugin) => (
            <EntryCard key={plugin.id} catalog={catalog} entry={plugin} />
          ))}
        </ul>
      ) : (
        <LoadingCards count={PLUGINS_SHOWN} />
      )}
    </section>
  );
}

function firstPlugins(catalog: Catalog): PluginEntry[] {
  const byName = [...catalog.pluginByName.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
  return byName.slice(0, PLUGINS_SHOWN);
}

function WhatsNew({ catalog }: { catalog: Catalog }) {
  const { index, releases } = catalog;
  return (
    <section aria-labelledby="home-releases">
      <SectionHead id="home-releases" title={strings.home.whatsNew} link={<MoreLink to={{ screen: "whats-new" }}>{strings.home.allReleases}</MoreLink>} />
      <ol className="home__releases">
        {releases.items.slice(0, RELEASES_SHOWN).map((release) => (
          <li key={`${release.plugin}@${release.version}`} className="home__release">
            <div className="home__release-facts">
              <h3>
                <a className="action-link" href={href({ screen: "plugin", name: release.plugin })}>
                  {release.plugin}
                </a>
              </h3>
              <VersionMark version={release.version} tagged={release.tagged} notTaggedLabel={strings.common.notTaggedYet} />
              {release.date ? <time dateTime={release.date}>{release.date}</time> : <span>{strings.whatsNew.noDate}</span>}
            </div>
            <p className="home__release-text">{plainText(release, index.repoUrl, index.commit.sha) || strings.whatsNew.noText}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The notes without markup, for a short preview; What's new shows them in full. */
function plainText(release: Release, repoUrl: string, gitRef: string): string {
  const html = renderMarkdown({ path: release.path, markdown: release.markdown }, { docId: "preview", repoUrl, gitRef });
  const page = new DOMParser().parseFromString(html, "text/html");
  return (page.body.textContent ?? "").replace(/\s+/g, " ").trim();
}
