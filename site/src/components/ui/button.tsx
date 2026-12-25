/*
 * Copied from affectUI (MIT, © 2026 Florian Höller (adfects)): https://github.com/flohoeller/affectui
 * components/button-clean.tsx at commit d694347c069ecfa20e52105bb5a4a71d8ed1d2a6
 * Changed: all colours are theme tokens; the loading state, the width morph and the enter animations are gone;
 * a press changes the background instead of the scale; larger sizes, 44 px high below 640 px; new ButtonLink.
 */
import type { ComponentPropsWithRef, ReactNode, SyntheticEvent } from "react";

type Look = {
  /** primary: the accent fill, for the main action · secondary: raised, with an edge · ghost: text only · destructive: a light red fill */
  variant?: "primary" | "secondary" | "ghost" | "destructive";
  /** sm: 30 px · md: 36 px · lg: 42 px high; all 44 px in a narrow window */
  size?: "sm" | "md" | "lg";
  /** Icon before the label, e.g. an inline SVG. Without a label give the button an aria-label */
  icon?: ReactNode;
  /** Icon after the label */
  iconRight?: ReactNode;
};

export type ButtonProps = ComponentPropsWithRef<"button"> & Look;

export function Button({ variant, size, icon, iconRight, children, className, type = "button", ...rest }: ButtonProps) {
  return (
    <>
      <Styles />
      <button type={type} {...rest} {...look({ variant, size, icon, iconRight }, children, className)}>
        <Content icon={icon} iconRight={iconRight}>
          {children}
        </Content>
      </button>
    </>
  );
}

export type ButtonLinkProps = ComponentPropsWithRef<"a"> & Look & { href: string };

/** A link that looks like a button */
export function ButtonLink({ variant, size, icon, iconRight, children, className, ...rest }: ButtonLinkProps) {
  return (
    <>
      <Styles />
      <a {...rest} {...look({ variant, size, icon, iconRight }, children, className)}>
        <Content icon={icon} iconRight={iconRight}>
          {children}
        </Content>
      </a>
    </>
  );
}

/** React 19 hoists this into <head> once, no matter how many buttons render */
const Styles = () => (
  <style href="ui-button-clean" precedence="default">
    {css}
  </style>
);

// An empty string or false is no label – the icon stays centered
const hasLabel = (children: ReactNode) => children != null && children !== false && children !== "";

function look({ variant = "primary", size = "md", icon, iconRight }: Look, children: ReactNode, className?: string) {
  const iconOnly = !hasLabel(children) && Boolean(icon || iconRight);
  return {
    className: ["ui-buttonc", className].filter(Boolean).join(" "),
    "data-variant": variant,
    "data-size": size,
    "data-icon-only": iconOnly || undefined,
    "data-icon-left": (!iconOnly && Boolean(icon)) || undefined,
    "data-icon-right": (!iconOnly && Boolean(iconRight)) || undefined,
  };
}

function Content({ icon, iconRight, children }: Pick<Look, "icon" | "iconRight"> & { children?: ReactNode }) {
  return (
    <>
      {icon && (
        <span className="ui-buttonc__icon" aria-hidden="true" onErrorCapture={hideBroken}>
          {icon}
        </span>
      )}
      {hasLabel(children) && (
        <span className="ui-buttonc__label" dir="auto">
          {children}
        </span>
      )}
      {iconRight && (
        <span className="ui-buttonc__icon" aria-hidden="true" onErrorCapture={hideBroken}>
          {iconRight}
        </span>
      )}
    </>
  );
}

/** An icon image that fails to load leaves an empty slot instead of a broken-image glyph */
const hideBroken = (event: SyntheticEvent<HTMLElement>) => {
  if (event.target instanceof HTMLImageElement) event.target.style.visibility = "hidden";
};

/* ---------- Styles ---------- */

