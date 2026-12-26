/*
 * Copied from affectUI (MIT, © 2026 Florian Höller (adfects)): https://github.com/flohoeller/affectui
 * components/separator-clean.tsx at commit d694347c069ecfa20e52105bb5a4a71d8ed1d2a6
 * Changed: all colours are theme tokens; the line is 1 px instead of 0.5 px; no label.
 */
import type { ComponentPropsWithRef } from "react";

export type SeparatorProps = Omit<ComponentPropsWithRef<"div">, "children"> & {
  /** horizontal: a line across, as wide as its container · vertical: an upright line, 16 px high in a row */
  orientation?: "horizontal" | "vertical";
  /** true (the default): only a visual line · false: a real separator that screen readers announce */
  decorative?: boolean;
};

export function Separator({ orientation = "horizontal", decorative = true, className, ...rest }: SeparatorProps) {
  const vertical = orientation === "vertical";
  const a11y = decorative ? { role: "none" as const } : { role: "separator" as const, "aria-orientation": vertical ? ("vertical" as const) : undefined };
  return (
    <>
      {/* React 19 hoists this into <head> once, no matter how many separators render */}
      <style href="ui-separator-clean" precedence="default">
        {css}
      </style>
      <div className={["ui-sepc", className].filter(Boolean).join(" ")} data-orientation={orientation} {...a11y} {...rest} />
    </>
  );
}

/* ---------- Styles ---------- */

const css = /* css */ `
.ui-sepc { flex: none; box-sizing: border-box; }
.ui-sepc[data-orientation="horizontal"] { width: 100%; height: 0; border-top: 1px solid var(--aui-border); }
.ui-sepc[data-orientation="vertical"] { display: inline-block; align-self: center; width: 0; height: 16px; vertical-align: middle; border-inline-start: 1px solid var(--aui-border); }
@media (forced-colors: active) {
  .ui-sepc[data-orientation] { border-color: CanvasText; }
}
`;
