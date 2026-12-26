/*
 * Copied from affectUI (MIT, © 2026 Florian Höller (adfects)): https://github.com/flohoeller/affectui
 * components/segmented-control-clean.tsx at commit d694347c069ecfa20e52105bb5a4a71d8ed1d2a6
 * Changed: all colours are theme tokens; only the "tray" look as a radio group; equal segments, so the pill is placed by CSS
 * without measuring; it slides in 160 ms and never scales; no dragging, counts, tags or sideways scrolling; the active
 * pill has an edge at 3:1; the accessible name is required; 44 px high below 640 px.
 */
import { useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";

export type SegmentOption<T extends string = string> = {
  value: T;
  label?: ReactNode;
  icon?: ReactNode;
  /** Accessible name – needed when the option only shows an icon */
  ariaLabel?: string;
};

export type SegmentedControlProps<T extends string = string> = {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  "aria-label": string;
  className?: string;
};

export function SegmentedControl<T extends string = string>({ options, value, onChange, "aria-label": ariaLabel, className }: SegmentedControlProps<T>) {
  const track = useRef<HTMLDivElement>(null);
  const active = options.findIndex((o) => o.value === value);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = options.length - 1;
    let next: number;
    if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = active <= 0 ? last : active - 1;
    else if (e.key === "ArrowRight" || e.key === "ArrowDown") next = active === last ? 0 : active + 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = last;
    else return;
    e.preventDefault();
    if (next !== active) onChange(options[next].value);
    track.current?.querySelectorAll<HTMLElement>("[role='radio']")[next]?.focus();
  };

  return (
    <div
      ref={track}
      className={["ui-segc", className].filter(Boolean).join(" ")}
      role="radiogroup"
      aria-label={ariaLabel}
      style={{ "--ui-segc-n": options.length, "--ui-segc-i": active } as CSSProperties}
      onKeyDown={onKeyDown}
    >
      {/* React 19 hoists this into <head> once, no matter how many controls render */}
      <style href="ui-segmented-control-clean" precedence="default">
        {css}
      </style>
      {active >= 0 && <span className="ui-segc__pill" aria-hidden="true" />}
      {options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          className="ui-segc__opt"
          role="radio"
          aria-checked={i === active}
          aria-label={o.ariaLabel}
          tabIndex={i === Math.max(active, 0) ? 0 : -1}
          onClick={() => i !== active && onChange(o.value)}
        >
          {o.icon && (
            <span className="ui-segc__icon" aria-hidden="true">
              {o.icon}
            </span>
          )}
          {o.label != null && <span dir="auto">{o.label}</span>}
        </button>
      ))}
    </div>
  );
}

/* ---------- Styles ---------- */

const css = /* css */ `
.ui-segc {
  position: relative;
  display: inline-grid;
  grid-template-columns: repeat(var(--ui-segc-n), minmax(0, 1fr));
  box-sizing: border-box;
  max-width: 100%;
  height: 36px;
  padding: 3px;
  border-radius: calc(var(--aui-radius) + 2px);
  background: var(--aui-subtle);
  box-shadow: inset 0 0 0 1px var(--aui-border);
  color: var(--aui-muted);
  font-family: var(--aui-font);
  font-size: 13px;
  font-weight: 550;
  line-height: 20px;
  vertical-align: middle;
  -webkit-font-smoothing: antialiased;
}
.ui-segc__opt {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 34px;
  margin: 0;
  padding: 0 10px;
  border: 0;
  border-radius: calc(var(--aui-radius) - 1px);
  background: none;
  color: inherit;
  font: inherit;
  white-space: nowrap;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: color 90ms ease, background-color 90ms ease;
}
.ui-segc__opt[aria-checked="true"] { color: var(--aui-ink); }
.ui-segc__opt[aria-checked="false"]:hover { background: var(--site-hover); color: var(--aui-ink); }
.ui-segc__opt[aria-checked]:active { background: var(--site-press); }
.ui-segc__opt:focus-visible { outline: 2px solid var(--aui-focus); outline-offset: 2px; }
.ui-segc__icon { display: grid; flex: none; place-items: center; width: 16px; height: 16px; }
.ui-segc__icon svg { display: block; width: 100%; height: 100%; }

/* The pill under the active option: one segment wide, moved by whole segments */
.ui-segc__pill {
  position: absolute;
  z-index: 0;
  top: 3px;
  bottom: 3px;
  left: 3px;
  width: calc((100% - 6px) / var(--ui-segc-n));
  border-radius: calc(var(--aui-radius) - 1px);
  background: var(--aui-surface);
  box-shadow: inset 0 0 0 1px var(--aui-border-strong);
  pointer-events: none;
  transform: translateX(calc(var(--ui-segc-i) * 100%));
  transition: transform 160ms var(--aui-ease);
}
@media (max-width: 639.98px) {
  .ui-segc { height: 50px; }
  .ui-segc__opt { min-width: 44px; }
}
@media (forced-colors: active) {
  .ui-segc, .ui-segc__pill { border: 1px solid CanvasText; }
}
@media (prefers-reduced-motion: reduce) {
  .ui-segc__opt, .ui-segc__pill { transition: none; }
}
`;
