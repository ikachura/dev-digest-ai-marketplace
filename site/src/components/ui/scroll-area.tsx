/*
 * Copied from affectUI (MIT, © 2026 Florian Höller (adfects)): https://github.com/flohoeller/affectui
 * components/scroll-area-clean.tsx at commit d694347c069ecfa20e52105bb5a4a71d8ed1d2a6
 * Changed: all colours are theme tokens; the thumb has 3:1 contrast; the bar fades in 160 ms; a press on the track pages
 * at once; no edge fades.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentPropsWithRef, type CSSProperties, type PointerEvent as ReactPointerEvent, type Ref, type UIEventHandler } from "react";

/*
 * A box that scrolls the browser's own way, with a slim scrollbar drawn over the content. It is a Tab stop only while it
 * actually scrolls, so the arrow keys and Page Up / Down reach it.
 */

export type ScrollAreaProps = Omit<ComponentPropsWithRef<"div">, "onScroll"> & {
  /** Which way it scrolls – vertical, horizontal or both */
  orientation?: "vertical" | "horizontal" | "both";
  /** When the scrollbar shows: on hover and while scrolling · only while scrolling · always (when there is more) */
  type?: "hover" | "scroll" | "always";
  /** The most it grows before it scrolls – or give it a height with className / style */
  maxHeight?: number | string;
  /** The element that scrolls – for scrollTo, scrollTop or an observer */
  viewportRef?: Ref<HTMLDivElement>;
  /** Fires on the element that scrolls */
  onScroll?: UIEventHandler<HTMLDivElement>;
};

type Axis = "y" | "x";

