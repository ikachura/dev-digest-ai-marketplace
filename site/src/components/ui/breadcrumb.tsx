/*
 * Copied from affectUI (MIT, © 2026 Florian Höller (adfects)): https://github.com/flohoeller/affectui
 * components/breadcrumb-clean.tsx at commit d694347c069ecfa20e52105bb5a4a71d8ed1d2a6
 * Changed: all colours are theme tokens; labels and the trail wrap instead of being cut or folded into a menu; no enter
 * animation; links are at least 28 px high; the accessible name is required; only links, no buttons.
 */
import { Fragment, type ComponentPropsWithRef } from "react";

export type BreadcrumbItem = {
  label: string;
  /** Makes the crumb a link. The last crumb is the current page and never a link */
  href?: string;
};

export type BreadcrumbProps = Omit<ComponentPropsWithRef<"nav">, "children" | "aria-label"> & {
  /** From the top down; the last one is the page you are on */
  items: BreadcrumbItem[];
  /** The name of the navigation for screen readers */
  "aria-label": string;
};

export function Breadcrumb({ items, className, ...rest }: BreadcrumbProps) {
  if (items.length === 0) return null;
  return (
    <nav {...rest} className={["ui-bcrc", className].filter(Boolean).join(" ")}>
      {/* React 19 hoists this into <head> once, no matter how many breadcrumbs render */}
      <style href="ui-breadcrumb-clean" precedence="default">
        {css}
      </style>
      <ol className="ui-bcrc__list">
        {items.map((item, i) => {
          const current = i === items.length - 1;
          return (
            <Fragment key={`${i}-${item.label}`}>
              {i > 0 && (
                <li className="ui-bcrc__sep" role="presentation" aria-hidden="true">
                  <ChevronIcon />
                </li>
              )}
              <li className="ui-bcrc__item">
                {!current && item.href ? (
                  <a className="ui-bcrc__link" href={item.href} dir="auto">
                    {item.label}
                  </a>
                ) : (
                  <span className={current ? "ui-bcrc__current" : undefined} aria-current={current ? "page" : undefined} dir="auto">
                    {item.label}
                  </span>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}

/* Icon: Hugeicons Free (MIT, © Hugeicons, hugeicons.com) */
function ChevronIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" focusable="false">
      <path d="M9 6s6 4.42 6 6-6 6-6 6" />
    </svg>
  );
}

/* ---------- Styles ---------- */

const css = /* css */ `
.ui-bcrc { display: block; min-width: 0; font-family: var(--aui-font); font-size: 14px; line-height: 20px; color: var(--aui-muted); -webkit-font-smoothing: antialiased; }
.ui-bcrc__list { display: flex; flex-wrap: wrap; align-items: center; gap: 0 4px; min-width: 0; margin: 0; padding: 0; list-style: none; }
.ui-bcrc__item { min-width: 0; max-width: 100%; overflow-wrap: anywhere; }
.ui-bcrc__sep { display: grid; flex: none; place-items: center; width: 16px; height: 28px; user-select: none; }
.ui-bcrc__sep > svg { display: block; width: 14px; height: 14px; }
.ui-bcrc__link { display: inline-block; padding: 4px 0; border-radius: var(--aui-radius-sm); color: var(--site-accent); text-decoration: none; transition: color 120ms ease; -webkit-tap-highlight-color: transparent; }
.ui-bcrc__link:hover { color: var(--site-accent-hover); text-decoration: underline; }
.ui-bcrc__link:active { color: var(--site-accent-press); text-decoration: underline; }
.ui-bcrc__link:focus-visible { outline: 2px solid var(--aui-focus); outline-offset: 2px; }
.ui-bcrc__current { font-weight: 550; color: var(--aui-ink); }
@media (max-width: 639.98px) {
  .ui-bcrc__link { padding: 12px 0; }
}
@media (prefers-reduced-motion: reduce) {
  .ui-bcrc__link { transition: none; }
}
`;
