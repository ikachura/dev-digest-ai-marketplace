/*
 * Copied from affectUI (MIT, © 2026 Florian Höller (adfects)): https://github.com/flohoeller/affectui
 * components/card-clean.tsx at commit d694347c069ecfa20e52105bb5a4a71d8ed1d2a6
 * Changed: all colours are theme tokens; title 16 px, description 14 px and at most three lines; the footer stays at the
 * bottom, so cards of one row line up; a pressed state; no "selected" state.
 */
import type { ComponentPropsWithRef, ReactNode } from "react";

export type CardProps = ComponentPropsWithRef<"div"> & {
  /** The element it renders as – section or article for a landmark-like card, li inside a list of cards */
  as?: "div" | "section" | "article" | "li";
  /** The whole card is a click target: the link in CardHeader's title covers it, other controls stay clickable on their own */
  interactive?: boolean;
};

export function Card({ as = "div", interactive, className, children, ...rest }: CardProps) {
  // All four elements take the same props here; "div" stands in for the types
  const Tag = as as "div";
  return (
    <>
      {/* React 19 hoists this into <head> once, no matter how many cards render */}
      <style href="ui-card-clean" precedence="default">
        {css}
      </style>
      <Tag className={["ui-crdc", className].filter(Boolean).join(" ")} data-interactive={interactive ? "" : undefined} {...rest}>
        {children}
      </Tag>
    </>
  );
}

export type CardHeaderProps = Omit<ComponentPropsWithRef<"div">, "title"> & {
  /** Text, or a link that makes the whole card clickable when the Card is interactive */
  title?: ReactNode;
  /** At most three lines are shown */
  description?: ReactNode;
  /** Something small at the start: an icon */
  icon?: ReactNode;
  /** Something at the end of the title line: a badge */
  action?: ReactNode;
  /** The title's element – pick the level that fits the page's outline */
  titleAs?: "h2" | "h3" | "h4" | "p";
};

export function CardHeader({ title, description, icon, action, titleAs: Title = "h3", className, children, ...rest }: CardHeaderProps) {
  const has = (n: ReactNode) => n != null && n !== false && n !== "";
  return (
    <div className={["ui-crdc__head", className].filter(Boolean).join(" ")} {...rest}>
      {has(icon) && <span className="ui-crdc__icon">{icon}</span>}
      <div className="ui-crdc__titles">
        {has(title) && <Title className="ui-crdc__title">{title}</Title>}
        {has(description) && <p className="ui-crdc__desc">{description}</p>}
        {children}
      </div>
      {has(action) && <div className="ui-crdc__action">{action}</div>}
    </div>
  );
}

export type CardContentProps = ComponentPropsWithRef<"div">;

export function CardContent({ className, ...rest }: CardContentProps) {
  return <div className={["ui-crdc__body", className].filter(Boolean).join(" ")} {...rest} />;
}

export type CardFooterProps = ComponentPropsWithRef<"div">;

/** A row at the bottom of the card: quiet text at the start, buttons at the end */
export function CardFooter({ className, ...rest }: CardFooterProps) {
  return <div className={["ui-crdc__foot", className].filter(Boolean).join(" ")} {...rest} />;
}

/* ---------- Styles ---------- */

const css = /* css */ `
.ui-crdc {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 14px;
  box-sizing: border-box;
  min-width: 0;
  margin: 0;
  padding: 20px;
  border-radius: var(--aui-radius-lg);
  background: var(--aui-surface);
  box-shadow: var(--aui-shadow-card);
  color: var(--aui-ink);
  font-family: var(--aui-font);
  font-size: 14px;
  line-height: 21px;
  text-align: start;
  list-style: none;
  -webkit-font-smoothing: antialiased;
  transition: box-shadow 160ms ease, background-color 160ms ease;
}
.ui-crdc *, .ui-crdc *::before, .ui-crdc *::after { box-sizing: border-box; }

.ui-crdc__head { display: flex; align-items: flex-start; gap: 12px; min-width: 0; }
.ui-crdc__icon { display: flex; flex: none; align-items: center; justify-content: center; min-width: 24px; min-height: 24px; color: var(--aui-muted); }
.ui-crdc__icon > svg { display: block; width: 18px; height: 18px; }
.ui-crdc__titles { display: grid; flex: 1; gap: 6px; min-width: 0; }
.ui-crdc__title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; letter-spacing: -0.006em; color: var(--aui-ink); text-wrap: wrap; overflow-wrap: anywhere; }
.ui-crdc__desc {
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  font-size: 14px;
  line-height: 21px;
  color: var(--aui-muted);
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
}
.ui-crdc__action { display: flex; flex: none; align-items: center; gap: 4px; min-height: 24px; }

.ui-crdc__body { min-width: 0; overflow-wrap: anywhere; }
.ui-crdc__foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; min-width: 0; min-height: 30px; margin-top: auto; font-size: 13px; line-height: 18px; color: var(--aui-muted); }

/* Interactive: the title's link reads like the title and stretches over the whole card */
.ui-crdc[data-interactive] { cursor: pointer; }
.ui-crdc[data-interactive] .ui-crdc__title a { color: inherit; text-decoration: none; -webkit-tap-highlight-color: transparent; }
.ui-crdc[data-interactive] .ui-crdc__title a::after { content: ""; position: absolute; inset: 0; z-index: 0; border-radius: var(--aui-radius-lg); }
/* Other controls in the card stay clickable above the stretched title */
.ui-crdc[data-interactive] :is(a, button, input, select, textarea, label, summary, [tabindex]):not(.ui-crdc__title *) { position: relative; z-index: 1; }
@media (hover: hover) {
  .ui-crdc[data-interactive]:hover { box-shadow: var(--site-shadow-card-hover); }
}
.ui-crdc[data-interactive]:has(.ui-crdc__title a:active) { background: var(--aui-subtle); box-shadow: var(--aui-shadow-card); }
/* The outline goes around the whole card, not the title text */
.ui-crdc[data-interactive] .ui-crdc__title a:focus-visible { outline: none; }
.ui-crdc[data-interactive] .ui-crdc__title a:focus-visible::after { outline: 2px solid var(--aui-focus); outline-offset: 2px; }

@media (prefers-reduced-motion: reduce) {
  .ui-crdc { transition: none; }
}
/* Windows high contrast: shadows are dropped – a border keeps the card's edge */
@media (forced-colors: active) {
  .ui-crdc { border: 1px solid CanvasText; }
}
`;
