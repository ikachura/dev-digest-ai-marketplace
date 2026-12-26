import { useMemo, useRef, type MouseEvent } from "react";
import { renderMarkdown } from "../lib/markdown";
import type { Doc } from "../types";

interface MarkdownProps {
  doc: Doc;
  /** Unique on the page, because heading ids start with it. */
  docId: string;
  repoUrl: string;
  gitRef: string;
}

export function Markdown({ doc, docId, repoUrl, gitRef }: MarkdownProps) {
  const container = useRef<HTMLDivElement>(null);
  const html = useMemo(
    () => ({ __html: renderMarkdown(doc, { docId, repoUrl, gitRef }) }),
    [doc, docId, repoUrl, gitRef],
  );

  // The site keeps its screens in the "#" part of the address, so a link inside the document must not reach it.
  function handlePartLink(event: MouseEvent) {
    const link = (event.target as Element).closest('a[href^="#"]');
    if (!link) return;
    event.preventDefault();
    if (event.type !== "click") return;
    const id = link.getAttribute("href")!.slice(1);
    const heading = Array.from(container.current!.querySelectorAll<HTMLElement>("[id]")).find((el) => el.id === id);
    heading?.scrollIntoView({ block: "start" });
    heading?.focus({ preventScroll: true });
  }

  return (
    <div
      ref={container}
      className="prose"
      onClick={handlePartLink}
      onAuxClick={handlePartLink}
      dangerouslySetInnerHTML={html}
    />
  );
}
