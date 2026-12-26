import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseAst } from "vite";
import { describe, expect, it } from "vitest";
import { strings } from "./strings.ts";

const SITE = resolve(import.meta.dirname, "..");
const SRC = join(SITE, "src");

interface Node {
  type: string;
  start: number;
  [key: string]: unknown;
}

const TEXT_ATTRIBUTES = new Set([
  "aria-label",
  "aria-description",
  "aria-placeholder",
  "aria-roledescription",
  "aria-valuetext",
  "title",
  "placeholder",
  "alt",
]);
const REQUEST_GLOBALS = new Set(["XMLHttpRequest", "WebSocket", "EventSource", "sendBeacon", "importScripts"]);
const HTML_WRITERS = new Set(["innerHTML", "outerHTML", "insertAdjacentHTML", "srcdoc", "srcDoc"]);

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && typeof (value as Node).type === "string";

function visit(node: Node, check: (node: Node) => void): void {
  check(node);
  for (const value of Object.values(node)) {
    for (const child of Array.isArray(value) ? value : [value]) if (isNode(child)) visit(child, check);
  }
}

/** Texts that an expression can put on the screen: literals, templates and the branches of conditions. */
function textsOf(node: unknown): string[] {
  if (!isNode(node)) return [];
  switch (node.type) {
    case "JSXText":
    case "Literal":
      return typeof node.value === "string" ? [node.value] : [];
    case "TemplateLiteral":
      return (node.quasis as { value: { raw: string } }[]).map((part) => part.value.raw);
    case "JSXExpressionContainer":
    case "ParenthesizedExpression":
      return textsOf(node.expression);
    case "ConditionalExpression":
      return [...textsOf(node.consequent), ...textsOf(node.alternate)];
    case "LogicalExpression": // the left side of && is a condition
      return [...(node.operator === "&&" ? [] : textsOf(node.left)), ...textsOf(node.right)];
    case "BinaryExpression": // comparisons are not text
      return node.operator === "+" ? [...textsOf(node.left), ...textsOf(node.right)] : [];
    default:
      return [];
  }
}

const hasLetters = (text: string) => /\p{L}/u.test(text);

/** Problems of one source file as "rule: detail". */
function problemsOf(code: string): string[] {
  const problems: string[] = [];
  visit(parseAst(code, { lang: "tsx" }) as unknown as Node, (node) => {
    if (node.type === "JSXElement" || node.type === "JSXFragment") {
      const tag = (node.openingElement as Node | undefined)?.name as Node | undefined;
      if (tag?.name === "style") return; // CSS of a component
      const texts = (node.children as Node[]).flatMap(textsOf).filter(hasLetters);
      problems.push(...texts.map((text) => `text: ${text.trim()}`));
    }
    if (node.type === "JSXAttribute") {
      const name = String((node.name as Node).name);
      if (TEXT_ATTRIBUTES.has(name)) {
        problems.push(...textsOf(node.value).filter(hasLetters).map((text) => `text: ${name}=${text}`));
      }
      if (name === "dangerouslySetInnerHTML" || HTML_WRITERS.has(name)) problems.push(`html: ${name}`);
    }
    if (node.type === "CallExpression") {
      const callee = node.callee as Node;
      const called = callee.type === "MemberExpression" ? (callee.property as Node) : callee;
      if (called.name === "fetch") problems.push("request: fetch");
    }
    if (node.type === "Identifier") {
      const name = String(node.name);
      if (REQUEST_GLOBALS.has(name)) problems.push(`request: ${name}`);
      if (name === "dangerouslySetInnerHTML" || HTML_WRITERS.has(name)) problems.push(`html: ${name}`);
    }
  });
  return problems;
}

const sources = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path) && !path.startsWith("test/"))
  .map((path) => ({ path, code: readFileSync(join(SRC, path), "utf8") }));

function found(rule: string, allowed: string | null, only = /./): string[] {
  return sources
    .filter(({ path }) => path !== allowed && only.test(path))
    .flatMap(({ path, code }) => problemsOf(code).map((problem) => ({ path, problem })))
    .filter(({ problem }) => problem.startsWith(`${rule}: `))
    .map(({ path, problem }) => `${path} ${problem}`);
}

describe("the guard itself", () => {
  it.each([
    ["<p>Hello</p>", "text: Hello"],
    ['<p>{open ? "Close" : name}</p>', "text: Close"],
    ['<p>{open && "Close"}</p>', "text: Close"],
    ["<p>{`Part of ${plugin}`}</p>", "text: Part of"],
    ['<button aria-label="Close" />', "text: aria-label=Close"],
    ['<input placeholder={"Type " + name} />', "text: placeholder=Type "],
    ["window.fetch(url)", "request: fetch"],
    ["new WebSocket(url)", "request: WebSocket"],
    ["<div dangerouslySetInnerHTML={{ __html }} />", "html: dangerouslySetInnerHTML"],
    ["node.innerHTML = text", "html: innerHTML"],
  ])("finds the problem in %s", (code, problem) => {
    expect(problemsOf(code)).toContain(problem);
  });

  it("accepts texts from strings.ts, class names, symbols and CSS", () => {
    const code =
      '<p className="card" title={strings.a}>{strings.b} · {state === "failed" && <Kbd keys="mod+k" />}<style>{`.card { color: red }`}</style></p>';
    expect(problemsOf(code)).toEqual([]);
  });

  it("reads the real sources", () => {
    expect(sources.map(({ path }) => path)).toContain("lib/catalog.tsx");
  });
});

describe("sources", () => {
  it("keep every interface text in strings.ts", () => {
    expect(found("text", null, /\.tsx$/)).toEqual([]);
  });

  it("make requests only in lib/catalog.tsx", () => {
    expect(found("request", "lib/catalog.tsx")).toEqual([]);
  });

  it("write HTML only in components/Markdown.tsx", () => {
    expect(found("html", "components/Markdown.tsx")).toEqual([]);
  });
});

describe("empty, not found and error states", () => {
  it.each([
    ["empty catalog", strings.empty.text],
    ["nothing found", strings.search.nothingFound("query")],
    ["nothing found with filters", strings.search.nothingFound("")],
    ["no releases", strings.whatsNew.emptyText],
    ["not found", strings.notFound.text],
    ["load error", strings.problem.errorText],
    ["updated", strings.problem.updatedText],
    ["text not loaded", strings.entry.textError],
  ])("%s: the text is one sentence", (_, text) => {
    expect(text).toMatch(/^[^.!?]+\.$/);
  });
});

describe("index.html", () => {
  const page = new DOMParser().parseFromString(readFileSync(join(SITE, "index.html"), "utf8"), "text/html");

  it("starts in English and dark, with the theme script before every other script and style", () => {
    expect(page.documentElement.lang).toBe("en");
    expect(page.documentElement.dataset.theme).toBe("dark");
    const loaded = page.querySelector("script, style, link[rel=stylesheet]")!;
    expect(loaded.getAttribute("src")).toBe("/theme-init.js");
    expect(["async", "defer", "type"].filter((name) => loaded.hasAttribute(name))).toEqual([]);
  });

  it("has no address outside the site and the texts of strings.ts", () => {
    const addresses = [...page.querySelectorAll("[src], [href]")].map(
      (element) => element.getAttribute("src") ?? element.getAttribute("href")!,
    );
    expect(addresses.filter((address) => /^(\/\/|[a-z]+:)/i.test(address) && address !== "data:,")).toEqual([]);
    expect(page.title).toBe(strings.site.name);
    expect(page.querySelector("meta[name=description]")?.getAttribute("content")).toBe(strings.site.description);
  });
});
