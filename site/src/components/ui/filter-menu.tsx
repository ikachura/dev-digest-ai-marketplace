/*
 * Copied from affectUI (MIT, © 2026 Florian Höller (adfects)): https://github.com/flohoeller/affectui
 * components/filter-menu-clean.tsx at commit d694347c069ecfa20e52105bb5a4a71d8ed1d2a6
 * Changed: all colours are theme tokens; full width, groups side by side when there is room, all closed at the start; every
 * chip is shown and wraps, the "+N" and its measuring are gone; labels wrap; × 24 px, below 640 px 44 px; options of a
 * closed group are hidden from everyone; heights change in 160 ms; the focus moves on when a chip goes away; no keyboard
 * hints row, colour dots or uncontrolled state; every text is a prop.
 */
import { useId, useRef, useState, type KeyboardEvent } from "react";

export type FilterOption = { id: string; label: string };

export type FilterGroup = {
  id: string;
  label: string;
  options: FilterOption[];
  /** Put in front of the option on its chip, e.g. "Status: " */
  chipPrefix?: string;
};

/** Picked option ids per group id */
export type FilterValue = Record<string, string[]>;

export type FilterMenuProps = {
  groups: FilterGroup[];
  value: FilterValue;
  onChange: (value: FilterValue) => void;
  title: string;
  clearAllLabel: string;
  /** The accessible name of a chip's × */
  removeLabel: (chip: string) => string;
  /** At the end of a group's row while something in it is picked, e.g. "2 selected" */
  pickedLabel: (count: number) => string;
  className?: string;
};

type Row = { key: string; group: FilterGroup };

