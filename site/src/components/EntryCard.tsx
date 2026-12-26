import type { Catalog } from "../lib/catalog.tsx";
import { href, type Route } from "../lib/router.ts";
import { strings } from "../strings.ts";
import type { Entry } from "../types.ts";
import { CopyCommand } from "./CopyCommand.tsx";
import { Highlight } from "./Highlight.tsx";
import { Marks, TypeIcon } from "./Marks.tsx";
import { Card, CardFooter, CardHeader } from "./ui/card.tsx";
import { Loading, Skeleton } from "./ui/skeleton.tsx";
import "./EntryCard.css";

export function entryRoute(entry: Entry): Route {
  return entry.type === "plugin" ? { screen: "plugin", name: entry.name } : { screen: "artifact", id: entry.id };
}

const NO_TERMS: readonly string[] = [];

/** A list item for a `card-grid` list. The link in the title covers the card. */
export function EntryCard({ catalog, entry, terms = NO_TERMS }: { catalog: Catalog; entry: Entry; terms?: readonly string[] }) {
  // The build stops when a skill or agent has no plugin
  const plugin = catalog.pluginByName.get(entry.plugin)!;
  return (
    <Card as="li" interactive className="entry-card">
      <CardHeader
        icon={
          <span className="entry-card__type">
            <TypeIcon type={entry.type} />
          </span>
        }
        title={
          <a href={href(entryRoute(entry))}>
            <Highlight text={entry.name} terms={terms} />
          </a>
        }
        description={<Highlight text={entry.description} terms={terms} />}
      />
      <div className="entry-card__end">
        {entry.type !== "plugin" && <p className="entry-card__plugin">{strings.card.partOf(plugin.name)}</p>}
        <div className="entry-card__marks">
          <Marks type={entry.type} plugin={plugin} />
        </div>
        <CardFooter className="entry-card__foot">
          <span className="entry-card__installs">{strings.install.installs(plugin.name)}</span>
          <CopyCommand
            command={plugin.installCommand}
            label={strings.install.copy}
            copiedLabel={strings.install.copied}
            failedText={strings.install.copyFailed}
            size="sm"
          />
        </CardFooter>
      </div>
    </Card>
  );
}

/** Stands in for a grid of cards while the catalog loads. */
export function LoadingCards({ count }: { count: number }) {
  return (
    <Loading label={strings.common.loading} className="card-grid">
      {Array.from({ length: count }, (_, i) => (
        <Card key={i} className="entry-card">
          <CardHeader icon={<Skeleton width={36} height={36} radius={10} />} titleAs="p" title={<Skeleton line width="55%" height={14} />}>
            <Skeleton line={21} />
            <Skeleton line={21} width="75%" />
          </CardHeader>
          <div className="entry-card__end">
            <Skeleton line={22} width="60%" height={18} />
            <CardFooter className="entry-card__foot">
              <Skeleton width="35%" />
              <Skeleton className="entry-card__button" width={118} height={30} />
            </CardFooter>
          </div>
        </Card>
      ))}
    </Loading>
  );
}
