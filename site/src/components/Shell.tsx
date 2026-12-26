import { useEffect, useRef, useState, type ReactNode } from "react";
import { commitUrl, useCatalog } from "../lib/catalog.tsx";
import { href, useRoute, type Route } from "../lib/router.ts";
import { getTheme, setTheme, type Theme } from "../lib/theme.ts";
import { strings } from "../strings.ts";
import { Icon, SearchIcon } from "./Marks.tsx";
import { QuickSearch } from "./QuickSearch.tsx";
import { Button } from "./ui/button.tsx";
import { Kbd } from "./ui/kbd.tsx";
import { SegmentedControl, type SegmentOption } from "./ui/segmented-control.tsx";
import "./Shell.css";

type ScreenName = "search" | "whats-new" | "getting-started";

const NAVIGATION: { screen: ScreenName; label: string }[] = [
  { screen: "search", label: strings.shell.search },
  { screen: "whats-new", label: strings.shell.whatsNew },
  { screen: "getting-started", label: strings.shell.gettingStarted },
];

const THEMES: SegmentOption<Theme>[] = [
  { value: "dark", icon: <MoonIcon />, ariaLabel: strings.shell.themeDark },
  { value: "light", icon: <SunIcon />, ariaLabel: strings.shell.themeLight },
];

/** The top bar and the bottom of every screen. `main` already has the width and the side space of the page content. */
export function Shell({ children }: { children: ReactNode }) {
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isQuickSearchKey(event)) return;
      event.preventDefault(); // the browser's own Ctrl+K
      setQuickSearchOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="shell">
      {/* A button, because a link to "#main" would change the screen address */}
      <button type="button" className="shell__skip" onClick={() => main.current?.focus()}>
        {strings.common.skipToContent}
      </button>
      <TopBar onQuickSearch={() => setQuickSearchOpen(true)} />
      <main ref={main} className="shell__main content" tabIndex={-1}>
        {children}
      </main>
      <Bottom />
      <QuickSearch open={quickSearchOpen} onClose={() => setQuickSearchOpen(false)} />
    </div>
  );
}

/** Cmd+K or Ctrl+K. `code` finds the same key when the keyboard layout is not Latin. */
function isQuickSearchKey(event: KeyboardEvent): boolean {
  const modifier = event.metaKey || event.ctrlKey;
  return modifier && !event.altKey && !event.shiftKey && (event.key.toLowerCase() === "k" || event.code === "KeyK");
}

function TopBar({ onQuickSearch }: { onQuickSearch: () => void }) {
  const { screen } = useRoute();
  const current = (name: Route["screen"]) => (screen === name ? "page" : undefined);
  return (
    <header className="shell__top">
      <div className="shell__bar content">
        <a className="shell__name" href={href({ screen: "home" })} aria-current={current("home")}>
          {strings.site.name}
        </a>
        <nav className="shell__nav" aria-label={strings.shell.navigation}>
          <ul>
            {NAVIGATION.map((item) => (
              <li key={item.screen}>
                <a href={href({ screen: item.screen })} aria-current={current(item.screen)}>
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <Button className="shell__quick" variant="secondary" icon={<SearchIcon />} iconRight={<Kbd keys={["mod", "K"]} />} aria-haspopup="dialog" onClick={onQuickSearch}>
          {strings.shell.quickSearch}
        </Button>
        <ThemeSwitch />
      </div>
    </header>
  );
}

function ThemeSwitch() {
  const [theme, setShown] = useState(getTheme);
  const change = (next: Theme) => {
    setTheme(next);
    setShown(next);
  };
  return <SegmentedControl className="shell__theme" aria-label={strings.shell.theme} options={THEMES} value={theme} onChange={change} />;
}

function Bottom() {
  const state = useCatalog();
  const index = state.status === "ready" ? state.catalog.index : null;
  return (
    <footer className="shell__bottom">
      <div className="shell__facts content">
        <ExternalLink href={strings.links.repository}>{strings.shell.repository}</ExternalLink>
        {index && (
          <>
            {index.commit.local ? (
              <span>{strings.shell.localBuild}</span>
            ) : (
              <ExternalLink href={commitUrl(index)}>
                <span className="mono">{strings.shell.commit(index.commit.short)}</span>
              </ExternalLink>
            )}
            <time dateTime={index.builtAt}>{strings.shell.built(index.builtAt)}</time>
          </>
        )}
        <a className="action-link shell__licences" href={strings.links.licences}>
          {strings.shell.licences}
        </a>
      </div>
    </footer>
  );
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="action-link" href={href} target="_blank" rel="noopener noreferrer">
      <span>
        {children}
        <span className="sr-only"> {strings.common.opensInNewTab}</span>
      </span>
    </a>
  );
}

function MoonIcon() {
  return (
    <Icon>
      <path d="M20 14.2A8.2 8.2 0 0 1 9.8 4a8.2 8.2 0 1 0 10.2 10.2Z" />
    </Icon>
  );
}

function SunIcon() {
  return (
    <Icon>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1" />
    </Icon>
  );
}