export function ScrollArea({
  orientation = "vertical",
  type = "hover",
  maxHeight,
  viewportRef,
  onScroll,
  className,
  style,
  children,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledby,
  ref,
  ...rest
}: ScrollAreaProps) {
  const root = useRef<HTMLDivElement | null>(null);
  const view = useRef<HTMLDivElement | null>(null);
  const content = useRef<HTMLDivElement | null>(null);
  const thumbs = useRef<Record<Axis, HTMLDivElement | null>>({ y: null, x: null });
  const idle = useRef(0);
  const drag = useRef<{ axis: Axis; from: number; start: number; per: number } | null>(null);
  // Whether it overflows – the only thing that re-renders: the box becomes a Tab stop only then
  const [scrolls, setScrolls] = useState(false);
  const wantY = orientation !== "horizontal";
  const wantX = orientation !== "vertical";

  /** Sizes and moves the thumbs – straight on the elements, no re-render */
  const update = useCallback(() => {
    const v = view.current;
    const r = root.current;
    if (!v || !r) return;
    const cs = getComputedStyle(r);
    const rtl = cs.direction === "rtl";
    const has = { y: wantY && v.scrollHeight - v.clientHeight > 1, x: wantX && v.scrollWidth - v.clientWidth > 1 };
    for (const axis of ["y", "x"] as const) {
      r.toggleAttribute(`data-scroll-${axis}`, has[axis]);
      const t = thumbs.current[axis];
      const bar = t?.parentElement;
      if (!has[axis] || !t || !bar) continue;
      const size = axis === "y" ? v.clientHeight : v.clientWidth;
      const full = axis === "y" ? v.scrollHeight : v.scrollWidth;
      const pos = Math.abs(axis === "y" ? v.scrollTop : v.scrollLeft);
      const track = axis === "y" ? bar.clientHeight : bar.clientWidth;
      const len = Math.max(Math.min(24, track), Math.round((track * size) / full));
      const at = full - size > 0 ? ((track - len) * Math.min(pos, full - size)) / (full - size) : 0;
      if (axis === "y") {
        t.style.height = `${len}px`;
        t.style.transform = `translate3d(0, ${at}px, 0)`;
      } else {
        t.style.width = `${len}px`;
        t.style.transform = `translate3d(${rtl ? -at : at}px, 0, 0)`;
      }
    }
    setScrolls(has.x || has.y);
  }, [wantX, wantY]);

  // Follows the box and its content as either changes size – new rows, a wider window, fonts loading
  useLayoutEffect(() => {
    update();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => update());
    if (view.current) ro.observe(view.current);
    if (content.current) ro.observe(content.current);
    return () => ro.disconnect();
  }, [update]);

  useEffect(() => () => window.clearTimeout(idle.current), []);

  const scrolled: UIEventHandler<HTMLDivElement> = (e) => {
    update();
    // Shown while it moves, then it fades out a moment after the last scroll
    const r = root.current;
    if (r) {
      r.setAttribute("data-scrolling", "");
      window.clearTimeout(idle.current);
      idle.current = window.setTimeout(() => r.removeAttribute("data-scrolling"), 800);
    }
    onScroll?.(e);
  };

  // Dragging the thumb: the pointer's way along the track, turned into the content's way
  const grab = (axis: Axis) => (e: ReactPointerEvent<HTMLDivElement>) => {
    const v = view.current;
    const t = thumbs.current[axis];
    const bar = t?.parentElement;
    if (e.button !== 0 || !v || !t || !bar) return;
    e.preventDefault();
    e.stopPropagation();
    // A zoomed or scaled card: pointer pixels vs. layout pixels
    const rect = bar.getBoundingClientRect();
    const scale = axis === "y" ? rect.height / (bar.offsetHeight || 1) : rect.width / (bar.offsetWidth || 1);
    const track = axis === "y" ? bar.clientHeight : bar.clientWidth;
    const len = axis === "y" ? t.offsetHeight : t.offsetWidth;
    const room = axis === "y" ? v.scrollHeight - v.clientHeight : v.scrollWidth - v.clientWidth;
    drag.current = { axis, from: axis === "y" ? e.clientY : e.clientX, start: axis === "y" ? v.scrollTop : v.scrollLeft, per: room / Math.max(1, track - len) / (scale || 1) };
    t.setPointerCapture(e.pointerId);
    root.current?.setAttribute("data-dragging", "");
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const v = view.current;
    if (!d || !v) return;
    const by = ((d.axis === "y" ? e.clientY : e.clientX) - d.from) * d.per;
    if (d.axis === "y") v.scrollTop = d.start + by;
    else v.scrollLeft = d.start + by;
  };
  const drop = () => {
    drag.current = null;
    root.current?.removeAttribute("data-dragging");
  };

  // A press on the track pages towards it, like the browser's own bar
  const page = (axis: Axis) => (e: ReactPointerEvent<HTMLDivElement>) => {
    const v = view.current;
    const t = thumbs.current[axis];
    if (e.button !== 0 || !v || !t || e.target === t) return;
    e.preventDefault();
    const tr = t.getBoundingClientRect();
    const before = axis === "y" ? e.clientY < tr.top : getComputedStyle(v).direction === "rtl" ? e.clientX > tr.right : e.clientX < tr.left;
    const step = (axis === "y" ? v.clientHeight : v.clientWidth) * 0.9 * (before ? -1 : 1);
    const rtl = axis === "x" && getComputedStyle(v).direction === "rtl" ? -1 : 1;
    v.scrollBy({ [axis === "y" ? "top" : "left"]: step * rtl });
  };

  // Stable, so your ref functions run once per element and not on every render
  const setView = useCallback((el: HTMLDivElement | null) => {
    view.current = el;
    assign(viewportRef, el);
  }, [viewportRef]);
  const setRoot = useCallback((el: HTMLDivElement | null) => {
    root.current = el;
    assign(ref, el);
  }, [ref]);

  const bar = (axis: Axis) => (
    <div className="ui-sac__bar" data-axis={axis} aria-hidden="true" onPointerDown={page(axis)}>
      <div
        className="ui-sac__thumb"
        ref={(el) => {
          thumbs.current[axis] = el;
        }}
        onPointerDown={grab(axis)}
        onPointerMove={move}
        onPointerUp={drop}
        onPointerCancel={drop}
        onLostPointerCapture={drop}
      />
    </div>
  );

  return (
    <div
      ref={setRoot}
      className={["ui-sac", className].filter(Boolean).join(" ")}
      data-orientation={orientation}
      data-type={type}
      style={maxHeight != null ? ({ maxHeight, ...style } as CSSProperties) : style}
      {...rest}
    >
      {/* React 19 hoists this into <head> once, no matter how many scroll areas render */}
      <style href="ui-scroll-area-clean" precedence="default">
        {css}
      </style>
      <div
        ref={setView}
        className="ui-sac__viewport"
        // A Tab stop only while there is something to scroll – the arrow keys and Page Up / Down then move it
        tabIndex={scrolls ? 0 : undefined}
        role={ariaLabel || ariaLabelledby ? "region" : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledby}
        onScroll={scrolled}
      >
        <div ref={content} className="ui-sac__content">
          {children}
        </div>
      </div>
      {wantY && bar("y")}
      {wantX && bar("x")}
    </div>
  );
}

/* ---------- Helpers ---------- */

/** Hands an element to a ref of yours, a function or an object */
function assign<T>(ref: Ref<T> | undefined, el: T | null) {
  if (typeof ref === "function") ref(el);
  else if (ref) (ref as { current: T | null }).current = el;
}

/* ---------- Styles ---------- */

