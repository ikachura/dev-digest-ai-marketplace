/*
 * Copied from affectUI (MIT, © 2026 Florian Höller (adfects)): https://github.com/flohoeller/affectui
 * components/dialog-clean.tsx at commit d694347c069ecfa20e52105bb5a4a71d8ed1d2a6
 * Changed: all colours are theme tokens; one Escape always closes, also from an input with aria-expanded="true"; closes at once,
 * opens in 160 ms; new props returnFocus and placement; the × has a required name; no AlertDialog, contained mode,
 * trigger, nudge or uncontrolled state; the × is 44 px below 640 px.
 */
import { useId, useLayoutEffect, useRef, type ComponentPropsWithoutRef, type MouseEvent as ReactMouseEvent, type ReactNode, type RefObject } from "react";

/*
 * A native <dialog> opened with showModal(): it sits in the top layer, the page behind it is inert and the browser keeps
 * the focus inside. Escape, the × and a press on the backdrop close it, and the page under it stops scrolling.
 */

export type DialogProps = Omit<ComponentPropsWithoutRef<"dialog">, "title" | "open" | "children" | "onCancel" | "onClose"> & {
  open: boolean;
  /** Escape, a backdrop press or the × – set open to false here */
  onClose: () => void;
  /** The heading – it also names the dialog */
  title: ReactNode;
  /** A quiet line under the title – read out with it */
  description?: ReactNode;
  /** The ×'s accessible name and tooltip */
  closeLabel: string;
  /** sm: 400 px · md: 520 px · lg: 720 px – never wider than the window */
  size?: "sm" | "md" | "lg";
  /** top keeps the title and field in place while the content under them changes its height */
  placement?: "center" | "top";
  /** The control that gets the focus on open – by default the first one in the content */
  initialFocus?: RefObject<HTMLElement | null>;
  /** On close the focus goes back to where it was. Pass false when closing because a new screen was opened */
  returnFocus?: boolean;
  /** The content – it scrolls when it is taller than the window */
  children?: ReactNode;
  /** The actions, aligned to the end – they stay in view while the content scrolls */
  footer?: ReactNode;
};

export function Dialog({ open, ...rest }: DialogProps) {
  // The last value counts: a parent may set open and returnFocus to false in one step
  const returnFocus = useRef(true);
  returnFocus.current = rest.returnFocus ?? true;
  // Mounted only while open, so opening and closing is the layer's mount and unmount
  return open ? <Layer {...rest} returnFocusRef={returnFocus} /> : null;
}

