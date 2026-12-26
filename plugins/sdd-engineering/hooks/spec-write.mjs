// PreToolUse check (Edit, Write) for spec-creator. Started by guard.sh:
//   node spec-write.mjs <profile> <full agent name>   (hook input on stdin)
// Exit 0: the call passes. Exit 2: it is blocked and stderr goes back to the agent.
//
// The agent may only write drafts of specs:
//   1. the file is SPEC-NN-<slug>.md directly in the spec folder of the project;
//   2. a new spec takes a number that no file in the folder uses;
//   3. only the user approves: no change to "approved" or "implemented", and a spec with such a
//      status goes back to "draft", in a call of its own, before its text changes.
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

const agent = process.argv[3];
const block = (why) => {
  process.stderr.write(`spec-write-guard: blocked: ${why}\n`);
  process.exit(2);
};

let input;
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {
  block("the hook input is not valid JSON");
}
if (input?.agent_type !== agent) process.exit(0); // somebody else: not our business

// The project comes from Claude Code, never from the place of this script: that is the plugin's folder.
if (!process.env.CLAUDE_PROJECT_DIR) block("CLAUDE_PROJECT_DIR is not set, so the project folder is unknown");
const root = realpathSync.native(process.env.CLAUDE_PROJECT_DIR);

const tool = input.tool_name;
const args = input.tool_input ?? {};
if (tool !== "Edit" && tool !== "Write") block(`the tool ${tool} is not allowed`);
const file = args.file_path;
if (typeof file !== "string" || !file) block("there is no file_path");
if (file !== file.trim() || file.startsWith("~") || file.includes("\0")) block("give file_path as a plain absolute path");

// Resolves links and ".." also for a path that does not exist yet.
const realOf = (path) => {
  let known = true;
  try {
    lstatSync(path);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    known = false;
  }
  if (known) {
    try {
      return realpathSync.native(path);
    } catch {
      block(`${path} is a broken link`); // writing through it would create a file somewhere else
    }
  }
  const parent = dirname(path);
  return parent === path ? path : join(realOf(parent), basename(path));
};
const isInside = (path) => {
  const rel = relative(root, path);
  return rel !== "" && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
};

// ---------------------------------------------------------------- 1. place and name

// The first line "SDD specs folder: <path>"; a list mark, bold and code marks around it are fine.
const folderFrom = (name) => {
  const path = join(root, name);
  if (!existsSync(path)) return undefined;
  const line = readFileSync(path, "utf8").match(/^[ \t]*(?:[-*+][ \t]+)?[*_`]*SDD specs folder:(.*)$/m);
  return line?.[1].replace(/^[\s*_`"']+|[\s*_`"']+$/g, "");
};
const named = folderFrom("CLAUDE.md") ?? folderFrom("AGENTS.md") ?? "specs";
if (!named) block('the line "SDD specs folder:" in the project\'s instructions names no folder');
const folder = realOf(resolve(root, named));
if (!isInside(folder)) block(`the spec folder "${named}" is not a folder inside the project; ask the user to correct it`);
if (relative(root, folder).split(sep).some((part) => part.startsWith("."))) {
  block(`the spec folder "${named}" is in a hidden folder, which holds settings and not specs; ask the user to correct it`);
}

const target = realOf(isAbsolute(file) ? resolve(file) : resolve(input.cwd ?? root, file));
const name = basename(target);
const shown = relative(root, folder);
if (dirname(target) !== folder) block(`${file} is not directly in the spec folder ${shown}/`);
if (/\.plan\.md$/i.test(name)) block("a plan is not a spec; the main session saves plans");
const number = name.match(/^SPEC-(\d{2,})-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/)?.[1];
if (!number) block(`${name} is not a spec; a spec is named SPEC-NN-<kebab-slug>.md`);

// ---------------------------------------------------------------- 2. number

const isNew = !existsSync(target);
if (isNew && existsSync(folder)) {
  const taken = readdirSync(folder).find((entry) => {
    const used = entry.match(/^SPEC-(\d+)(?!\d)/i)?.[1];
    return used !== undefined && Number(used) === Number(number);
  });
  if (taken) block(`the number ${number} is already used by ${shown}/${taken}; take the next free one`);
}

// ---------------------------------------------------------------- 3. status

const lines = (text) => text.replace(/\r\n?/g, "\n");
const before = isNew ? "" : lines(readFileSync(target, "utf8"));
let after;
if (tool === "Write") {
  if (typeof args.content !== "string") block("there is no content");
  after = lines(args.content);
} else {
  const { old_string: from, new_string: to } = args;
  if (typeof from !== "string" || typeof to !== "string") block("the Edit input is incomplete");
  // The Edit tool also accepts text that differs a little, and then this check would not see the result.
  if (!before.includes(lines(from))) block("old_string is not in the file exactly as given; copy it from the file");
  const all = args.replace_all === true || args.replace_all === "true";
  after = lines(all ? before.replaceAll(lines(from), () => lines(to)) : before.replace(lines(from), () => lines(to)));
}

const HEADER = 'the first line must be "# Spec: <title> | Spec ID: SPEC-NN | Status: draft", with the status at its end';
const statusOf = (text) => text.match(/^# Spec:.*\| Status: (draft|approved|implemented)[ \t]*(?:\n|$)/)?.[1];
const was = statusOf(before);
const now = statusOf(after);

if (now === undefined) block(HEADER);
const [first] = after.split("\n", 1);
if (first.includes("<!--")) block("the first line may not hold a comment");
// A second status or header would show the reader something else than this check sees.
const intro = after.slice(first.length).split(/^## /m)[0];
if (first.split(/\|[\s*_`]*Status[\s*_`]*:/i).length > 2 || /^[\s>|*+_`-]*Status[\s*_`]*:/im.test(intro)) {
  block('only one "Status:" may stand above the first section');
}
if ((after.match(/^# Spec:/gm) ?? []).length > 1) block('only one "# Spec:" header is allowed');
if (isNew && now !== "draft") block('a new spec starts with "Status: draft"; only the user approves it');
if (now !== was && now !== "draft") block(`only the main session sets "Status: ${now}", after the user's explicit yes`);
if (now === was && now !== "draft" && before !== after) {
  block(`this spec is ${was}: first set "Status: draft", then change the text; the user approves it again`);
}
if (now === "draft" && (was === "approved" || was === "implemented")) {
  const lowered = before.replace(/^(# Spec:.*\| Status: )(?:approved|implemented)/, "$1draft");
  if (after !== lowered) block(`this spec is ${was}: set "Status: draft" in a call that changes nothing else, then change the text`);
  process.exit(0); // an old header may lack the ID; the next edit has to add it
}
const ids = [...first.matchAll(/\bSpec ID:\s*([^|]*?)\s*(?=\||$)/g)].map((match) => match[1]);
if (ids.length !== 1 || ids[0].match(/^SPEC-(\d+)$/)?.[1] !== number) {
  block(`the first line must hold "Spec ID: SPEC-${number}", the number in the file name`);
}
process.exit(0);
