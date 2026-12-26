#!/usr/bin/env node
/**
 * Builds the data files of the catalog site from this repository:
 * index.json, releases.json, stats.json and bodies/ (shapes: site/src/types.ts).
 *
 *   node scripts/build-index.mjs [--root <repo>] [--out <dir>]
 *
 * Every repository file is untrusted text: it is read as data, never run, and never through a symbolic link.
 * Problems are collected; the output folder is changed only when there are no errors.
 */
import { execFileSync } from "node:child_process";
import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync,
} from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const REPO_URL = "https://github.com/ikachura/dev-digest-ai-marketplace";
const MARKETPLACE_FILE = ".claude-plugin/marketplace.json";
const OUTPUTS = ["bodies", "releases.json", "stats.json", "index.json"];
const STATUSES = ["experimental", "approved", "deprecated"];
/** Keys that replace or extend the default component folders; this script reads only the default folders. */
const CUSTOM_COMPONENT_KEYS = ["skills", "agents", "commands", "hooks", "mcpServers"];
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

/** A problem in one file that stops the build. */
class FileError extends Error {
  constructor(file, reason) {
    super(reason);
    this.file = file;
  }
}

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value) => typeof value === "string" && value.trim() !== "";
const compareText = (a, b) => {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  if (x !== y) return x < y ? -1 : 1;
  return a === b ? 0 : a < b ? -1 : 1;
};

// --- Git ------------------------------------------------------------------------------------------------------------

function readGit(root) {
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: "0" };
  // Set inside git hooks; they would point git at another repository.
  for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_PREFIX"]) delete env[key];
  const git = (...args) => {
    try {
      return execFileSync("git", args, {
        cwd: root, env, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (error) {
      const detail = String(error.stderr || error.message).trim().split("\n")[0];
      throw new FileError(".git", `git ${args[0]} failed: ${detail}`);
    }
  };
  if (realpathSync.native(git("rev-parse", "--show-toplevel").trim()) !== root) {
    throw new FileError(".git", "the root folder is not the top of a git repository");
  }
  const sha = git("rev-parse", "--verify", "HEAD^{commit}").trim();
  if (git("rev-parse", "--is-shallow-repository").trim() !== "false") {
    throw new FileError(".git", "the checkout is shallow, so the release tags cannot be read; fetch the full history with tags");
  }
  return {
    sha,
    dirty: git("status", "--porcelain", "--untracked-files=normal") !== "",
    tags: new Set(git("tag", "--list").split("\n").filter(Boolean)),
    files: git("ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0").filter(Boolean),
  };
}

// --- Files ----------------------------------------------------------------------------------------------------------

function createRepo(root, tracked) {
  // Deleted files stay in git's list until the deletion is committed.
  const listed = [...new Set(tracked)].filter((path) => lstatSync(join(root, path), { throwIfNoEntry: false }));
  const files = new Set(listed);
  const checked = new Map();

  /** "file" | "directory" | "missing"; throws for a symbolic link anywhere on the way and for anything else. */
  function kind(path) {
    if (path === "." || path === "") return "directory";
    const known = checked.get(path);
    if (known) return known;
    const parent = kind(posix.dirname(path));
    let result = "missing";
    if (parent === "directory") {
      const stat = lstatSync(join(root, path), { throwIfNoEntry: false });
      if (stat?.isSymbolicLink()) throw new FileError(path, "is a symbolic link; symbolic links are not allowed");
      if (stat && !stat.isFile() && !stat.isDirectory()) throw new FileError(path, "is not a regular file");
      if (stat) result = stat.isFile() ? "file" : "directory";
    }
    checked.set(path, result);
    return result;
  }

  /** The text of a file, or null when it does not exist. */
  function read(path) {
    const found = kind(path);
    if (found === "directory") throw new FileError(path, "is a directory, a file is expected");
    if (found === "missing" || !files.has(path)) return null;
    const full = join(root, path);
    if (realpathSync.native(full) !== full) throw new FileError(path, "its real path is another path");
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(full)).replace(/\r\n?/g, "\n");
    } catch (error) {
      throw new FileError(path, `cannot be read: ${error instanceof TypeError ? "not valid UTF-8" : error.code}`);
    }
  }

  function readRequired(path) {
    const text = read(path);
    if (text === null) throw new FileError(path, "is missing");
    return text;
  }

  function parseObject(path, text) {
    let value;
    try {
      value = JSON.parse(text);
    } catch (error) {
      throw new FileError(path, `is not valid JSON: ${error.message}`);
    }
    if (!isObject(value)) throw new FileError(path, "must be a JSON object");
    return value;
  }

  return {
    kind,
    read,
    readJson: (path) => parseObject(path, readRequired(path)),
    readOptionalJson: (path) => {
      const text = read(path);
      return text === null ? null : parseObject(path, text);
    },
    readRequired,
    /** Paths of all files under a directory, relative to it. Files that git ignores are not part of the repository. */
    list: (directory) => listed.filter((path) => path.startsWith(`${directory}/`)).map((path) => path.slice(directory.length + 1)),
    has: (path) => files.has(path),
  };
}

