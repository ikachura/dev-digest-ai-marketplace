export type Theme = "dark" | "light";

/** Has the site's own prefix because all github.io projects of one owner share the storage. public/theme-init.js uses it too. */
export const THEME_KEY = "dev-digest-ai-marketplace:theme";

function readStored(): string | null {
  try {
    return localStorage.getItem(THEME_KEY);
  } catch {
    return null;
  }
}

/** The theme on the page now. Dark on the first visit, whatever the system prefers. */
export function getTheme(): Theme {
  const current = document.documentElement.dataset.theme ?? readStored();
  return current === "light" ? "light" : "dark";
}

/** Shows the theme and remembers it; when it cannot be stored, it lasts until the page is reloaded. */
export function setTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage is blocked or full: the choice still holds on this page.
  }
}