const css = /* css */ `
.ui-buttonc {
  --h: 36px;
  --px: 14px;
  --gap: 7px;
  --fs: 14px;
  --icon: 16px;

  position: relative;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: var(--gap);
  box-sizing: border-box;
  height: var(--h);
  max-width: 100%;
  min-width: 0;
  margin: 0;
  padding: 0 var(--px);
  border: 0;
  border-radius: var(--aui-radius);
  font-family: var(--aui-font);
  font-size: var(--fs);
  font-weight: 550;
  line-height: 20px;
  letter-spacing: 0;
  white-space: nowrap;
  text-decoration: none;
  cursor: pointer;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  -webkit-font-smoothing: antialiased;
  transition: background-color 140ms ease, color 140ms ease, box-shadow 140ms ease;
}
.ui-buttonc[data-size="sm"] { --h: 30px; --px: 11px; --gap: 6px; --fs: 13px; --icon: 15px; }
.ui-buttonc[data-size="lg"] { --h: 42px; --px: 18px; --gap: 8px; --fs: 15px; --icon: 18px; }
@media (max-width: 639.98px) {
  .ui-buttonc[data-size] { --h: 44px; }
}
/* An icon sits closer to the edge than the text, so both look evenly spaced */
.ui-buttonc[data-icon-left] { padding-left: calc(var(--px) - 2px); }
.ui-buttonc[data-icon-right] { padding-right: calc(var(--px) - 2px); }
.ui-buttonc[data-icon-only] { width: var(--h); padding: 0; }

.ui-buttonc[data-variant="primary"] { background: var(--aui-primary); color: var(--aui-on-primary); }
.ui-buttonc[data-variant="primary"]:hover:not(:disabled) { background: var(--site-accent-hover); }
.ui-buttonc[data-variant="primary"]:active:not(:disabled) { background: var(--site-accent-press); }

.ui-buttonc[data-variant="secondary"] { background: var(--aui-subtle); color: var(--aui-ink); box-shadow: inset 0 0 0 1px var(--aui-border); }
.ui-buttonc[data-variant="secondary"] .ui-buttonc__icon { color: var(--aui-muted); }
.ui-buttonc[data-variant="secondary"]:hover:not(:disabled) { background: var(--site-hover); box-shadow: inset 0 0 0 1px var(--aui-border-strong); }
.ui-buttonc[data-variant="secondary"]:active:not(:disabled) { background: var(--site-press); }

.ui-buttonc[data-variant="ghost"] { background: transparent; color: var(--aui-muted); }
.ui-buttonc[data-variant="ghost"]:hover:not(:disabled) { background: var(--site-hover); color: var(--aui-ink); }
.ui-buttonc[data-variant="ghost"]:active:not(:disabled) { background: var(--site-press); color: var(--aui-ink); }

.ui-buttonc[data-variant="destructive"] { background: var(--aui-danger-soft); color: var(--aui-danger); }
.ui-buttonc[data-variant="destructive"]:hover:not(:disabled) { box-shadow: inset 0 0 0 1px var(--aui-danger); }
.ui-buttonc[data-variant="destructive"]:active:not(:disabled) { box-shadow: inset 0 0 0 2px var(--aui-danger); }

.ui-buttonc:focus-visible { outline: 2px solid var(--aui-focus); outline-offset: 2px; border-radius: var(--aui-radius); }
.ui-buttonc:disabled { opacity: 0.45; cursor: default; }

.ui-buttonc__icon { display: grid; place-items: center; flex: none; width: var(--icon); height: var(--icon); overflow: hidden; transition: color 140ms ease; }
.ui-buttonc__icon > svg, .ui-buttonc__icon > img { display: block; width: 100%; height: 100%; object-fit: contain; }
/* A label too long for its parent ends in "…" */
.ui-buttonc__label { min-width: 0; overflow: hidden; text-overflow: ellipsis; }

@media (forced-colors: active) {
  .ui-buttonc { border: 1px solid ButtonText; }
}
@media (prefers-reduced-motion: reduce) {
  .ui-buttonc, .ui-buttonc__icon { transition: none; }
}
`;