// --- Frontmatter ----------------------------------------------------------------------------------------------------

const ESCAPES = { '"': '"', "\\": "\\", "/": "/", n: "\n", t: "\t", r: "\r", 0: "\0", " ": " " };

/** Splits at commas that are not inside brackets or quotes. */
function splitList(text) {
  const parts = [];
  let depth = 0;
  let quote = "";
  let current = "";
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quote === '"' && char === "\\" && i + 1 < text.length) {
      current += char + text[i + 1];
      i += 1;
      continue;
    }
    if (quote) {
      if (char === quote) quote = "";
    } else if ((char === '"' || char === "'") && current.trim() === "") quote = char;
    else if (char === "(" || char === "[" || char === "{") depth += 1;
    else if (char === ")" || char === "]" || char === "}") depth = Math.max(0, depth - 1);
    if (char === "," && depth === 0 && !quote) {
      parts.push(current.trim());
      current = "";
    } else current += char;
  }
  parts.push(current.trim());
  return parts.filter(Boolean);
}

/** Joins lines like YAML does: a line break is a space, an empty line is a line break. */
function foldLines(lines) {
  let out = "";
  let breaks = 0;
  for (const line of lines) {
    const text = line.trim();
    if (text === "") breaks += 1;
    else {
      out += out === "" ? text : (breaks ? "\n".repeat(breaks) : " ") + text;
      breaks = 0;
    }
  }
  return out;
}

