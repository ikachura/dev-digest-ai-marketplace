import type { CatalogProblemState } from "../lib/catalog.tsx";
import { strings } from "../strings.ts";
import { Icon } from "./Marks.tsx";
import { Button, ButtonLink } from "./ui/button.tsx";
import { EmptyState } from "./ui/empty-state.tsx";

/** Stands in place of a page (or, with titleAs="h2" and bare, of the quick search results) when the catalog failed to load or belongs to another build. */
export function CatalogProblem({ state, titleAs = "h1", bare }: { state: CatalogProblemState; titleAs?: "h1" | "h2"; bare?: boolean }) {
  const updated = state.status === "updated";
  return (
    <section role="alert">
      <EmptyState
        titleAs={titleAs}
        bare={bare}
        icon={updated ? <UpdatedIcon /> : <ErrorIcon />}
        title={updated ? strings.problem.updatedTitle : strings.problem.errorTitle}
        text={updated ? strings.problem.updatedText : strings.problem.errorText}
        action={
          <Button onClick={updated ? state.reload : state.retry}>
            {updated ? strings.common.reload : strings.common.retry}
          </Button>
        }
      />
    </section>
  );
}

/** Stands in place of the cards while no plugin is published. */
export function EmptyCatalog({ bare }: { bare?: boolean }) {
  return (
    <EmptyState
      titleAs="h2"
      bare={bare}
      title={strings.empty.title}
      text={strings.empty.text}
      action={
        <ButtonLink href={strings.links.contributing} target="_blank" rel="noopener noreferrer">
          {strings.empty.action}
          <span className="sr-only"> {strings.common.opensInNewTab}</span>
        </ButtonLink>
      }
    />
  );
}

function ErrorIcon() {
  return (
    <Icon>
      <path d="M12 4 21 19.5H3Z" />
      <path d="M12 10v4.5M12 17v.01" />
    </Icon>
  );
}

function UpdatedIcon() {
  return (
    <Icon>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9" />
      <path d="M19.5 4.5V9H15" />
    </Icon>
  );
}
