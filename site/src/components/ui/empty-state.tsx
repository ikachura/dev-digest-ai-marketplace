/*
 * Copied from affectUI (MIT, © 2026 Florian Höller (adfects)): https://github.com/flohoeller/affectui
 * components/empty-state-clean.tsx at commit d694347c069ecfa20e52105bb5a4a71d8ed1d2a6
 * Changed: all colours are theme tokens; the title is a heading (titleAs); 16 px text; icons are plain elements, not
 * icon-package objects; no "tall" variant.
 */
import type { ComponentPropsWithRef, ReactNode } from "react";

export type EmptyStateProps = Omit<ComponentPropsWithRef<"div">, "title"> & {
  /** What is empty, missing or wrong */
  title: ReactNode;
  /** h1 where it is the whole page, h2 inside a page that has its own h1 */
  titleAs: "h1" | "h2";
  /** One sentence on what happened or how to go on */
  text?: ReactNode;
  /** The one main action, a Button or ButtonLink */
  action?: ReactNode;
  /** An inline SVG for the tile. Defaults to a file; null shows no tile */
  icon?: ReactNode;
  /** Without the frame – for a page where it is the only content */
  bare?: boolean;
};

export function EmptyState({ title, titleAs: Title, text, action, icon = <FileIcon />, bare, className, ...rest }: EmptyStateProps) {
  return (
    <>
      {/* React 19 hoists this into <head> once, no matter how many render */}
      <style href="ui-empty-state-clean" precedence="default">
        {css}
      </style>
      <div className={["ui-estc", className].filter(Boolean).join(" ")} data-bare={bare || undefined} {...rest}>
        {icon != null && icon !== false && (
          <span className="ui-estc__icon" aria-hidden="true">
            {icon}
          </span>
        )}
        {/* A page heading may get the focus after navigation */}
        <Title className="ui-estc__title" tabIndex={Title === "h1" ? -1 : undefined}>
          {title}
        </Title>
        {text != null && text !== false && <p className="ui-estc__text">{text}</p>}
        {action != null && action !== false && <div className="ui-estc__action">{action}</div>}
      </div>
    </>
  );
}

/** The default glyph: a file – Hugeicons Free (MIT, © Hugeicons, hugeicons.com) */
function FileIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" focusable="false">
      <path d="M8 17H16" />
      <path d="M8 13H12" />
      <path d="M13 2.5V3C13 5.82843 13 7.24264 13.8787 8.12132C14.7574 9 16.1716 9 19 9H19.5M20 10.6569V14C20 17.7712 20 19.6569 18.8284 20.8284C17.6569 22 15.7712 22 12 22C8.22876 22 6.34315 22 5.17157 20.8284C4 19.6569 4 17.7712 4 14V9.45584C4 6.21082 4 4.58831 4.88607 3.48933C5.06508 3.26731 5.26731 3.06508 5.48933 2.88607C6.58831 2 8.21082 2 11.4558 2C12.1614 2 12.5141 2 12.8372 2.11401C12.9044 2.13772 12.9702 2.165 13.0345 2.19575C13.3436 2.34355 13.593 2.593 14.0919 3.09188L18.8284 7.82843C19.4065 8.40649 19.6955 8.69552 19.8478 9.06306C20 9.4306 20 9.83935 20 10.6569Z" />
    </svg>
  );
}

/* ---------- Styles ---------- */

const css = /* css */ `
.ui-estc {
  display: flex;
  flex-direction: column;
  align-items: center;
  box-sizing: border-box;
  min-width: 0;
  padding: 64px 24px 68px;
  border-radius: var(--aui-radius-lg);
  background: var(--aui-surface);
  box-shadow: var(--aui-shadow-card);
  font-family: var(--aui-font);
  font-size: 16px;
  line-height: 24px;
  text-align: center;
  -webkit-font-smoothing: antialiased;
}
.ui-estc[data-bare] { background: none; box-shadow: none; }
.ui-estc__icon { display: grid; place-items: center; flex: none; width: 52px; height: 52px; margin-bottom: 20px; border-radius: var(--aui-radius-lg); background: var(--aui-subtle); box-shadow: inset 0 0 0 1px var(--aui-border); color: var(--aui-muted); }
.ui-estc__icon > svg, .ui-estc__icon > img { display: block; width: 24px; height: 24px; }
.ui-estc__title { max-width: 100%; margin: 0; color: var(--aui-ink); overflow-wrap: anywhere; }
.ui-estc__text { max-width: 460px; margin: 10px 0 0; color: var(--aui-muted); text-wrap: balance; overflow-wrap: anywhere; }
.ui-estc__action { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; max-width: 100%; margin-top: 24px; }
@media (max-width: 639.98px) {
  .ui-estc { padding: 40px 18px 44px; }
}
`;