/** A quoted or plain scalar that may go on over several lines. */
function parseScalar(lines, fail) {
  const text = foldLines(lines);
  const quote = text[0];
  if (quote === '"' || quote === "'") {
    let out = "";
    let i = 1;
    for (; i < text.length; i += 1) {
      if (text[i] === quote) {
        if (quote === "'" && text[i + 1] === "'") i += 1;
        else break;
      }
      if (quote === '"' && text[i] === "\\") {
        i += 1;
        const hex = { x: 2, u: 4, U: 8 }[text[i]];
        if (hex) {
          const digits = text.slice(i + 1, i + 1 + hex);
          const code = /^[0-9A-Fa-f]+$/.test(digits) && digits.length === hex ? parseInt(digits, 16) : Infinity;
          if (code > 0x10ffff) fail("has a wrong escape sequence");
          out += String.fromCodePoint(code);
          i += hex;
        } else if (Object.hasOwn(ESCAPES, text[i] ?? "")) out += ESCAPES[text[i]];
        else fail("has a wrong escape sequence");
      } else out += text[i];
    }
    if (i >= text.length) fail("has a quote that is not closed");
    if (!/^(?:\s+#.*)?$/s.test(text.slice(i + 1))) fail("has text after the closing quote");
    return out;
  }
  // "- " and "? " start other YAML structures; the rest are YAML indicators that cannot start plain text.
  if (/^(?:[&*!%@`{}\[\]|>,]|[-?](?:\s|$))/.test(text)) fail("uses YAML syntax that this script does not read");
  const plain = foldLines(lines.map((line) => line.replace(/(^|\s)#.*$/, "")));
  return plain === "" || plain === "~" || plain === "null" ? null : plain;
}

function parseBlock(header, allLines) {
  const lines = allLines.filter((line) => !/^\S/.test(line)); // text in the first column is not part of the block
  const indentOf = (line) => line.length - line.trimStart().length;
  const base = Number(/\d/.exec(header)?.[0] ?? 0) || indentOf(lines.find((line) => line.trim() !== "") ?? "");
  const content = lines.map((line) => line.slice(Math.min(base, indentOf(line))).trimEnd());
  if (header[0] === "|") return content.join("\n").trim();
  let out = "";
  let breaks = 0;
  let previousKept = false;
  for (const line of content) {
    if (line === "") {
      breaks += 1;
      continue;
    }
    const kept = /^\s/.test(line); // more indented lines keep their line breaks
    if (out !== "") out += kept || previousKept ? "\n".repeat(breaks + 1) : breaks ? "\n".repeat(breaks) : " ";
    out += line;
    breaks = 0;
    previousKept = kept;
  }
  return out.trim();
}

/** String, list of strings, or null for an empty value. */
function parseValue(first, rest, fail) {
  if (/^[|>](?:[+-]?\d?|\d[+-])(?:\s+#.*)?$/.test(first)) return parseBlock(first.split(/\s/)[0], rest);
  const more = rest.filter((line) => line.trim() !== "" && !/^\s*#/.test(line));
  const start = first.replace(/^#.*$/, "");
  if (start === "" && more.length === 0) return null;
  if (start === "" && /^\s*-(?:\s|$)/.test(more[0])) {
    const items = [];
    for (const line of more) {
      const item = /^\s*-\s+(.*)$/.exec(line);
      if (item) items.push([item[1]]);
      else if (/^\s*-$/.test(line)) fail("has an empty list item");
      else items.at(-1).push(line);
    }
    return items.map((lines) => parseScalar(lines, fail)).filter((item) => item !== null);
  }
  if (start === "" && /^\s*[A-Za-z0-9_-]+:(?:\s|$)/.test(more[0])) fail("must be text or a list, not a map");
  if (start.startsWith("[")) {
    const text = foldLines([start, ...more].map((line) => line.replace(/\s#.*$/, "")));
    if (!text.endsWith("]")) fail("has a list that is not closed");
    return splitList(text.slice(1, -1)).map((item) => parseScalar([item], fail)).filter((item) => item !== null);
  }
  return parseScalar(start === "" ? more : [start, ...rest], fail);
}

/** Reads only the wanted top-level keys; other keys and their nested values are skipped. */
function parseFrontmatter(file, text, wanted) {
  const lines = text.split("\n");
  if (lines[0].trimEnd() !== "---") throw new FileError(file, "has no frontmatter");
  const end = lines.findIndex((line, i) => i > 0 && line.trimEnd() === "---");
  if (end === -1) throw new FileError(file, "has frontmatter that is not closed");
  const values = new Map();
  let i = 1;
  while (i < end) {
    const line = lines[i];
    if (line.trim() === "" || line.startsWith("#")) {
      i += 1;
      continue;
    }
    const match = /^(?:([A-Za-z0-9_-]+)|"([^"]+)"|'([^']+)')\s*:(?:\s+(.*))?$/.exec(line);
    if (!match) throw new FileError(file, `frontmatter line ${i + 1} cannot be read`);
    const key = match[1] ?? match[2] ?? match[3];
    const rest = [];
    for (i += 1; i < end && /^(?:\s|$|-(?:\s|$)|#)/.test(lines[i]); i += 1) rest.push(lines[i]);
    if (!wanted.includes(key)) continue;
    const fail = (reason) => {
      throw new FileError(file, `frontmatter "${key}" ${reason}`);
    };
    if (values.has(key)) fail("is given twice");
    values.set(key, parseValue((match[4] ?? "").trim(), rest, fail));
  }
  return { values, body: lines.slice(end + 1).join("\n").replace(/^\n+/, "") };
}

// --- Markdown -------------------------------------------------------------------------------------------------------

/** Removes HTML comments from one line, but not inside `code`. `inComment` continues from the line before. */
function dropComments(line, inComment) {
  let out = "";
  let i = 0;
  while (i < line.length) {
    if (inComment) {
      const end = line.indexOf("-->", i);
      if (end === -1) return [out, true];
      i = end + 3;
      inComment = false;
    } else if (line.startsWith("<!--", i)) {
      inComment = true;
      i += 4;
    } else if (line[i] === "`") {
      const ticks = /^`+/.exec(line.slice(i))[0];
      let end = line.indexOf(ticks, i + ticks.length);
      while (end !== -1 && line[end + ticks.length] === "`") {
        while (line[end] === "`") end += 1;
        end = line.indexOf(ticks, end);
      }
      const next = end === -1 ? i + ticks.length : end + ticks.length;
      out += line.slice(i, next);
      i = next;
    } else {
      out += line[i];
      i += 1;
    }
  }
  return [out, inComment];
}

/** Lines of a document as "text" (without comments), "code" (inside a fence) or "fence". */
function scanMarkdown(markdown) {
  let fence = "";
  let inComment = false;
  return markdown.split("\n").map((raw) => {
    const marker = inComment ? null : /^\s*(?:(?:[-*+>]|\d+[.)])\s+)*(`{3,}|~{3,})(.*)$/.exec(raw);
    if (fence) {
      const closes = marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && marker[2].trim() === "";
      if (closes) fence = "";
      return { kind: closes ? "fence" : "code", raw, text: closes ? "" : raw };
    }
    if (marker && !(marker[1][0] === "`" && marker[2].includes("`"))) {
      fence = marker[1];
      return { kind: "fence", raw, text: "" };
    }
    let text;
    [text, inComment] = dropComments(raw, inComment);
    return { kind: "text", raw, text };
  });
}

function inlineToText(line) {
  const code = [];
  return line
    .replace(/[\uE000\uE001]/g, "")
    .replace(/(?<!`)(`+)(?!`)(.*?)(?<!`)\1(?!`)/g, (_, __, content) => `\uE000${code.push(content) - 1}\uE001`)
    .replace(/!?\[([^[\]]*)\]\([^()\s]*(?:\([^()]*\)[^()\s]*)*(?:\s+(?:"[^"]*"|'[^']*'))?\)/g, "$1")
    .replace(/!?\[([^[\]]*)\]\([^()\s]*(?:\([^()]*\)[^()\s]*)*(?:\s+(?:"[^"]*"|'[^']*'))?\)/g, "$1") // image in a link
    .replace(/!?\[([^[\]]+)\]\[[^[\]]*\]/g, "$1")
    .replace(/\\([!-/:-@[-`{-~])|\*+|~~|(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, "$1")
    .replace(/\uE000(\d+)\uE001/g, (_, i) => code[Number(i)]);
}

/** Documentation text for search: no markup and no comments; code stays. */
function markdownToText(markdown) {
  return scanMarkdown(markdown)
    .map(({ kind, text }) => {
      if (kind !== "text") return text;
      if (/^\s*\[[^\]]+\]:\s/.test(text)) return ""; // link definition
      if (/^[\s|:=*_-]*$/.test(text)) return ""; // table rule, heading underline, separator
      const table = /^\s*\|/.test(text) ? text.replaceAll("|", " ") : text;
      return inlineToText(table.replace(/^\s*(?:>\s*|[-*+]\s+|\d+[.)]\s+)*(?:\[[ xX]\]\s+)?(?:#{1,6}\s+)?/, ""));
    })
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

// --- Changelog ------------------------------------------------------------------------------------------------------

/** Negative when version a is lower than b, by the precedence rules of SemVer. */
function compareVersions(a, b) {
  const numeric = (x, y) => x.length - y.length || (x < y ? -1 : x > y ? 1 : 0);
  const [x, y] = [SEMVER.exec(a), SEMVER.exec(b)];
  for (let i = 1; i <= 3; i += 1) {
    const order = numeric(x[i], y[i]);
    if (order) return order;
  }
  if (!x[4] || !y[4]) return (x[4] ? 0 : 1) - (y[4] ? 0 : 1);
  const [p, q] = [x[4].split("."), y[4].split(".")];
  for (let i = 0; i < Math.min(p.length, q.length); i += 1) {
    const [pNumber, qNumber] = [/^\d+$/.test(p[i]), /^\d+$/.test(q[i])];
    if (pNumber !== qNumber) return pNumber ? -1 : 1;
    const order = pNumber ? numeric(p[i], q[i]) : p[i] < q[i] ? -1 : p[i] > q[i] ? 1 : 0;
    if (order) return order;
  }
  return p.length - q.length;
}

function isRealDate(text) {
  const date = new Date(`${text}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

/** Sections "## <version> … <date>". `warn` gets a reason for every version-like heading that is not read. */
function parseChangelog(markdown, warn) {
  const sections = [];
  let open = null;
  const lines = scanMarkdown(markdown);
  for (const [i, { kind, raw, text }] of lines.entries()) {
    const heading = kind === "text" ? /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/.exec(text) : null;
    if (!heading) {
      const underlined = kind === "text" && lines[i + 1]?.kind === "text" && /^ {0,3}(?:=+|-{2,})\s*$/.test(lines[i + 1].text);
      if (underlined && /^\s*\[?v?\d+\.\d/i.test(text)) warn(`heading "${text.trim()}" is not read: write it as "## <version>"`);
      open?.lines.push(raw);
      continue;
    }
    const level = heading[1].length;
    const title = (heading[2] ?? "").trim();
    // An optional link target after the version, "[1.0.0](https://…)", must not be searched for the date.
    const start = /^\[?v?(\d+\.\d[0-9A-Za-z.+-]*)\]?(?:\([^()\s]*\))?/i.exec(title);
    const isVersion = start !== null && level === 2 && SEMVER.test(start[1]);
    if (start && !isVersion) {
      warn(`heading "${title}" is not read: ${level === 2 ? "not a SemVer version" : "version headings must have level 2"}`);
    }
    if (level > 2) {
      open?.lines.push(raw);
      continue;
    }
    open = null;
    if (!isVersion) continue;
    const found = /(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)/.exec(title.slice(start[0].length))?.[0] ?? null;
    const date = found && isRealDate(found) ? found : null;
    if (found && !date) warn(`heading "${title}" has a date that does not exist`);
    if (sections.some(({ version }) => version === start[1])) warn(`version ${start[1]} has more than one section`);
    open = { version: start[1], date, lines: [] };
    sections.push(open);
  }
  return sections.map(({ version, date, lines: body }) => ({ version, date, markdown: body.join("\n").trim() }));
}

function compareReleases(a, b) {
  if (a.date !== b.date) {
    if (a.date === null || b.date === null) return a.date === null ? 1 : -1;
    return a.date < b.date ? 1 : -1;
  }
  return compareText(a.plugin, b.plugin) || compareVersions(b.version, a.version) || compareText(a.version, b.version);
}

// --- CODEOWNERS -----------------------------------------------------------------------------------------------------

function ownerPattern(pattern) {
  const body = pattern.replace(/^\//, "").replace(/\/$/, "");
  const anchored = pattern.startsWith("/") || body.includes("/");
  const source = body
    .split(/(\*\*\/|\/\*\*$|\*+|\?)/)
    .map((part) => {
      if (part === "**/") return "(?:.*/)?";
      if (part === "/**") return "/.*";
      if (/^\*+$/.test(part)) return "[^/]*";
      return part === "?" ? "[^/]" : part.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
    })
    .join("");
  // As on GitHub, "docs/*" means only the files directly in docs.
  const end = pattern.endsWith("/") ? "/.*" : anchored && /(?:^|\/)\*$/.test(body) ? "" : "(?:/.*)?";
  return new RegExp(`^${anchored ? "" : "(?:.*/)?"}${source}${end}$`);
}

/** A function that gives the owners of a path, or null. The last matching line wins. */
function readOwners(repo) {
  const file = [".github/CODEOWNERS", "CODEOWNERS", "docs/CODEOWNERS"].find((path) => repo.kind(path) !== "missing" && repo.has(path));
  const rules = [];
  for (const line of (file ? repo.readRequired(file) : "").split("\n")) {
    const [pattern, ...owners] = line.replace(/(^|\s)#.*$/, "").trim().split(/\s+/);
    if (pattern && !/^!|[[\]\\]/.test(pattern)) rules.push({ test: ownerPattern(pattern), owners });
  }
  return (path) => rules.findLast(({ test }) => test.test(path))?.owners.join(", ") || null;
}

// --- Plugin files ---------------------------------------------------------------------------------------------------

/** catalog.json of a plugin. Its format belongs to the marketplace checks; keys the site does not use are ignored. */
function readCatalogFile(repo, file, warn) {
  const data = repo.readJson(file);
  const fail = (reason) => {
    throw new FileError(file, reason);
  };
  if (!STATUSES.includes(data.status)) fail(`"status" must be one of ${STATUSES.join(", ")}`);

  const network = data.networkAccess;
  if (!isObject(network) || typeof network.used !== "boolean" || !isText(network.details)) {
    fail('"networkAccess" must have "used" (true or false) and "details" (text)');
  }
  const validSecret = (item) => isObject(item) && isText(item.name) && isText(item.purpose) && typeof item.required === "boolean";
  if (!Array.isArray(data.secrets) || !data.secrets.every(validSecret)) {
    fail('"secrets" must be a list of items with "name", "purpose" and "required"');
  }

  const channel = data.supportChannel ?? null;
  if (channel === null) warn('"supportChannel" is not provided');
  else if (!isObject(channel) || !isText(channel.label) || !isText(channel.url) || !/^https:\/\/\S+$/.test(channel.url)) {
    fail('"supportChannel" must have "label" and an https "url"');
  }

  const lastEval = data.lastEval ?? null;
  if (lastEval === null) warn('"lastEval" is not provided');
  else if (!isObject(lastEval) || !isRealDate(String(lastEval.date)) || !isText(lastEval.pluginVersion) || !SEMVER.test(lastEval.pluginVersion)) {
    fail('"lastEval" must have "date" (YYYY-MM-DD) and "pluginVersion"');
  }

  const deprecation = data.status === "deprecated" ? data.deprecation : null;
  if (data.status === "deprecated") {
    if (!isObject(deprecation) || !isText(deprecation.notice)) fail('a deprecated plugin needs "deprecation.notice"');
    if (deprecation.replacement != null && !isText(deprecation.replacement)) fail('"deprecation.replacement" must be text or null');
  } else if (data.deprecation != null) warn(`"deprecation" is ignored, because the status is "${data.status}"`);

  return {
    status: data.status,
    supportChannel: channel && { label: channel.label, url: channel.url },
    lastEval: lastEval && { date: lastEval.date, pluginVersion: lastEval.pluginVersion },
    networkAccess: { used: network.used, details: network.details },
    secrets: data.secrets.map(({ name, purpose, required }) => ({ name, purpose, required })),
    deprecation: deprecation && { notice: deprecation.notice, replacement: deprecation.replacement ?? null },
  };
}

function readDependencies(file, value, marketplace, catalogNames) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new FileError(file, '"dependencies" must be a list');
  return value.map((item) => {
    const given = typeof item === "string" ? { name: item } : item;
    if (!isObject(given) || !isText(given.name) || ![given.version, given.marketplace].every((v) => v == null || isText(v))) {
      throw new FileError(file, '"dependencies" has an item without a readable name, version or marketplace');
    }
    const at = given.name.indexOf("@");
    const name = at > 0 ? given.name.slice(0, at) : given.name;
    const from = given.marketplace ?? (at > 0 ? given.name.slice(at + 1) : marketplace);
    const own = from === marketplace;
    return { name: own ? name : `${name}@${from}`, range: given.version ?? null, inCatalog: own && catalogNames.has(name) };
  });
}

function readHooks(repo, file) {
  const data = repo.readOptionalJson(file);
  if (data === null) return [];
  const fail = (reason) => {
    throw new FileError(file, reason);
  };
  if (!isObject(data.hooks)) fail('needs an object "hooks"');
  return Object.entries(data.hooks).flatMap(([event, groups]) => {
    if (!Array.isArray(groups)) fail(`"${event}" must be a list`);
    return groups.flatMap((group) => {
      if (!isObject(group) || !Array.isArray(group.hooks)) fail(`"${event}" has an item without a list "hooks"`);
      if (group.matcher != null && typeof group.matcher !== "string") fail(`"${event}" has a matcher that is not text`);
      return group.hooks.map((hook) => {
        if (!isObject(hook) || !isText(hook.type)) fail(`"${event}" has a hook without "type"`);
        const args = hook.args ?? [];
        if (!Array.isArray(args) || !args.every((arg) => typeof arg === "string")) fail(`"${event}" has "args" that are not texts`);
        if (hook.type === "command" && !isText(hook.command)) fail(`"${event}" has a hook without "command"`);
        const detail = [hook.command, hook.url, hook.prompt, hook.tool].find(isText);
        const command = hook.type === "command" ? [detail, ...args].join(" ") : [hook.type, detail].filter(Boolean).join(": ");
        return { event, matcher: group.matcher || null, command };
      });
    });
  });
}

function readMcpServers(repo, file) {
  const data = repo.readOptionalJson(file);
  if (data === null) return [];
  const servers = Object.hasOwn(data, "mcpServers") ? data.mcpServers : data;
  if (!isObject(servers) || !Object.values(servers).every(isObject)) throw new FileError(file, "must be an object of servers");
  return Object.keys(servers).sort(compareText);
}

/** One skill or agent file: its common fields, the frontmatter values and the document. */
function readArtifact(repo, type, plugin, file) {
  const wanted = ["name", "description", "disable-model-invocation", "model", "tools", "disallowedTools"];
  const { values, body } = parseFrontmatter(file, repo.readRequired(file), wanted);
  for (const key of ["name", "description"]) {
    if (!isText(values.get(key))) throw new FileError(file, `frontmatter needs a text "${key}"`);
  }
  const name = values.get("name");
  checkName(file, name);
  const entry = {
    type, id: `${type}:${plugin}:${name}`, name, plugin,
    description: values.get("description").trim(),
    text: markdownToText(body), path: file, body: `bodies/${type}/${plugin}/${name}.json`,
  };
  return { entry, values, doc: { path: file, markdown: body } };
}

function readSkill(repo, plugin, directory) {
  const { entry, values, doc } = readArtifact(repo, "skill", plugin, `${directory}/SKILL.md`);
  const flag = values.get("disable-model-invocation") ?? "false";
  if (!/^(?:true|false)$/i.test(flag)) {
    throw new FileError(entry.path, 'frontmatter "disable-model-invocation" must be true or false');
  }
  const files = repo.list(directory).filter((path) => path !== "SKILL.md").sort(compareText);
  return { entry: { ...entry, files, userOnly: flag.toLowerCase() === "true" }, doc };
}

function readAgent(repo, plugin, file) {
  const { entry, values, doc } = readArtifact(repo, "agent", plugin, file);
  const toList = (value) => (typeof value === "string" ? splitList(value) : value) ?? null;
  const model = values.get("model") ?? null;
  if (Array.isArray(model)) throw new FileError(file, 'frontmatter "model" must be text');
  const tools = toList(values.get("tools"));
  return { entry: { ...entry, model, tools, disallowedTools: toList(values.get("disallowedTools")) ?? [] }, doc };
}

function checkName(file, name) {
  if (!NAME.test(name)) {
    throw new FileError(file, `the name "${name}" may have only letters, digits, ".", "_" and "-", and must start with a letter or digit`);
  }
}

function checkNoCustomComponents(file, data, where) {
  const custom = CUSTOM_COMPONENT_KEYS.filter((key) => data[key] !== undefined);
  if (custom.length > 0) {
    throw new FileError(file, `${where} sets ${custom.map((key) => `"${key}"`).join(", ")}; only the default component folders are read`);
  }
}

// --- Catalog --------------------------------------------------------------------------------------------------------

function buildCatalog(repo, git, builtAt) {
  const errors = [];
  const warnings = [];
  const attempt = (action) => {
    try {
      return action();
    } catch (error) {
      if (!(error instanceof FileError)) throw error;
      errors.push({ file: error.file, reason: error.message });
      return null;
    }
  };
  const finish = (result) => ({ errors, warnings, ...result });

  const market = attempt(() => {
    const data = repo.readJson(MARKETPLACE_FILE);
    if (!isText(data.name)) throw new FileError(MARKETPLACE_FILE, 'needs a text "name"');
    checkName(MARKETPLACE_FILE, data.name);
    if (!Array.isArray(data.plugins)) throw new FileError(MARKETPLACE_FILE, 'needs a list "plugins"');
    return data;
  });
  const ownersOf = attempt(() => readOwners(repo));
  if (!market || !ownersOf) return finish();

  const buildId = `${git.sha.slice(0, 7)}-${builtAt.toISOString().replace(/[-:.]/g, "")}`;
  const catalogNames = new Set(market.plugins.map((item) => item?.name));
  const isTagged = (plugin, version) => git.tags.has(`${plugin}--v${version}`);
  const entries = [];
  const releases = [];
  const bodies = new Map();
  const seen = new Map();

  const add = (entry, body) => {
    // Lower case: two paths that differ only in letter case are one file on some systems.
    const key = entry.body.toLowerCase();
    const other = seen.get(key);
    if (other) {
      errors.push({ file: entry.path, reason: `"${entry.id}" has the same ID or data file as "${other.id}" in ${other.path}` });
      return;
    }
    seen.set(key, entry);
    entries.push(entry);
    bodies.set(entry.body, { buildId, id: entry.id, ...body });
  };

  const readPlugin = (item) => {
    if (!isObject(item) || !isText(item.name)) throw new FileError(MARKETPLACE_FILE, 'has a plugin without "name"');
    const { name, source } = item;
    checkName(MARKETPLACE_FILE, name);
    const directory = `plugins/${name}`;
    if (typeof source !== "string" || !source.startsWith("./") || posix.normalize(source).replace(/\/$/, "") !== directory) {
      throw new FileError(MARKETPLACE_FILE, `the source of "${name}" must be "./${directory}" in this repository`);
    }
    checkNoCustomComponents(MARKETPLACE_FILE, item, `the plugin "${name}"`);
    if (repo.kind(directory) !== "directory") throw new FileError(directory, "the plugin directory is missing");

    const files = repo.list(directory);
    const linkErrors = errors.length;
    for (const file of files) {
      attempt(() => {
        if (repo.kind(`${directory}/${file}`) === "directory") {
          throw new FileError(`${directory}/${file}`, "is another git repository, not a regular file");
        }
      });
    }
    if (errors.length > linkErrors) return;

    const manifestFile = `${directory}/.claude-plugin/plugin.json`;
    const manifest = attempt(() => {
      const data = repo.readJson(manifestFile);
      const fail = (reason) => {
        throw new FileError(manifestFile, reason);
      };
      if (data.name !== name) fail(`"name" must be "${name}", as in ${MARKETPLACE_FILE}`);
      if (!isText(data.version) || !SEMVER.test(data.version)) fail('needs a SemVer "version"');
      if (!isText(data.description)) fail('needs a text "description"');
      checkNoCustomComponents(manifestFile, data, "the manifest");
      const keywords = data.keywords ?? [];
      if (!Array.isArray(keywords) || !keywords.every(isText)) fail('"keywords" must be a list of texts');
      const author = isObject(data.author) ? data.author.name : data.author;
      if (author != null && typeof author !== "string") fail('"author" must be text or have a text "name"');
      return {
        version: data.version, description: data.description.trim(), author: author?.trim() || null,
        keywords: [...new Set(keywords.map((word) => word.trim()))],
        dependencies: readDependencies(manifestFile, data.dependencies, market.name, catalogNames),
      };
    });

    const catalogFile = `${directory}/catalog.json`;
    const meta = attempt(() => readCatalogFile(repo, catalogFile, (reason) => warnings.push({ file: catalogFile, reason })));

    if (files.includes("SKILL.md")) {
      errors.push({ file: `${directory}/SKILL.md`, reason: "skills are read only from skills/<name>/SKILL.md" });
    }
    const skillFolders = new Set(files.map((file) => /^skills\/([^/]+)\//.exec(file)?.[1]).filter(Boolean));
    const skills = [...skillFolders].map((folder) => attempt(() => readSkill(repo, name, `${directory}/skills/${folder}`)));
    const agents = files.filter((file) => /^agents\/.*\.md$/i.test(file)).map((file) =>
      attempt(() => {
        const path = `${directory}/${file}`;
        if (file.split("/").length > 2) throw new FileError(path, "agents are read only from agents/<name>.md, not from subfolders");
        return readAgent(repo, name, path);
      }));
    const hooks = attempt(() => readHooks(repo, `${directory}/hooks/hooks.json`));
    const mcpServers = attempt(() => readMcpServers(repo, `${directory}/.mcp.json`));
    const commands = files
      .map((file) => /^commands\/(.+)\.md$/i.exec(file)?.[1].replaceAll("/", ":"))
      .filter(Boolean).sort(compareText);

    const readDoc = (file) => attempt(() => {
      const path = `${directory}/${file}`;
      const markdown = repo.read(path);
      if (markdown?.trim()) return { path, markdown };
      warnings.push({ file: path, reason: markdown === null ? "is missing" : "is empty" });
      return null;
    });
    const readme = readDoc("README.md");
    const changelog = readDoc("CHANGELOG.md");
    const compatibility = readDoc("COMPATIBILITY.md");

    const components = [...skills, ...agents].filter(Boolean);
    for (const { entry, doc } of components) add(entry, { doc });
    if (!manifest || !meta || !hooks || !mcpServers) return;

    if (manifest.keywords.length === 0) warnings.push({ file: manifestFile, reason: '"keywords" are not provided' });
    const owner = ownersOf(`${directory}/.claude-plugin/plugin.json`) ?? manifest.author;
    if (!owner) warnings.push({ file: directory, reason: "has no owner in CODEOWNERS and no author in its manifest" });
    if (changelog) {
      const sections = parseChangelog(changelog.markdown, (reason) => warnings.push({ file: changelog.path, reason }));
      if (!sections.some(({ version }) => version === manifest.version)) {
        warnings.push({ file: changelog.path, reason: `has no section for the current version ${manifest.version}` });
      }
      for (const { version, date, markdown } of sections) {
        releases.push({ plugin: name, version, date, tagged: isTagged(name, version), markdown, path: changelog.path });
      }
    }

    const refs = (type) => components
      .filter(({ entry }) => entry.type === type)
      .map(({ entry: { id, name: refName, description } }) => ({ id, name: refName, description }))
      .sort((a, b) => compareText(a.name, b.name));
    add({
      type: "plugin", id: `plugin:${name}:${name}`, name, plugin: name, description: manifest.description,
      text: readme ? markdownToText(readme.markdown) : "", path: directory, body: `bodies/plugin/${name}.json`,
      version: manifest.version, tagged: isTagged(name, manifest.version), status: meta.status, keywords: manifest.keywords,
      owner, supportChannel: meta.supportChannel, lastEval: meta.lastEval, networkAccess: meta.networkAccess,
      secrets: meta.secrets, deprecation: meta.deprecation, dependencies: manifest.dependencies,
      installCommand: `/plugin install ${name}@${market.name}`,
      contents: { skills: refs("skill"), agents: refs("agent"), hooks, commands, mcpServers },
    }, { readme, changelog, compatibility });
  };
  for (const item of market.plugins) attempt(() => readPlugin(item));

  const typeOrder = ["plugin", "skill", "agent"];
  entries.sort((a, b) =>
    typeOrder.indexOf(a.type) - typeOrder.indexOf(b.type) || compareText(a.name, b.name) || compareText(a.plugin, b.plugin));
  const count = (type) => entries.filter((entry) => entry.type === type).length;
  return finish({
    files: new Map([
      ...bodies,
      ["releases.json", { buildId, items: releases.sort(compareReleases) }],
      ["stats.json", { buildId, plugins: count("plugin"), skills: count("skill"), agents: count("agent") }],
      ["index.json", {
        buildId, schemaVersion: 1, builtAt: builtAt.toISOString(),
        commit: { sha: git.sha, short: git.sha.slice(0, 7), local: git.dirty },
        repoUrl: REPO_URL, marketplace: market.name, entries,
      }],
    ]),
    summary: `${count("plugin")} plugins, ${count("skill")} skills, ${count("agent")} agents, build ${buildId}`,
  });
}

/** Writes everything next to the target first, then swaps; a failed swap puts the old files back. */
function writeOutputs(out, files) {
  mkdirSync(out, { recursive: true });
  const work = mkdtempSync(join(out, ".build-index-"));
  const swapped = [];
  try {
    mkdirSync(join(work, "new", "bodies"), { recursive: true });
    mkdirSync(join(work, "old"));
    for (const [path, data] of files) {
      const target = join(work, "new", path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, `${JSON.stringify(data)}\n`);
    }
    for (const name of OUTPUTS) {
      const target = join(out, name);
      if (existsSync(target)) renameSync(target, join(work, "old", name));
      swapped.push(name);
      renameSync(join(work, "new", name), target);
    }
  } catch (error) {
    for (const name of swapped.reverse()) {
      rmSync(join(out, name), { recursive: true, force: true });
      if (existsSync(join(work, "old", name))) renameSync(join(work, "old", name), join(out, name));
    }
    throw error;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// --- Command line ---------------------------------------------------------------------------------------------------

/** File names and texts are untrusted: a line break in them must not start a new log line (a CI command, for example). */
const oneLine = (text) =>
  text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
const print = (level, { file, reason }) => console.error(oneLine(`${level} ${file}: ${reason}`));

function main() {
  const { values } = parseArgs({ options: { root: { type: "string" }, out: { type: "string" } } });
  const givenRoot = resolve(values.root ?? join(dirname(fileURLToPath(import.meta.url)), ".."));
  if (!existsSync(givenRoot)) throw new FileError("--root", "this folder does not exist");
  const root = realpathSync.native(givenRoot);
  const out = resolve(values.out ?? join(root, "site", "public"));

  const git = readGit(root);
  if (git.dirty && process.env.CI && process.env.CI !== "false") {
    throw new FileError(".git", "there are uncommitted changes; in CI the catalog is built only from a clean commit");
  }
  const { errors, warnings, files, summary } = buildCatalog(createRepo(root, git.files), git, new Date());
  for (const warning of warnings) print("WARN", warning);
  for (const error of errors) print("ERROR", error);
  if (errors.length > 0) return 1;
  writeOutputs(out, files);
  console.log(`${summary}${git.dirty ? " (local, uncommitted changes)" : ""}`);
  return 0;
}

try {
  process.exitCode = main();
} catch (error) {
  print("ERROR", error instanceof FileError ? { file: error.file, reason: error.message } : { file: "build-index", reason: error.message });
  process.exitCode = 1;
}
