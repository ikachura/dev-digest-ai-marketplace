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

/** Units of a plan as [{ id, agent }]; `main, as x` counts as x. */
export const planUnits = (plan) =>
  [...plan.matchAll(/^\W*(U\d+)\b.*?\bagent:\s*`?(?:main, as\s+)?([\w:-]+)/gm)].map(([, id, agent]) => ({ id, agent }));

export const idsIn = (text) => [...new Set(text.match(/\bAC-\d+\b/g) ?? [])];
