import type { Catalog } from "../lib/catalog.tsx";
import { strings } from "../strings.ts";

/** First version. `catalog` is null while it loads. */
export function HomePage(_props: { catalog: Catalog | null }) {
  return <h1>{strings.home.title}</h1>;
}
