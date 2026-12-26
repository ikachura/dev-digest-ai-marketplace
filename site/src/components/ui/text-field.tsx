/*
 * Copied from affectUI (MIT, © 2026 Florian Höller (adfects)): https://github.com/flohoeller/affectui
 * components/text-field-clean.tsx at commit d694347c069ecfa20e52105bb5a4a71d8ed1d2a6
 * Changed: all colours are theme tokens; the edge is a 1 px line at 3:1 and focus is a 2 px outline around the box;
 * the clear button can be reached with Tab and shows only with a clearLabel; no password, copy, counter or "optional" parts;
 * no nudge, blur or draw animations; 16 px text; 44 px high below 640 px.
 */
import { useEffect, useId, useRef, useState, type ComponentPropsWithRef, type ReactNode } from "react";

export type TextFieldProps = Omit<ComponentPropsWithRef<"input">, "size" | "prefix"> & {
  /** Shown above the field and tied to it. Without it pass an aria-label */
  label?: ReactNode;
  /** A quiet line under the field – the error takes its place while there is one */
  hint?: ReactNode;
  /** Marks the field invalid and shows this under it, in place of the hint */
  error?: ReactNode;
  /** Text or an icon inside the field, before the value – e.g. a search icon */
  prefix?: ReactNode;
  /** Text or an element inside the field, after the value – e.g. a Kbd */
  suffix?: ReactNode;
  /** sm: 36 px · md: 42 px · lg: 52 px high */
  size?: "sm" | "md" | "lg";
  /** The accessible name of the ×. With it the field has a × while it has a value, and Escape empties it */
  clearLabel?: string;
  /** Called after the × emptied the field (onChange fires too) */
  onClear?: () => void;
  /** Extra class on the input itself; className goes on the wrapper */
  inputClassName?: string;
};

export function TextField({
  label,
  hint,
  error,
  prefix,
  suffix,
  size = "md",
  clearLabel,
  onClear,
  onKeyDown,
  className,
  inputClassName,
  id,
  type = "text",
  value,
  defaultValue,
  onChange,
  disabled,
  readOnly,
  ref,
  "aria-describedby": describedBy,
  ...rest
}: TextFieldProps) {
  const autoId = useId();
  const inputId = id ?? `${autoId}-input`;
  const messageId = `${autoId}-message`;
  const input = useRef<HTMLInputElement | null>(null);

  // The current text, for the × – follows value when controlled, the input itself otherwise
  const [own, setOwn] = useState(String(defaultValue ?? ""));
  const text = value !== undefined && value !== null ? String(value) : own;

  const invalid = Boolean(error) || rest["aria-invalid"] === true || rest["aria-invalid"] === "true";
  // Only text or elements count – error={true} marks the field invalid without leaving an empty line
  const message = shows(error) ? error : shows(hint) ? hint : null;

  // An uncontrolled field follows form.reset(), so the × doesn't stay for the old text
  useEffect(() => {
    const form = input.current?.form;
    if (!form || value !== undefined) return;
    const onReset = () => window.setTimeout(() => setOwn(input.current?.value ?? ""));
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [value]);
  const showClear = Boolean(clearLabel) && !disabled && !readOnly && text.length > 0;

  const clear = () => {
    const el = input.current;
    if (!el) return;
    // Sets the value the way typing would, so React's onChange runs for controlled fields too
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, "");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.focus();
    onClear?.();
  };

  return (
    <div
      className={["ui-tfc", className].filter(Boolean).join(" ")}
      data-size={size}
      data-invalid={invalid || undefined}
      data-disabled={disabled || undefined}
    >
      {/* React 19 hoists this into <head> once, no matter how many fields render */}
      <style href="ui-text-field-clean" precedence="default">
        {css}
      </style>
      {label != null && (
        <label className="ui-tfc__label" htmlFor={inputId}>
          {label}
        </label>
      )}
      {/* A click anywhere on the box – the prefix, the padding – puts the caret in the input */}
      <div
        className="ui-tfc__box"
        onPointerDown={(e) => {
          if (e.target === input.current || (e.target as HTMLElement).closest("button")) return;
          e.preventDefault();
          input.current?.focus();
        }}
      >
        {prefix != null && (
          <span className="ui-tfc__affix" data-side="start">
            {prefix}
          </span>
        )}
        <input
          {...rest}
          ref={(el) => {
            input.current = el;
            if (typeof ref === "function") ref(el);
            else if (ref) ref.current = el;
          }}
          id={inputId}
          className={["ui-tfc__input", inputClassName].filter(Boolean).join(" ")}
          type={type}
          value={value}
          defaultValue={defaultValue}
          disabled={disabled}
          readOnly={readOnly}
          aria-invalid={invalid || undefined}
          aria-describedby={[describedBy, message ? messageId : null].filter(Boolean).join(" ") || undefined}
          dir={rest.dir ?? "auto"}
          onKeyDown={(e) => {
            // Esc empties a clearable field, like a search field on macOS and iOS
            if (e.key === "Escape" && showClear) {
              e.preventDefault();
              clear();
            }
            onKeyDown?.(e);
          }}
          onChange={(e) => {
            if (value === undefined) setOwn(e.target.value);
            onChange?.(e);
          }}
        />
        {suffix != null && (
          <span className="ui-tfc__affix" data-side="end">
            {suffix}
          </span>
        )}
        {showClear && (
          <button type="button" className="ui-tfc__action" aria-label={clearLabel} onClick={clear}>
            <ClearIcon />
          </button>
        )}
      </div>
      {message && (
        <p className="ui-tfc__message" id={messageId} dir="auto" aria-live={shows(error) ? "polite" : undefined}>
          {message}
        </p>
      )}
    </div>
  );
}