const css = /* css */ `
.ui-sac {
  --ui-sac-size: 5px;
  --ui-sac-size-hover: 7px;
  --ui-sac-inset: 2px;

  /* A column, so a height or max-height on the box is what the viewport fills */
  position: relative;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.ui-sac *, .ui-sac *::before, .ui-sac *::after { box-sizing: border-box; }

/* The element that scrolls: the browser's own scrolling, its bar hidden – ours is drawn on top */
.ui-sac__viewport {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  border-radius: inherit;
  overflow: hidden;
  overscroll-behavior: contain;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
}
.ui-sac__viewport::-webkit-scrollbar { display: none; }
.ui-sac[data-orientation="vertical"] > .ui-sac__viewport { overflow-y: auto; }
.ui-sac[data-orientation="horizontal"] > .ui-sac__viewport { overflow-x: auto; }
.ui-sac[data-orientation="both"] > .ui-sac__viewport { overflow: auto; }
.ui-sac__viewport:focus { outline: none; }
/* Inside the box, so no card edge or overflow cuts it */
.ui-sac__viewport:focus-visible { outline: 2px solid var(--aui-focus); outline-offset: -2px; }

/* Sideways the content keeps its natural width, so a wide row really overflows; text still wraps at the box */
.ui-sac:not([data-orientation="vertical"]) .ui-sac__content { min-width: fit-content; }

/* The bar: a 10px strip over the content's edge, the thumb in it – hidden until there is something to scroll */
.ui-sac__bar {
  position: absolute;
  z-index: 1;
  display: none;
  opacity: 0;
  touch-action: none;
  user-select: none;
  transition: opacity 160ms ease;
}
.ui-sac__bar[data-axis="y"] { top: var(--ui-sac-inset); bottom: var(--ui-sac-inset); inset-inline-end: 0; width: 10px; }
.ui-sac__bar[data-axis="x"] { left: var(--ui-sac-inset); right: var(--ui-sac-inset); bottom: 0; height: 10px; }
/* Both bars: each stops short of the corner the other one runs into */
.ui-sac[data-scroll-y][data-scroll-x] > .ui-sac__bar[data-axis="y"] { bottom: 10px; }
.ui-sac[data-scroll-y][data-scroll-x] > .ui-sac__bar[data-axis="x"] { inset-inline-end: 10px; }
.ui-sac[data-scroll-y] > .ui-sac__bar[data-axis="y"], .ui-sac[data-scroll-x] > .ui-sac__bar[data-axis="x"] { display: block; }

.ui-sac__thumb {
  position: absolute;
  border-radius: 999px;
  background: var(--site-thumb);
  cursor: default;
  transition: background-color 150ms ease, width 150ms var(--aui-ease), height 150ms var(--aui-ease);
  will-change: transform;
}
/* A wider, invisible grab area around the thin thumb */
.ui-sac__thumb::before { content: ""; position: absolute; inset: -4px; }
.ui-sac__bar[data-axis="y"] > .ui-sac__thumb { top: 0; inset-inline-end: var(--ui-sac-inset); width: var(--ui-sac-size); }
.ui-sac__bar[data-axis="x"] > .ui-sac__thumb { inset-inline-start: 0; bottom: var(--ui-sac-inset); height: var(--ui-sac-size); }
.ui-sac__bar[data-axis="y"]:hover > .ui-sac__thumb, .ui-sac[data-dragging] > .ui-sac__bar[data-axis="y"] > .ui-sac__thumb { width: var(--ui-sac-size-hover); }
.ui-sac__bar[data-axis="x"]:hover > .ui-sac__thumb, .ui-sac[data-dragging] > .ui-sac__bar[data-axis="x"] > .ui-sac__thumb { height: var(--ui-sac-size-hover); }
.ui-sac__bar:hover > .ui-sac__thumb { background: var(--site-thumb-hover); }
.ui-sac[data-dragging] .ui-sac__thumb { background: var(--site-thumb-hover); }
.ui-sac[data-dragging] { user-select: none; }

/* When it shows: hover – while the pointer is over the box or it scrolls · scroll – only while it scrolls · always */
.ui-sac[data-type="always"] > .ui-sac__bar,
.ui-sac[data-scrolling] > .ui-sac__bar,
.ui-sac[data-dragging] > .ui-sac__bar { opacity: 1; transition-duration: 120ms; }
@media (hover: hover) {
  .ui-sac[data-type="hover"]:hover > .ui-sac__bar { opacity: 1; transition-duration: 120ms; }
}
/* Faded out it lets the pointer through to the content under it */
.ui-sac > .ui-sac__bar { pointer-events: none; }
.ui-sac:is([data-type="always"], [data-scrolling], [data-dragging]) > .ui-sac__bar { pointer-events: auto; }
@media (hover: hover) {
  .ui-sac[data-type="hover"]:hover > .ui-sac__bar { pointer-events: auto; }
}

/* Touch screens: the finger scrolls the content – the bar only shows where you are, a little thicker */
@media (pointer: coarse) {
  .ui-sac { --ui-sac-size: 4px; --ui-sac-size-hover: 4px; }
  .ui-sac > .ui-sac__bar { pointer-events: none; }
}

@media (prefers-reduced-motion: reduce) {
  .ui-sac__bar, .ui-sac__thumb { transition: none; }
}

/* Windows high contrast: the thumb keeps a system color */
@media (forced-colors: active) {
  .ui-sac__thumb { background: CanvasText; }
}
`;
