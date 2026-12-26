// Text helpers of the checks: globs, regular expressions, and the spec and plan format of sdd-engineering.
// This file is grading code: a change makes every recorded case hash invalid (see gradingHash in cases.mjs).

/** Glob to RegExp: `**` any depth, `*` and `?` inside one path part, `{a,b}` alternatives. */
export function globRegex(glob) {
  let source = '';
  let depth = 0;
  for (let i = 0; i < glob.length; i += 1) {
    const char = glob[i];
    if (char === '*' && glob[i + 1] === '*') {
      i += 1;
      if (glob[i + 1] === '/') {
        i += 1;
        source += '(?:.*/)?';
      } else source += '.*';
    } else if (char === '*') source += '[^/]*';
    else if (char === '?') source += '[^/]';
    else if (char === '{') {
      depth += 1;
      source += '(?:';
    } else if (char === '}' && depth > 0) {
      depth -= 1;
      source += ')';
    } else if (char === ',' && depth > 0) source += '|';
    else source += char.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
  }
  if (depth) throw new Error(`unclosed { in glob: ${glob}`);
  return new RegExp(`^${source}$`);
}

export const matchesAny = (text, globs) => [globs].flat().some((glob) => globRegex(glob).test(text));

/** Patterns of a case are case-insensitive, and ^ and $ match at line ends. */
export const regex = (pattern) => new RegExp(pattern, 'im');

/** Section below the first heading that matches, up to the next heading of the same or a higher level; '' if none. */
export function section(text, heading) {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => /^#{1,6}\s/.test(line) && regex(heading).test(line.replace(/^#+\s+/, '')));
  if (start === -1) return '';
  const level = lines[start].match(/^#+/)[0].length;
  const length = lines.slice(start + 1).findIndex((line) => (line.match(/^(#{1,6})\s/)?.[1].length ?? 7) <= level);
  return lines.slice(start + 1, length === -1 ? undefined : start + 1 + length).join('\n');
}

/** Criteria of a spec as Map('AC-1' → text). A criterion marked as removed is left out. */
export function criteria(spec) {
  const found = new Map();
  let current = null;
  for (const line of section(spec, '^acceptance criteria').split('\n')) {
    const id = line.match(/^\s*[-*]\s+\**(AC-\d+)\b/)?.[1];
    if (id) {
      current = /AC-\d+\**\s*(?:—|-|:)\s*removed/i.test(line) ? null : id;
      if (current) found.set(current, line);
    } else if (/^#/.test(line)) current = null;
    else if (current) found.set(current, `${found.get(current)}\n${line}`);
  }
  return found;
}

/** Like regex(pattern).test(text), but a line break inside a phrase does not matter: documents wrap their lines. */
export const containsPhrase = (text, pattern) => regex(pattern).test(text) || regex(pattern).test(text.replace(/\s+/g, ' '));

/** Items of a list or rows of a table, each with its wrapped lines. */
export function listItems(text) {
  const items = [];
  for (const line of text.split('\n')) {
    if (!line.trim() || !items.length || /^\s*(?:[-*+|#]|\d+[.)])\s?/.test(line) || !/^\s/.test(line)) items.push(line);
    else items.push(`${items.pop()}\n${line}`);
  }
  return items;
}

/**
 * Units of a plan as [{ id, agent }]; `main, as x` counts as x, and a unit that names nobody has agent null. The agent
 * stands in the head of the unit or on a later line of its own, with or without bold marks.
 */
export function planUnits(plan) {
  const units = [];
  for (const line of plan.split('\n')) {
    const id = line.match(/^\W*(U\d+)\b\W*(?:—|–|-|:|\.)\W*\w/)?.[1] ?? (/\bagent\W*:/.test(line) ? line.match(/^\W*(U\d+)\b/)?.[1] : null);
    if (id && !line.trim().startsWith('|')) units.push({ id, agent: null });
    else if (/^#/.test(line)) units.push({ id: null, agent: null }); // The next section does not belong to the unit.
    const unit = units.at(-1);
    if (!unit?.id || unit.agent) continue;
    unit.agent = line.match(id ? /\bagent\W*:\W*(?:main, as\W+)?([\w:-]+)/ : /^\W*agent\W*:\W*(?:main, as\W+)?([\w:-]+)/)?.[1] ?? null;
  }
  return units.filter((unit) => unit.id);
}

export const idsIn = (text) => [...new Set(text.match(/\bAC-\d+\b/g) ?? [])];
