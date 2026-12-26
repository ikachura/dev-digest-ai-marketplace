import { useState } from "react";
import { Markdown } from "../components/Markdown.tsx";
import { Button, ButtonLink } from "../components/ui/button.tsx";
import { Card, CardContent, CardHeader } from "../components/ui/card.tsx";
import { EmptyState } from "../components/ui/empty-state.tsx";
import { Loading, Skeleton } from "../components/ui/skeleton.tsx";
import { VersionMark } from "../components/VersionMark.tsx";
import type { Catalog } from "../lib/catalog.tsx";
import { href } from "../lib/router.ts";
import { strings } from "../strings.ts";
import "./WhatsNewPage.css";

const text = strings.whatsNew;
const PAGE = 50;

/** `catalog` is null while it loads. */
export function WhatsNewPage({ catalog }: { catalog: Catalog | null }) {
  return (
    <div className="content whats-new">
      <div className="whats-new__intro">
        <h1>{text.title}</h1>
        <p className="lead">{text.intro}</p>
      </div>
      {catalog ? (
        <ReleaseList catalog={catalog} />
      ) : (
        <Loading label={strings.common.loading} className="whats-new__list">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={160} radius="var(--aui-radius-lg)" />
          ))}
        </Loading>
      )}
    </div>
  );
}

function ReleaseList({ catalog }: { catalog: Catalog }) {
  const [shown, setShown] = useState(PAGE);
  const { items } = catalog.releases;
  if (!items.length) {
    return (
      <EmptyState
        titleAs="h2"
        title={text.empty}
        text={text.emptyText}
        action={<ButtonLink href={href({ screen: "search" })}>{strings.common.openSearch}</ButtonLink>}
      />
    );
  }
  return (
    <>
      <ol className="whats-new__list">
        {items.slice(0, shown).map((release, i) => (
          <Card as="li" key={`${release.plugin}@${release.version}@${i}`}>
            <CardHeader
              titleAs="h2"
              title={
                catalog.pluginByName.has(release.plugin) ? (
                  <a className="action-link mono" href={href({ screen: "plugin", name: release.plugin })}>
                    {release.plugin}
                  </a>
                ) : (
                  release.plugin
                )
              }
            >
              <div className="whats-new__meta">
                <VersionMark version={release.version} tagged={release.tagged} notTaggedLabel={strings.common.notTaggedYet} />
                {release.date ? (
                  <time className="muted" dateTime={release.date}>
                    {release.date}
                  </time>
                ) : (
                  <span className="muted">{text.noDate}</span>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {release.markdown.trim() ? (
                <Markdown
                  doc={{ path: release.path, markdown: release.markdown }}
                  docId={`release-${i}`}
                  repoUrl={catalog.index.repoUrl}
                  gitRef={catalog.index.commit.sha}
                />
              ) : (
                <p className="muted">{text.noText}</p>
              )}
            </CardContent>
          </Card>
        ))}
      </ol>
      {items.length > shown && (
        <div>
          <Button variant="secondary" onClick={() => setShown(shown + PAGE)}>
            {strings.common.showMore}
          </Button>
        </div>
      )}
    </>
  );
}
