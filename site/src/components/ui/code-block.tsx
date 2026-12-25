/*
 * Copied from affectUI (MIT, © 2026 Florian Höller (adfects)): https://github.com/flohoeller/affectui
 * components/code-block-clean.tsx at commit d694347c069ecfa20e52105bb5a4a71d8ed1d2a6
 * Changed: all colours are theme tokens; its own copy button, the code colouring, line numbers and marked lines are gone;
 * a required label names the block; the action slot takes a CopyCommand; code is 14 px.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

export type CodeBlockProps = {
  /** Shown as plain text */
  code: string;
  /** Shown in the header, e.g. where to run the command; also names the scrolling area for screen readers */
  label: string;
  /** At the end of the header – a CopyCommand */
  action?: ReactNode;
  className?: string;
};

export function CodeBlock({ code, label, action, className }: CodeBlockProps) {
  // One trailing newline is how files end – it shouldn't show as an empty last line
  const shown = code.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  const scroller = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);

  // A scrolling block is reachable by Tab, so keyboard users can scroll it with the arrow keys
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const check = () => setScrolls(el.scrollWidth > el.clientWidth + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [shown]);

  return (
    <figure className={["ui-codec", className].filter(Boolean).join(" ")}>
      {/* React 19 hoists this into <head> once, no matter how many blocks render */}
      <style href="ui-code-block-clean" precedence="default">
        {css}
      </style>
      <figcaption className="ui-codec__head">
        <span className="ui-codec__label" dir="auto">
          {label}
        </span>
        {action}
      </figcaption>
      <div
        ref={scroller}
        className="ui-codec__scroll"
        tabIndex={scrolls ? 0 : undefined}
        role={scrolls ? "region" : undefined}
        aria-label={scrolls ? label : undefined}
      >
        <pre className="ui-codec__pre" dir="ltr">
          <code className="ui-codec__code">{shown}</code>
        </pre>
      </div>
    </figure>
  );
}

/* ---------- Styles ---------- */

const css = /* css */ `
.ui-codec {
  position: relative;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  min-width: 0;
  margin: 0;
  border-radius: var(--aui-radius-lg);
  background: var(--aui-surface);
  box-shadow: var(--aui-shadow-card);
  color: var(--aui-ink);
  font-family: var(--aui-font);
  font-size: 13px;
  line-height: 20px;
  -webkit-font-smoothing: antialiased;
}
.ui-codec *, .ui-codec *::before, .ui-codec *::after { box-sizing: border-box; }
.ui-codec__head { display: flex; flex: none; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px; min-height: 46px; padding: 8px 8px 8px 16px; border-bottom: 1px solid var(--aui-border); }
.ui-codec__label { min-width: 0; font-weight: 550; color: var(--aui-muted); overflow-wrap: anywhere; }

/* The code scrolls sideways inside its own box – never wider than its container */
.ui-codec__scroll { min-width: 0; overflow-x: auto; overscroll-behavior-x: contain; border-radius: 0 0 var(--aui-radius-lg) var(--aui-radius-lg); scrollbar-width: thin; scrollbar-color: var(--site-thumb) transparent; }
.ui-codec__scroll:focus-visible { outline: 2px solid var(--aui-focus); outline-offset: -2px; }
.ui-codec__pre { margin: 0; padding: 14px 0; font-family: var(--aui-font-mono); font-size: 14px; line-height: 22px; tab-size: 2; text-align: left; overflow-wrap: normal; }
.ui-codec__code { display: block; width: max-content; min-width: 100%; padding: 0 16px; font: inherit; white-space: pre; }

@media (forced-colors: active) {
  .ui-codec { border: 1px solid CanvasText; }
}
`;