export function FilterMenu({ groups, value, onChange, title, clearAllLabel, removeLabel, pickedLabel, className }: FilterMenuProps) {
  const uid = useId();
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [focus, setFocus] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);

  const isOn = (g: string, o: string) => value[g]?.includes(o) ?? false;
  const toggle = (g: string, o: string) => {
    const cur = value[g] ?? [];
    onChange({ ...value, [g]: cur.includes(o) ? cur.filter((x) => x !== o) : [...cur, o] });
  };
  const toggleGroup = (g: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (!next.delete(g)) next.add(g);
      return next;
    });

  // Chips in the order of the groups and their options
  const chips = groups.flatMap((group) =>
    group.options.filter((o) => isOn(group.id, o.id)).map((option) => ({ group, option, label: `${group.chipPrefix ?? ""}${option.label}` })),
  );

  // Everything the arrow keys can reach, first to last
  const rows: Row[] = groups.flatMap((group, gi) => [
    { key: `g:${gi}`, group },
    ...(open.has(group.id) ? group.options.map((_, oi) => ({ key: `o:${gi}:${oi}`, group })) : []),
  ]);
  // One Tab stop for the list – the first row again when the remembered one is gone
  const stop = rows.some((r) => r.key === focus) ? focus : rows[0]?.key;

  const focusRow = (key: string | null | undefined) => {
    if (key) root.current?.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus();
  };

  // The × that had the focus goes away with its chip: the focus moves to the next one, or into the list after the last
  const removeChip = (i: number) => {
    const all = root.current?.querySelectorAll<HTMLElement>(".ui-fmc__chip-x");
    const next = all?.[i + 1] ?? all?.[i - 1];
    if (next) next.focus();
    else focusRow(stop);
    toggle(chips[i].group.id, chips[i].option.id);
  };
  const clearAll = () => {
    focusRow(stop);
    onChange({});
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = rows.findIndex((r) => r.key === stop);
    const row = rows[i];
    if (!row) return;
    const isOpen = open.has(row.group.id);
    if (e.key === "ArrowDown") focusRow(rows[Math.min(rows.length - 1, i + 1)].key);
    else if (e.key === "ArrowUp") focusRow(rows[Math.max(0, i - 1)].key);
    else if (e.key === "Home") focusRow(rows[0].key);
    else if (e.key === "End") focusRow(rows[rows.length - 1].key);
    else if (e.key === "ArrowRight") {
      if (!isOpen) toggleGroup(row.group.id);
    } else if (e.key === "ArrowLeft") {
      if (isOpen) toggleGroup(row.group.id);
      focusRow(`g:${groups.indexOf(row.group)}`);
    } else return; // Enter and Space press the focused button, as everywhere
    e.preventDefault();
  };

  return (
    <div ref={root} className={["ui-fmc", className].filter(Boolean).join(" ")}>
      {/* React 19 hoists this into <head> once, no matter how many menus render */}
      <style href="ui-filter-menu-clean" precedence="default">
        {css}
      </style>

      <div className="ui-fmc__head">
        <span className="ui-fmc__title" id={`${uid}-title`} dir="auto">
          {title}
        </span>
        <button type="button" className="ui-fmc__clear" disabled={chips.length === 0} onClick={clearAll}>
          {clearAllLabel}
        </button>
      </div>

      {chips.length > 0 && (
        <ul className="ui-fmc__chips">
          {chips.map((c, i) => (
            <li key={`${c.group.id}:${c.option.id}`} className="ui-fmc__chip">
              <span className="ui-fmc__chip-label" dir="auto">
                {c.label}
              </span>
              <button type="button" className="ui-fmc__chip-x" aria-label={removeLabel(c.label)} onClick={() => removeChip(i)}>
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="ui-fmc__groups" role="group" aria-labelledby={`${uid}-title`} onKeyDown={onKeyDown}>
        {groups.map((g, gi) => {
          const isOpen = open.has(g.id);
          const count = g.options.filter((o) => isOn(g.id, o.id)).length;
          const gKey = `g:${gi}`;
          return (
            <div key={g.id} className="ui-fmc__group" data-open={isOpen ? "" : undefined}>
              <button
                type="button"
                className="ui-fmc__group-head"
                data-key={gKey}
                data-picked={count > 0 ? "" : undefined}
                tabIndex={stop === gKey ? 0 : -1}
                aria-expanded={isOpen}
                aria-controls={`${uid}-${gi}`}
                onFocus={() => setFocus(gKey)}
                onClick={() => toggleGroup(g.id)}
              >
                <svg className="ui-fmc__chevron" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M4.5 6.25 8 9.75l3.5-3.5" />
                </svg>
                <span className="ui-fmc__group-label" dir="auto">
                  {g.label}
                </span>
                <span className="ui-fmc__group-count">{count > 0 ? pickedLabel(count) : g.options.length}</span>
              </button>
              {/* Opens and closes by animating its grid row from 0 to the content height */}
              <div className="ui-fmc__panel" id={`${uid}-${gi}`} role="group" aria-label={g.label}>
                <div className="ui-fmc__panel-inner">
                  {g.options.map((o, oi) => {
                    const key = `o:${gi}:${oi}`;
                    return (
                      <button
                        key={o.id}
                        type="button"
                        role="checkbox"
                        aria-checked={isOn(g.id, o.id)}
                        className="ui-fmc__option"
                        data-key={key}
                        tabIndex={isOpen && stop === key ? 0 : -1}
                        onFocus={() => setFocus(key)}
                        onClick={() => toggle(g.id, o.id)}
                      >
                        <span className="ui-fmc__box" aria-hidden="true">
                          <svg viewBox="0 0 16 16">
                            <path d="m4.25 8.25 2.5 2.5 5-5.5" />
                          </svg>
                        </span>
                        <span className="ui-fmc__option-label" dir="auto">
                          {o.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Styles ---------- */

const css = /* css */ `
.ui-fmc {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  border-radius: var(--aui-radius-lg);
  background: var(--aui-surface);
  box-shadow: var(--aui-shadow-card);
  font-family: var(--aui-font);
  font-size: 14px;
  line-height: 20px;
  color: var(--aui-ink);
  -webkit-font-smoothing: antialiased;
}
.ui-fmc *, .ui-fmc *::before, .ui-fmc *::after { box-sizing: border-box; }
:where(.ui-fmc) :where(button) { margin: 0; padding: 0; border: 0; background: none; font: inherit; color: inherit; text-align: start; cursor: pointer; -webkit-tap-highlight-color: transparent; }
:where(.ui-fmc) :where(svg) { display: block; flex: none; }
.ui-fmc button:focus-visible { outline: 2px solid var(--aui-focus); outline-offset: -2px; }

.ui-fmc__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 10px 8px 18px; }
.ui-fmc__title { min-width: 0; overflow-wrap: anywhere; font-weight: 600; }
.ui-fmc__clear { flex: none; min-height: 30px; padding: 0 10px; border-radius: var(--aui-radius); font-size: 13px; font-weight: 550; color: var(--aui-muted); transition: color 140ms ease, background-color 140ms ease; }
.ui-fmc__clear:hover:not(:disabled) { background: var(--site-hover); color: var(--aui-ink); }
.ui-fmc__clear:active:not(:disabled) { background: var(--site-press); }
.ui-fmc__clear:disabled { opacity: 0.5; cursor: default; }

/* Chips: all of them, on as many lines as they need */
.ui-fmc__chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0 18px 12px; list-style: none; }
.ui-fmc__chip { display: inline-flex; align-items: center; gap: 2px; min-width: 0; max-width: 100%; min-height: 28px; padding: 2px 2px 2px 10px; border-radius: var(--aui-radius-sm); background: var(--aui-subtle); box-shadow: inset 0 0 0 1px var(--aui-border-strong); font-size: 13px; line-height: 18px; font-weight: 550; }
.ui-fmc__chip-label { min-width: 0; overflow-wrap: anywhere; }
.ui-fmc__chip-x { display: grid; place-items: center; flex: none; width: 24px; height: 24px; border-radius: calc(var(--aui-radius-sm) - 2px); color: var(--aui-muted); transition: background-color 140ms ease, color 140ms ease; }
.ui-fmc__chip-x:hover { background: var(--site-press); color: var(--aui-ink); }
.ui-fmc__chip-x:active { background: var(--aui-ink); color: var(--aui-surface); }
.ui-fmc__chip-x svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; }

/* Groups: side by side while each has 220 px, under each other otherwise */
.ui-fmc__groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr)); align-items: start; gap: 2px 6px; padding: 6px; border-top: 1px solid var(--aui-border); }
.ui-fmc__group { min-width: 0; }
.ui-fmc__group-head { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 36px; padding: 6px 12px 6px 8px; border-radius: var(--aui-radius); transition: background-color 140ms ease; }
.ui-fmc__group-head:hover { background: var(--site-hover); }
.ui-fmc__group-head:active { background: var(--site-press); }
.ui-fmc__chevron { width: 18px; height: 18px; fill: none; stroke: var(--aui-muted); stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; transform: rotate(-90deg); transition: transform 160ms var(--aui-ease); }
.ui-fmc__group[data-open] .ui-fmc__chevron { transform: none; }
.ui-fmc__group-label { min-width: 0; font-weight: 550; overflow-wrap: anywhere; }
.ui-fmc__group-count { flex: none; margin-inline-start: auto; font-size: 13px; line-height: 18px; color: var(--aui-muted); font-variant-numeric: tabular-nums; }
.ui-fmc__group-head[data-picked] .ui-fmc__group-count { color: var(--site-accent); font-weight: 550; }

/* A closed group is invisible, so its options are neither seen, read out nor reached */
.ui-fmc__panel { display: grid; grid-template-rows: 0fr; visibility: hidden; transition: grid-template-rows 160ms var(--aui-ease), visibility 160ms; }
.ui-fmc__group[data-open] .ui-fmc__panel { grid-template-rows: 1fr; visibility: visible; }
.ui-fmc__panel-inner { display: grid; grid-template-columns: minmax(0, 1fr); min-height: 0; max-height: 320px; overflow: hidden; }
/* A long list scrolls inside the open group, so the card keeps a sane height */
.ui-fmc__group[data-open] .ui-fmc__panel-inner { overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--site-thumb) transparent; }

.ui-fmc__option { display: flex; align-items: flex-start; gap: 10px; width: 100%; min-height: 34px; padding: 7px 10px 7px 34px; border-radius: var(--aui-radius); transition: background-color 140ms ease; }
.ui-fmc__option:hover { background: var(--site-hover); }
.ui-fmc__option:active { background: var(--site-press); }
.ui-fmc__option-label { min-width: 0; overflow-wrap: anywhere; }
.ui-fmc__box { display: grid; place-items: center; flex: none; width: 18px; height: 18px; margin-top: 1px; border-radius: 5px; background: var(--aui-surface); box-shadow: inset 0 0 0 1.5px var(--aui-border-strong); transition: background-color 140ms ease, box-shadow 140ms ease; }
.ui-fmc__box svg { width: 15px; height: 15px; fill: none; stroke: var(--aui-on-primary); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; opacity: 0; }
.ui-fmc__option[aria-checked="true"] .ui-fmc__box { background: var(--aui-primary); box-shadow: none; }
.ui-fmc__option[aria-checked="true"] .ui-fmc__box svg { opacity: 1; }

@media (max-width: 639.98px) {
  .ui-fmc__clear, .ui-fmc__group-head { min-height: 44px; }
  .ui-fmc__option { align-items: center; min-height: 44px; }
  .ui-fmc__box { margin-top: 0; }
  .ui-fmc__chip { min-height: 44px; padding-block: 0; padding-inline-end: 0; }
  .ui-fmc__chip-label { padding-block: 6px; }
  .ui-fmc__chip-x { width: 44px; height: 44px; }
}
@media (forced-colors: active) {
  .ui-fmc, .ui-fmc__chip, .ui-fmc__box { border: 1px solid CanvasText; }
  .ui-fmc__option[aria-checked="true"] .ui-fmc__box svg { stroke: CanvasText; }
}
@media (prefers-reduced-motion: reduce) {
  .ui-fmc *, .ui-fmc *::before, .ui-fmc *::after { transition: none !important; }
}
`;
