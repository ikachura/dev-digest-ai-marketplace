import { Fragment, type ReactNode } from "react";
import { strings } from "../strings.ts";
import { Separator } from "./ui/separator.tsx";

/** A link that leaves the site. */
export function ExternalLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <span className="sr-only"> {strings.common.opensInNewTab}</span>
    </a>
  );
}

/** The place of a value that the repository does not give. */
export function NotProvided() {
  return <span className="muted">{strings.common.notProvided}</span>;
}

export type Fact = { label: string; value: ReactNode };

export function FactList({ facts }: { facts: Fact[] }) {
  return (
    <dl className="facts">
      {facts.map((fact) => (
        <div className="facts__item" key={fact.label}>
          <dt>{fact.label}</dt>
          <dd>{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export type PanelGroup = { title: string; content: ReactNode };

/** The side column of an entry page: groups of facts with a line between them. */
export function Panel({ groups }: { groups: PanelGroup[] }) {
  return (
    <aside className="panel">
      {groups.map((group, i) => (
        <Fragment key={group.title}>
          {i > 0 && <Separator />}
          <section className="panel__group">
            <h2 className="panel__title">{group.title}</h2>
            {group.content}
          </section>
        </Fragment>
      ))}
    </aside>
  );
}
