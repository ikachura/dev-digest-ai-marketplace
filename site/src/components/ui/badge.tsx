/*
 * Copied from affectUI (MIT, © 2026 Florian Höller (adfects)): https://github.com/flohoeller/affectui
 * components/badge-clean.tsx at commit d694347c069ecfa20e52105bb5a4a71d8ed1d2a6
 * Changed: all colours are theme tokens; one size with 12 px text; no live dot, count or purple tone; long text wraps instead
 * of being cut; icons are plain elements, not icon-package objects.
 */
import type { ComponentPropsWithRef, ReactNode } from "react";

export type BadgeProps = ComponentPropsWithRef<"span"> & {
  /** neutral: gray, the default · info: cyan · success: green · warning: amber · danger: red */
  tone?: "neutral" | "info" | "success" | "warning" | "danger";
  /** A small dot in the tone's color before the text */
  dot?: boolean;
  /** An icon before the text: an inline SVG */
  icon?: ReactNode;
};

/** The meaning is always in the text; the colour, dot and icon only support it */
export function Badge({ tone = "neutral", dot, icon, className, children, ...rest }: BadgeProps) {
  return (
    <>
      {/* React 19 hoists this into <head> once, no matter how many badges render */}
      <style href="ui-badge-clean" precedence="default">
        {css}
      </style>
      <span className={["ui-bdgc", className].filter(Boolean).join(" ")} data-tone={tone} {...rest}>
        {dot ? (
          <span className="ui-bdgc__dot" aria-hidden="true" />
        ) : icon != null && icon !== false ? (
          <span className="ui-bdgc__icon" aria-hidden="true">
            {icon}
          </span>
        ) : null}
        <span className="ui-bdgc__label">{children}</span>
      </span>
    </>
  );
}

/* ---------- Styles ---------- */

const css = /* css */ `
.ui-bdgc {
  --bg: var(--aui-subtle);
  --fg: var(--aui-muted);
  display: inline-flex;
  flex: 0 1 auto;
  align-items: center;
  gap: 5px;
  box-sizing: border-box;
  min-width: 0;
  max-width: 100%;
  min-height: 22px;
  padding: 3px 8px;
  border-radius: var(--aui-radius-sm);
  background: var(--bg);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--fg) 20%, transparent);
  color: var(--fg);
  font-family: var(--aui-font);
  font-size: 12px;
  font-weight: 550;
  line-height: 16px;
  vertical-align: middle;
  font-variant-numeric: tabular-nums;
  -webkit-font-smoothing: antialiased;
}
.ui-bdgc[data-tone="info"] { --bg: var(--aui-info-soft); --fg: var(--aui-info); }
.ui-bdgc[data-tone="success"] { --bg: var(--aui-success-soft); --fg: var(--aui-success); }
.ui-bdgc[data-tone="warning"] { --bg: var(--aui-warning-soft); --fg: var(--aui-warning); }
.ui-bdgc[data-tone="danger"] { --bg: var(--aui-danger-soft); --fg: var(--aui-danger); }

/* Long text wraps; the badge grows */
.ui-bdgc__label { min-width: 0; overflow-wrap: anywhere; }
.ui-bdgc__dot { flex: none; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.ui-bdgc__icon { display: grid; flex: none; place-items: center; width: 14px; height: 14px; margin-inline-start: -1px; }
.ui-bdgc__icon > svg, .ui-bdgc__icon > img { display: block; width: 100%; height: 100%; }

@media (forced-colors: active) {
  .ui-bdgc { border: 1px solid CanvasText; }
}
`;