/** Text or an element – not true, false, null or an empty string */
const shows = (v: ReactNode) => v != null && typeof v !== "boolean" && v !== "";

/* Icon: Hugeicons Free (MIT) */
function ClearIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
      <path d="M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25Zm3.53 12.22a.75.75 0 1 1-1.06 1.06L12 13.06l-2.47 2.47a.75.75 0 0 1-1.06-1.06L10.94 12 8.47 9.53a.75.75 0 0 1 1.06-1.06L12 10.94l2.47-2.47a.75.75 0 1 1 1.06 1.06L13.06 12l2.47 2.47Z" />
    </svg>
  );
}

/* ---------- Styles ---------- */

const css = /* css */ `
.ui-tfc {
  --h: 42px;
  --px: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  font-family: var(--aui-font);
  font-size: 14px;
  line-height: 20px;
  color: var(--aui-ink);
  -webkit-font-smoothing: antialiased;
}
.ui-tfc[data-size="sm"] { --h: 36px; --px: 11px; }
.ui-tfc[data-size="lg"] { --h: 52px; --px: 18px; }
@media (max-width: 639.98px) {
  .ui-tfc:not([data-size="lg"]) { --h: 44px; }
}
.ui-tfc__label { min-width: 0; font-weight: 550; overflow-wrap: anywhere; cursor: default; }

.ui-tfc__box {
  display: flex;
  align-items: center;
  gap: 10px;
  box-sizing: border-box;
  height: var(--h);
  min-width: 0;
  padding-inline: var(--px);
  border-radius: calc(var(--aui-radius) + 2px);
  background: var(--aui-surface);
  box-shadow: inset 0 0 0 1px var(--aui-border-strong);
  cursor: text;
  transition: box-shadow 140ms ease, background-color 140ms ease;
}
.ui-tfc__box:has(.ui-tfc__action) { padding-inline-end: 6px; }
.ui-tfc__box:hover { box-shadow: inset 0 0 0 1px var(--aui-muted); }
.ui-tfc__box:has(> .ui-tfc__input:focus) { outline: 2px solid var(--aui-focus); outline-offset: 1px; }
.ui-tfc[data-invalid] .ui-tfc__box { box-shadow: inset 0 0 0 1px var(--aui-danger); }
.ui-tfc[data-disabled] { opacity: 0.5; }
.ui-tfc[data-disabled] .ui-tfc__box { cursor: not-allowed; }

.ui-tfc__input {
  flex: 1 1 6em;
  min-width: 0;
  height: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  /* The box shows the focus */
  outline: 0;
  background: transparent;
  font: inherit;
  font-size: 16px;
  color: var(--aui-ink);
  text-overflow: ellipsis;
  -webkit-appearance: none;
  appearance: none;
}
.ui-tfc__input::placeholder { color: var(--aui-placeholder); opacity: 1; }
.ui-tfc__input:disabled { cursor: not-allowed; }
.ui-tfc__input[type="search"]::-webkit-search-cancel-button { display: none; }

.ui-tfc__affix { display: inline-flex; flex: none; align-items: center; min-width: 0; color: var(--aui-muted); white-space: nowrap; user-select: none; }
.ui-tfc__affix > svg { display: block; width: 18px; height: 18px; flex: none; }

.ui-tfc__action {
  display: grid;
  place-items: center;
  flex: none;
  width: calc(var(--h) - 12px);
  height: calc(var(--h) - 12px);
  max-width: 32px;
  max-height: 32px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: var(--aui-radius-sm);
  background: transparent;
  color: var(--aui-muted);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: background-color 140ms ease, color 140ms ease;
}
@media (max-width: 639.98px) {
  .ui-tfc__action { width: 44px; height: 44px; max-width: none; max-height: none; }
  .ui-tfc__box:has(.ui-tfc__action) { padding-inline-end: 0; }
}
.ui-tfc__action:hover { background: var(--site-hover); color: var(--aui-ink); }
.ui-tfc__action:active { background: var(--site-press); color: var(--aui-ink); }
.ui-tfc__action:focus-visible { outline: 2px solid var(--aui-focus); outline-offset: -2px; }
.ui-tfc__action svg { display: block; }

.ui-tfc__message { min-width: 0; margin: 0; font-size: 13px; line-height: 18px; color: var(--aui-muted); overflow-wrap: anywhere; }
.ui-tfc[data-invalid] .ui-tfc__message { color: var(--aui-danger); }

@media (forced-colors: active) {
  .ui-tfc__box { border: 1px solid CanvasText; }
}
@media (prefers-reduced-motion: reduce) {
  .ui-tfc__box, .ui-tfc__action { transition: none; }
}
`;
