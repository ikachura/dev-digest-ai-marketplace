import { useEffect, useRef } from "react";
import { CatalogProblem } from "./components/CatalogProblem.tsx";
import { Shell } from "./components/Shell.tsx";
import { CatalogProvider, useCatalog, type Catalog, type CatalogState } from "./lib/catalog.tsx";
import { href, useRoute, visitStep, type Route } from "./lib/router.ts";
import { ArtifactPage } from "./pages/ArtifactPage.tsx";
import { GettingStartedPage } from "./pages/GettingStartedPage.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { NotFoundPage } from "./pages/NotFoundPage.tsx";
import { PluginPage } from "./pages/PluginPage.tsx";
import { SearchPage } from "./pages/SearchPage.tsx";
import { WhatsNewPage } from "./pages/WhatsNewPage.tsx";
import { strings } from "./strings.ts";

export function App() {
  return (
    <CatalogProvider>
      <Site />
    </CatalogProvider>
  );
}

function Site() {
  const state = useCatalog();
  const route = resolveRoute(useRoute(), state);
  useScreenChange(route);

  return (
    <Shell>
      {state.status === "error" || state.status === "updated" ? (
        <CatalogProblem state={state} />
      ) : (
        <Page route={route} catalog={state.status === "ready" ? state.catalog : null} />
      )}
    </Shell>
  );
}

function Page({ route, catalog }: { route: Route; catalog: Catalog | null }) {
  switch (route.screen) {
    case "home":
      return <HomePage catalog={catalog} />;
    case "search":
      return <SearchPage catalog={catalog} />;
    case "plugin": {
      const entry = catalog?.pluginByName.get(route.name);
      return catalog && entry ? (
        <PluginPage key={entry.id} catalog={catalog} entry={entry} />
      ) : (
        <PluginPage catalog={null} entry={null} />
      );
    }
    case "artifact": {
      const entry = catalog?.byId.get(route.id);
      return catalog && entry && entry.type !== "plugin" ? (
        <ArtifactPage key={entry.id} catalog={catalog} entry={entry} />
      ) : (
        <ArtifactPage catalog={null} entry={null} />
      );
    }
    case "whats-new":
      return <WhatsNewPage catalog={catalog} />;
    case "getting-started":
      return <GettingStartedPage />;
    case "not-found":
      return <NotFoundPage />;
  }
}

/** An address of an entry that the loaded catalog does not have is "not found". */
function resolveRoute(route: Route, state: CatalogState): Route {
  if (state.status !== "ready") return route;
  const { byId, pluginByName } = state.catalog;
  if (route.screen === "plugin" && !pluginByName.has(route.name)) return { screen: "not-found" };
  if (route.screen === "artifact") {
    const entry = byId.get(route.id);
    if (!entry || entry.type === "plugin") return { screen: "not-found" };
  }
  return route;
}

function screenName(route: Route): string {
  switch (route.screen) {
    case "plugin":
      return route.name;
    case "artifact":
      return route.id.split(":").slice(1).join(":");
    default:
      return strings.screenTitles[route.screen];
  }
}

/** Sets the title and, after a change of the screen, moves the focus and the scroll position. */
function useScreenChange(route: Route): void {
  const title = strings.documentTitle(screenName(route));
  useEffect(() => {
    document.title = title;
  }, [title]);

  const screen = href(route); // without the query, so typing in search is not a new screen
  const previous = useRef<string | null>(null);
  useEffect(() => {
    if (previous.current === screen) return;
    const firstScreen = previous.current === null;
    previous.current = screen;
    const cameBack = visitStep();
    if (firstScreen) return; // the browser handles a page load itself

    const heading = document.querySelector("h1");
    if (heading) {
      if (!heading.hasAttribute("tabindex")) heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    if (!cameBack) window.scrollTo(0, 0);
  }, [screen]);
}