function Layer({
  onClose,
  title,
  description,
  closeLabel,
  size = "md",
  placement = "center",
  initialFocus,
  returnFocus: _returnFocus,
  returnFocusRef,
  children,
  footer,
  className,
  ...rest
}: Omit<DialogProps, "open"> & { returnFocusRef: RefObject<boolean> }) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const descId = `${uid}-desc`;
  const layer = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  // Into the top layer, the page locked, the focus inside; on the way out all undone
  useLayoutEffect(() => {
    const el = layer.current;
    if (!el) return;
    const back = document.activeElement as HTMLElement | null;
    if (!el.open) el.showModal();
    lockScroll();
    const target =
      initialFocus?.current ?? firstControl(el.querySelector(".ui-dlgc__body")) ?? firstControl(el.querySelector(".ui-dlgc__foot")) ?? panel.current;
    target?.focus({ preventScroll: true });

    // The browser's own close request, e.g. the back gesture on Android
    const cancel = (e: Event) => {
      if (e.target !== el) return;
      e.preventDefault();
      close.current();
    };
    // Escape is taken here, before the browser, so one press closes whatever has the focus inside
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      close.current();
    };
    el.addEventListener("cancel", cancel);
    el.addEventListener("keydown", key);
    return () => {
      el.removeEventListener("cancel", cancel);
      el.removeEventListener("keydown", key);
      unlockScroll();
      // close() makes the browser give the focus back, so without returnFocus only the removal of the element ends it
      if (!returnFocusRef.current) return;
      if (el.open) el.close();
      if (back?.isConnected) back.focus({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Only a press that starts and ends on the backdrop closes it – not a text selection that ends outside
  const downOnBackdrop = useRef(false);
  const onBackdrop = (e: ReactMouseEvent<HTMLDialogElement>) => {
    const hit = downOnBackdrop.current && e.target === e.currentTarget;
    downOnBackdrop.current = false;
    if (hit) onClose();
  };

  return (
    <dialog
      {...rest}
      ref={layer}
      className={["ui-dlgc", className].filter(Boolean).join(" ")}
      aria-labelledby={titleId}
      aria-describedby={shows(description) ? descId : undefined}
      data-placement={placement}
      onPointerDown={(e) => {
        downOnBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={onBackdrop}
    >
      {/* React 19 hoists this into <head> once, no matter how many dialogs render */}
      <style href="ui-dialog-clean" precedence="default">
        {css}
      </style>
      <div ref={panel} className="ui-dlgc__panel" data-size={size} tabIndex={-1}>
        <div className="ui-dlgc__head">
          <div className="ui-dlgc__heading">
            <h2 className="ui-dlgc__title" id={titleId}>
              {title}
            </h2>
            {shows(description) && (
              <p className="ui-dlgc__desc" id={descId}>
                {description}
              </p>
            )}
          </div>
          <button type="button" className="ui-dlgc__close" aria-label={closeLabel} title={closeLabel} onClick={onClose}>
            {/* Cancel01 – Hugeicons Free (MIT, © Hugeicons, hugeicons.com) */}
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
              <path d="M18 6L6.00081 17.9992M17.9992 18L6 6.00085" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        {shows(children) && <div className="ui-dlgc__body">{children}</div>}
        {shows(footer) && <div className="ui-dlgc__foot">{footer}</div>}
      </div>
    </dialog>
  );
}

/* ---------- Helpers ---------- */

/** Text or an element – not true, false, null or an empty string */
const shows = (v: ReactNode) => v != null && typeof v !== "boolean" && v !== "";

const FOCUSABLE = "input, textarea, select, button, [href], [tabindex]";

/** The first control inside that Tab can reach */
const firstControl = (root: Element | null) =>
  [...(root?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].find((el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled) ?? null;

/** The page stops scrolling while a dialog is open – counted, so stacked dialogs unlock only once the last closes */
let locks = 0;
let savedOverflow = "";
function lockScroll() {
  if (locks++ > 0) return;
  const html = document.documentElement;
  savedOverflow = html.style.overflow;
  html.style.overflow = "hidden";
}
function unlockScroll() {
  if (--locks > 0) return;
  locks = 0;
  document.documentElement.style.overflow = savedOverflow;
}

/* ---------- Styles ---------- */

const css = /* css */ `
/* The layer: the whole window, dimmed, with the panel in it */
.ui-dlgc {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 24px 16px;
  border: 0;
  outline: none;
  background: var(--site-scrim);
  color: var(--aui-ink);
  overflow: hidden;
  overscroll-behavior: contain;
  font-family: var(--aui-font);
  font-size: 14px;
  line-height: 20px;
  text-align: start;
  -webkit-font-smoothing: antialiased;
  animation: ui-dlgc-scrim 140ms ease both;
}
.ui-dlgc:not([open]) { display: none; }
.ui-dlgc::backdrop { background: transparent; }
.ui-dlgc *, .ui-dlgc *::before, .ui-dlgc *::after { box-sizing: border-box; }
.ui-dlgc[data-placement="top"] { align-items: flex-start; padding-top: min(12vh, 120px); }

.ui-dlgc__panel {
  --w: 520px;
  position: relative;
  display: flex;
  flex-direction: column;
  width: var(--w);
  max-width: 100%;
  max-height: 100%;
  min-height: 0;
  border-radius: calc(var(--aui-radius-lg) + 2px);
  background: var(--aui-overlay);
  box-shadow: var(--aui-shadow-popover);
  /* Normally only the content scrolls; in a very short window the whole panel does, so the actions stay reachable */
  overflow: hidden auto;
  animation: ui-dlgc-in 160ms var(--aui-ease) both;
}
.ui-dlgc__panel[data-size="sm"] { --w: 400px; }
.ui-dlgc__panel[data-size="lg"] { --w: 720px; }
.ui-dlgc__panel:focus { outline: none; }
.ui-dlgc__panel:focus-visible { outline: 2px solid var(--aui-focus); outline-offset: -2px; }

.ui-dlgc__head { display: flex; flex: none; align-items: flex-start; gap: 12px; padding: 14px 12px 0 20px; }
.ui-dlgc__head:last-child { padding-bottom: 20px; }
.ui-dlgc__heading { display: grid; flex: 1; gap: 4px; min-width: 0; padding-top: 4px; }
.ui-dlgc__title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; letter-spacing: -0.006em; color: var(--aui-ink); overflow-wrap: anywhere; }
.ui-dlgc__desc { margin: 0; color: var(--aui-muted); overflow-wrap: anywhere; }
.ui-dlgc__close {
  display: grid;
  flex: none;
  place-items: center;
  width: 32px;
  height: 32px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: var(--aui-radius);
  background: transparent;
  color: var(--aui-muted);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: background-color 140ms ease, color 140ms ease;
}
.ui-dlgc__close svg { display: block; width: 17px; height: 17px; }
.ui-dlgc__close:hover { background: var(--site-hover); color: var(--aui-ink); }
.ui-dlgc__close:active { background: var(--site-press); color: var(--aui-ink); }
.ui-dlgc__close:focus-visible { outline: 2px solid var(--aui-focus); outline-offset: 2px; }

.ui-dlgc__body { flex: 1 1 auto; min-height: 0; padding: 14px 20px 20px; overflow: auto; overscroll-behavior: contain; overflow-wrap: anywhere; }
.ui-dlgc__foot { display: flex; flex: none; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--aui-border); }

@keyframes ui-dlgc-scrim { from { background-color: transparent; } }
@keyframes ui-dlgc-in { from { opacity: 0; transform: translateY(-6px) scale(0.985); } }

@media (max-width: 639.98px) {
  .ui-dlgc { padding: 12px; }
  .ui-dlgc[data-placement="top"] { padding-top: 12px; }
  .ui-dlgc__head { padding: 8px 8px 0 16px; }
  .ui-dlgc__heading { padding-top: 10px; }
  .ui-dlgc__close { width: 44px; height: 44px; }
  .ui-dlgc__body { padding: 10px 16px 16px; }
}
@media (forced-colors: active) {
  .ui-dlgc__panel { border: 1px solid CanvasText; }
}
@media (prefers-reduced-motion: reduce) {
  .ui-dlgc, .ui-dlgc__panel { animation: none; }
  .ui-dlgc__close { transition: none; }
}
`;
