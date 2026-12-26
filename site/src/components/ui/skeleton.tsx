/*
 * Copied from affectUI (MIT, © 2026 Florian Höller (adfects)): https://github.com/flohoeller/affectui
 * components/skeleton-clean.tsx at commit d694347c069ecfa20e52105bb5a4a71d8ed1d2a6
 * Changed: the fill is a theme token; no sheen and no delayed fade-in, so placeholders stand still; the label is required.
 */
import type { ComponentPropsWithRef, CSSProperties } from "react";

type Length = number | string;

export type SkeletonProps = Omit<ComponentPropsWithRef<"span">, "children"> & {
  /** px or any CSS length */
  width?: Length;
  /** The shape's own height – px or any CSS length */
  height?: Length;
  /** Corner radius – px, "50%" for a circle */
  radius?: Length;
  /**
   * Sits the shape in a box as tall as the text line it replaces (true = 1lh, or a length), centered in it –
   * so the row is exactly as tall as it will be with text
   */
  line?: boolean | Length;
};

export function Skeleton({ width = "100%", height = 12, radius, line, className, style, ...rest }: SkeletonProps) {
  const bar = (
    <span
      {...(line ? {} : rest)}
      className={["ui-sklc", line ? null : className].filter(Boolean).join(" ")}
      style={{ width, height, borderRadius: radius, ...(line ? null : style) }}
      aria-hidden="true"
    />
  );
  return (
    <>
      {/* React 19 hoists this into <head> once, no matter how many skeletons render */}
      <style href="ui-skeleton-clean" precedence="default">
        {css}
      </style>
      {line ? (
        <span
          {...rest}
          className={["ui-sklc__line", className].filter(Boolean).join(" ")}
          style={{ height: line === true ? "1lh" : line, ...style } as CSSProperties}
          aria-hidden="true"
        >
          {bar}
        </span>
      ) : (
        bar
      )}
    </>
  );
}

export type LoadingProps = Omit<ComponentPropsWithRef<"div">, "role" | "aria-label"> & {
  /** What loads, for screen readers */
  label: string;
};

/**
 * Wraps the skeletons that stand in for one area: role="status" with aria-busy.
 * Give it the real layout's class, so the grid or list is the same one the data fills.
 */
export function Loading({ label, children, ...rest }: LoadingProps) {
  return (
    <div {...rest} role="status" aria-busy="true" aria-label={label}>
      {children}
    </div>
  );
}

/* ---------- Styles ---------- */

const css = /* css */ `
.ui-sklc { display: block; flex: none; box-sizing: border-box; max-width: 100%; border-radius: var(--aui-radius-sm); background: var(--site-press); }
/* line: a box one text line tall, the shape centered in it */
.ui-sklc__line { display: flex; align-items: center; min-width: 0; max-width: 100%; }
@media (forced-colors: active) {
  .ui-sklc { border: 1px solid CanvasText; }
}
`;
