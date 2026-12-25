import { useState, type ReactNode } from "react";
import { QuickSearch } from "./QuickSearch.tsx";

/** First version: the top bar and the bottom of every screen come later. */
export function Shell({ children }: { children: ReactNode }) {
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  return (
    <>
      <main>{children}</main>
      <QuickSearch open={quickSearchOpen} onClose={() => setQuickSearchOpen(false)} />
    </>
  );
}
