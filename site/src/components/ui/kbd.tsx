/*
 * Copied from affectUI (MIT, © 2026 Florian Höller (adfects)): https://github.com/flohoeller/affectui
 * components/kbd-clean.tsx at commit d694347c069ecfa20e52105bb5a4a71d8ed1d2a6
 * Changed: only the 12 px size; only the keys the site shows; the spoken name is the label prop, and without it the chip is
 * hidden from screen readers.
 */
import { useSyncExternalStore, type ComponentPropsWithRef } from "react";

export type KbdKey = "mod" | "enter" | "esc" | "up" | "down";

export type KbdProps = Omit<ComponentPropsWithRef<"kbd">, "children" | "aria-label"> & {
  /** One key or a combo in one chip, e.g. "esc" or ["mod", "K"]. "mod" is ⌘ on a Mac and Ctrl everywhere else */
  keys: KbdKey | (string & {}) | readonly string[];
  /** What a screen reader says. Leave it out where the text around already names the shortcut */
  label?: string;
};

export function Kbd({ keys, label, className, ...rest }: KbdProps) {
  const mac = useSyncExternalStore(noop, isMac, () => false);
  const list = typeof keys === "string" ? [keys] : keys;
  return (
    <>
      {/* React 19 hoists this into <head> once, no matter how many chips render */}
      <style href="ui-kbd-clean" precedence="default">
        {css}
      </style>
      <kbd className={["ui-kbdc", className].filter(Boolean).join(" ")} data-os={mac ? "mac" : "other"} aria-hidden={label ? undefined : true} {...rest}>
        <span className="ui-kbdc__keys" aria-hidden="true">
          {list.map((key, i) => (
            <span key={i} className="ui-kbdc__key">
              {glyph(key, mac)}
            </span>
          ))}
        </span>
        {label && <span className="ui-kbdc__sr">{label}</span>}
      </kbd>
    </>
  );
}

const NAMED: Record<string, readonly [mac: string, other: string]> = {
  mod: ["⌘", "Ctrl"],
  enter: ["↵", "↵"],
  esc: ["Esc", "Esc"],
  up: ["↑", "↑"],
  down: ["↓", "↓"],
};

const glyph = (key: string, mac: boolean) => NAMED[key]?.[mac ? 0 : 1] ?? (key.length === 1 ? key.toUpperCase() : key);

const noop = () => () => {};
const isMac = () => {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /mac|iphone|ipad|ipod/i.test(nav.userAgentData?.platform || nav.platform || nav.userAgent || "");
};

/* ---------- Styles ---------- */

const css = /* css */ `
/* The edge and tint follow the text around the chip, so it reads on any background */
.ui-kbdc {
  position: relative;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  min-width: 22px;
  height: 22px;
  margin: 0;
  padding: 0 6px;
  border-radius: var(--aui-radius-sm);
  background: color-mix(in srgb, currentColor 8%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 18%, transparent);
  font-family: var(--aui-font);
  font-size: 12px;
  font-weight: 550;
  font-style: normal;
  line-height: 1;
  white-space: nowrap;
  vertical-align: middle;
  -webkit-font-smoothing: antialiased;
  user-select: none;
}
.ui-kbdc__keys { display: inline-flex; align-items: center; gap: 2px; direction: ltr; unicode-bidi: isolate; }
.ui-kbdc[data-os="other"] .ui-kbdc__keys { gap: 4px; }
.ui-kbdc__sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }

@media (forced-colors: active) {
  .ui-kbdc { border: 1px solid CanvasText; }
}
`;
