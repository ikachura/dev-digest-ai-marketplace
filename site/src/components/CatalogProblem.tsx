import type { CatalogProblemState } from "../lib/catalog.tsx";
import { strings } from "../strings.ts";

/** Stands in place of a page when the catalog failed to load or belongs to another build. */
export function CatalogProblem({ state }: { state: CatalogProblemState }) {
  const updated = state.status === "updated";
  return (
    <section role="alert">
      <h1>{updated ? strings.problem.updatedTitle : strings.problem.errorTitle}</h1>
      <p>{updated ? strings.problem.updatedText : strings.problem.errorText}</p>
      <button type="button" onClick={updated ? state.reload : state.retry}>
        {updated ? strings.common.reload : strings.common.retry}
      </button>
    </section>
  );
}
