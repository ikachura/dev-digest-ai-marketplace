import { useMemo } from "react";
import type { CatalogIndex, Doc } from "../types.ts";
import { strings } from "../strings.ts";
import { NotProvided } from "./Facts.tsx";
import { Markdown } from "./Markdown.tsx";
import { Button } from "./ui/button.tsx";
import { EmptyState } from "./ui/empty-state.tsx";
import { Skeleton } from "./ui/skeleton.tsx";

export type DocSectionProps = {
  title: string;
  /** "loading" while the text is on its way; null when the repository has no such file */
  doc: Doc | null | "loading";
  docId: string;
  index: CatalogIndex;
};

/** A first heading that only repeats the title of the section is left out. */
function withoutRepeatedTitle(doc: Doc, title: string): Doc {
  const heading = /^\s*#[ \t]+([^\r\n]*?)[ \t]*(?:\r?\n|$)/.exec(doc.markdown);
  if (heading?.[1]?.toLowerCase() !== title.toLowerCase()) return doc;
  return { ...doc, markdown: doc.markdown.slice(heading[0].length) };
}

export function DocSection({ title, doc, docId, index }: DocSectionProps) {
  const shown = useMemo(() => (doc && doc !== "loading" ? withoutRepeatedTitle(doc, title) : null), [doc, title]);
  return (
    <section className="doc-section">
      <h2 className="doc-section__title">{title}</h2>
      <div className="doc-section__body">
        {doc === "loading" ? (
          <div className="doc-section__skeleton" role="status" aria-busy="true" aria-label={strings.common.loading}>
            <Skeleton line width="45%" />
            <Skeleton line width="100%" />
            <Skeleton line width="92%" />
            <Skeleton line width="70%" />
          </div>
        ) : shown ? (
          <Markdown doc={shown} docId={docId} repoUrl={index.repoUrl} gitRef={index.commit.sha} />
        ) : (
          <p>
            <NotProvided />
          </p>
        )}
      </div>
    </section>
  );
}

/** In place of the texts when they could not be loaded. */
export function DocError({ retry }: { retry: () => void }) {
  return (
    <div role="alert">
      <EmptyState
        titleAs="h2"
        title={strings.entry.textErrorTitle}
        text={strings.entry.textError}
        action={<Button onClick={retry}>{strings.common.retry}</Button>}
      />
    </div>
  );
}
