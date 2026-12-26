import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Vitest runs in site/
const SRC = join(process.cwd(), "src");
const UI = join(SRC, "components/ui");
const COMPONENTS = [
  "badge",
  "breadcrumb",
  "button",
  "card",
  "code-block",
  "dialog",
  "empty-state",
  "filter-menu",
  "kbd",
  "scroll-area",
  "segmented-control",
  "separator",
  "skeleton",
  "text-field",
];

const read = (path: string) => readFileSync(path, "utf8");
const withoutComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const uiFiles = readdirSync(UI).filter((name) => name.endsWith(".tsx") && !name.endsWith(".test.tsx"));
const cssFiles = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".css"));
const themeCss = withoutComments(read(join(SRC, "styles/theme.css")));

const styled = [
  ...uiFiles.map((name) => ({ name, text: withoutComments(read(join(UI, name))) })),
  ...cssFiles.map((name) => ({ name, text: withoutComments(read(join(SRC, name))) })),
];

/** Hex, colour functions with numbers, and named colours as values. Tokens, system colours and color-mix() may stay. */
function literalColours(text: string): string[] {
  const found = text.match(/#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})\b|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch)a?\([^)]*\)/gi) ?? [];
  const declarations = text.match(/(?:color|background|border|outline|shadow|fill|stroke)[\w-]*\s*[:=]\s*[^;{}\n]+/gi) ?? [];
  const named = declarations.filter((d) => /[\s:"'(,](?:white|black|red|green|blue|gr[ae]y|orange|yellow|purple|pink|silver|navy|teal)\b(?!-)/i.test(d));
  return [...found, ...named];
}

function longDurations(text: string): string[] {
  return [...text.matchAll(/(?<![\w.-])(\d*\.?\d+)(ms|s)\b/g)].filter((m) => Number(m[1]) * (m[2] === "s" ? 1000 : 1) > 200).map((m) => m[0]);
}

function smallText(text: string): string[] {
  const sizes = [...text.matchAll(/(?:font-size|--fs|--site-text-[\w-]+)\s*:\s*(\d*\.?\d+)(px|rem)\b/g), ...text.matchAll(/\bfont:[^;]*?(\d*\.?\d+)(px|rem)\b/g)];
  return sizes.filter((m) => Number(m[1]) * (m[2] === "rem" ? 16 : 1) < 12).map((m) => m[0]);
}

describe("affectUI copies", () => {
  it("are exactly the components the design names", () => {
    expect(uiFiles.sort()).toEqual(COMPONENTS.map((name) => `${name}.tsx`));
  });

  it.each(COMPONENTS)("%s names its origin and imports only react", (name) => {
    const text = read(join(UI, `${name}.tsx`));
    const origin = text.slice(0, text.indexOf("*/"));
    expect(origin).toContain("https://github.com/flohoeller/affectui");
    expect(origin).toContain(`components/${name}-clean.tsx at commit d694347c069ecfa20e52105bb5a4a71d8ed1d2a6`);
    expect(origin).toContain("Changed:");
    expect([...text.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]).filter((m) => m !== "react")).toEqual([]);
    expect(text).not.toContain("use client");
  });

  it("have their licence on the published site", () => {
    const notice = read(join(process.cwd(), "public/licences.txt"));
    expect(notice).toContain("Copyright (c) 2026 Florian Höller (adfects)");
    expect(notice).toContain("https://github.com/flohoeller/affectui");
    expect(notice).toContain("d694347c069ecfa20e52105bb5a4a71d8ed1d2a6");
    expect(notice).toContain('THE SOFTWARE IS PROVIDED "AS IS"');
  });
});

describe("styles", () => {
  it.each(styled.map((file) => [file.name, file.text]))("%s follows the colour, motion and text size rules", (name, text) => {
    if (name !== join("styles", "theme.css")) expect(literalColours(text)).toEqual([]);
    expect(longDurations(text)).toEqual([]);
    expect(text).not.toMatch(/\binfinite\b/);
    expect(smallText(text)).toEqual([]);
  });

  it("the guard itself notices each kind of mistake", () => {
    expect(literalColours("a { color: #fff; background: rgba(0, 0, 0, 0.1); border: 1px solid white }")).toHaveLength(3);
    expect(literalColours("a { color: var(--aui-ink); border: 1px solid CanvasText; background: color-mix(in srgb, currentColor 8%, transparent) }")).toEqual([]);
    expect(longDurations("transition: a 200ms, b 0.2s, c 201ms, d .3s, e 1s")).toEqual(["201ms", ".3s", "1s"]);
    expect(smallText("a { font-size: 11px } b { font-size: 0.7rem } c { font-size: 12px }")).toHaveLength(2);
  });

  it("only uses tokens that exist", () => {
    const defined = new Set([...themeCss.matchAll(/(--(?:aui|site)-[\w-]+)\s*:/g)].map((m) => m[1]));
    const missing = styled.flatMap(({ name, text }) => [...text.matchAll(/var\((--(?:aui|site)-[\w-]+)/g)].filter((m) => !defined.has(m[1])).map((m) => `${name}: ${m[1]}`));
    expect(missing).toEqual([]);
  });
});

/* ---------- Contrast ---------- */

function tokens(theme: "dark" | "light"): Record<string, string> {
  const block = [...themeCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1].includes(`[data-theme="${theme}"]`));
  if (!block) throw new Error(`theme.css has no ${theme} block`);
  return Object.fromEntries([...block[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

function luminance(hex: string): number {
  if (!/^#[\da-f]{6}$/i.test(hex)) throw new Error(`not a solid colour: ${hex}`);
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const RAISED = ["--site-page", "--aui-surface", "--aui-overlay", "--aui-subtle"];
const FILLS = [...RAISED, "--site-hover", "--site-press"];
const TEXT: [string, string[]][] = [
  ["--aui-ink", FILLS],
  ["--aui-muted", FILLS],
  ["--aui-placeholder", FILLS],
  ["--aui-primary", [...RAISED, "--site-hover"]],
  ["--site-accent-hover", [...RAISED, "--site-hover"]],
  ["--site-accent-press", RAISED],
  ["--aui-on-primary", ["--aui-primary", "--site-accent-hover", "--site-accent-press"]],
  ["--aui-success", [...RAISED, "--aui-success-soft"]],
  ["--aui-warning", [...RAISED, "--aui-warning-soft"]],
  ["--aui-danger", [...RAISED, "--aui-danger-soft"]],
  ["--aui-info", [...RAISED, "--aui-info-soft"]],
  ["--site-mark-ink", ["--site-mark"]],
];
const SHAPES: [string, string[]][] = [
  ["--aui-border-strong", FILLS],
  ["--aui-focus", FILLS],
  ["--site-thumb", RAISED],
  ["--site-thumb-hover", RAISED],
];

describe.each(["dark", "light"] as const)("%s theme contrast", (theme) => {
  const t = tokens(theme);
  const tooLow = (pairs: [string, string[]][], least: number) =>
    pairs.flatMap(([front, backs]) => backs.map((back) => ({ pair: `${front} on ${back}`, ratio: contrast(t[front], t[back]) }))).filter(({ ratio }) => ratio < least);

  it("text has at least 4.5:1", () => expect(tooLow(TEXT, 4.5)).toEqual([]));
  it("field edges, icons, focus and scroll thumb have at least 3:1", () => expect(tooLow(SHAPES, 3)).toEqual([]));
  it("has one raised surface for cards and windows", () => expect(t["--aui-overlay"]).toBe(t["--aui-surface"]));
  it("defines every colour of the other theme", () => {
    expect(Object.keys(t).sort()).toEqual(Object.keys(tokens(theme === "dark" ? "light" : "dark")).sort());
  });
});
