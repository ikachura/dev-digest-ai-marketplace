// PreToolUse check (Bash) for the read-only agents. Started by guard.sh:
//   node readonly-bash.mjs <arch|verify> <full agent name>   (hook input on stdin)
// Exit 0: the call passes. Exit 2: it is blocked and stderr goes back to the agent.
//
// Everything that is not listed here is blocked:
//   arch    one Git read command.
//   verify  the same, plus the project's own test, typecheck and lint scripts:
//           [cd <folder inside the project> && ] [CI=1 …] npm|pnpm|yarn [run] <script> [safe arguments]
//           (no cd before Git: Git takes paths, and the folder it runs in decides whose configuration it reads)
//
// The command is split into words the way a shell does it, and the words are compared, so
// `--out"put"=x` is seen as `--output=x`. Options are compared by their full name, because npm and some
// Git commands also accept a shortened one (`--script-s` for `--script-shell`).
//
// This limits mistakes of an agent. It is not a sandbox: a test script runs the project's code.
import { lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

const [profile, agent] = process.argv.slice(2);

const block = (why) => {
  process.stderr.write(
    `readonly-bash: blocked: ${why}. This agent may only run ${
      profile === "verify" ? "Git read commands and the project's test, typecheck and lint scripts" : "Git read commands"
    }, one per call. Do not work around it: use Read, Grep or Glob, or name the command in your report.\n`,
  );
  process.exit(2);
};

// ---------------------------------------------------------------- caller

let input;
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {
  block("the hook input is not valid JSON");
}
if (input?.agent_type !== agent) process.exit(0); // somebody else: not our business

if (profile !== "arch" && profile !== "verify") block(`unknown profile "${profile}"`);
if (!process.env.CLAUDE_PROJECT_DIR) block("CLAUDE_PROJECT_DIR is not set, so the project folder is unknown");
const root = realpathSync.native(process.env.CLAUDE_PROJECT_DIR); // native: with the letter case of the disk

const command = input.tool_input?.command;
if (typeof command !== "string" || !command.trim()) block("there is no command");

// ---------------------------------------------------------------- shell words

if (/[\n\r]/.test(command)) block("a command must be one line");
// Other control characters and unusual spaces: a shell and this script could split them differently.
if (/[^\P{C}\t]|[^\P{Z} ]/u.test(command)) block("the command holds a control character or an unusual space");

const words = (text) => {
  // Not allowed inside quotes either: a package manager hands its arguments to a second shell.
  const meta = text.match(/[;|&<>`$\\{}]/);
  if (meta) block(`"${meta[0]}" is not allowed: no chaining, pipes, redirects, substitution, variables or escapes`);
  const out = [];
  let word = null;
  let quote = null;
  for (const char of text) {
    if (quote) {
      if (char === quote) quote = null;
      else word += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      word ??= "";
    } else if (char === " " || char === "\t") {
      if (word !== null) out.push(word);
      word = null;
    } else {
      // An unquoted pattern becomes file names, and a file may be called "--output=x".
      if ("*?[]()".includes(char)) block(`put the argument with "${char}" in quotes`);
      if (word === null && "~=#^".includes(char)) block(`a word may not start with an unquoted "${char}"`);
      word = (word ?? "") + char;
    }
  }
  if (quote) block("a quote is not closed");
  if (word !== null) out.push(word);
  return out;
};

const inProject = (path) => {
  const rel = relative(root, path);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
};
const real = (path) => {
  try {
    return statSync(path).isDirectory() ? realpathSync.native(path) : null;
  } catch {
    return null;
  }
};
const has = (folder, name) => {
  try {
    return Boolean(lstatSync(join(folder, name)));
  } catch {
    return false;
  }
};

let text = command.trim();
let cwd = typeof input.cwd === "string" && input.cwd ? input.cwd : root;
let moved = false;

if (profile === "verify" && /^cd[ \t]/.test(text) && text.includes("&&")) {
  const at = text.indexOf("&&");
  const [, folder, ...more] = words(text.slice(0, at));
  text = text.slice(at + 2);
  if (!folder || more.length > 0) block("write it as: cd <folder> && <command>");
  if (folder.startsWith("-") || isAbsolute(folder) || folder.split("/").includes("..")) {
    block('the folder after cd must be a path inside the project, relative and without ".."');
  }
  cwd = real(resolve(cwd, folder));
  if (cwd === null) block(`the folder ${folder} does not exist`);
  if (!inProject(cwd)) block(`the folder ${folder} leads outside the project`);
  moved = true;
}

let argv = words(text);

if (profile === "verify") {
  // "install" as a value of the pnpm setting would start an installation, so values are fixed.
  const ENV = { CI: /^(1|true)$/, NO_COLOR: /^(1|true)$/, pnpm_config_verify_deps_before_run: /^false$/ };
  let match;
  while ((match = argv[0]?.match(/^([A-Za-z_]\w*)\+?=(.*)$/s))) {
    const [whole, name, value] = match;
    if (!Object.hasOwn(ENV, name) || !ENV[name].test(value)) {
      block(`the variable ${whole} is not allowed (only CI=1, NO_COLOR=1 and pnpm_config_verify_deps_before_run=false)`);
    }
    argv = argv.slice(1);
  }
}

// ---------------------------------------------------------------- Git

const list = (names) => new Set(names.trim().split(/\s+/));

// Left out on purpose: --output (writes a file), --ext-diff, --textconv, --show-signature and
// --remerge-diff (start programs named in the configuration), --submodule, --no-index, --stdin, -O.
const HISTORY = {
  long: list(`
    abbrev abbrev-commit after all all-match ancestry-path author before binary boundary branches cached cc check
    cherry cherry-mark cherry-pick color color-words committer compact-summary cumulative date date-order decorate
    diff-algorithm diff-filter dirstat dst-prefix exclude exit-code extended-regexp find-copies find-copies-harder
    find-renames first-parent fixed-strings follow format full-history full-index function-context graph grep
    histogram ignore-all-space ignore-blank-lines ignore-cr-at-eol ignore-space-at-eol ignore-space-change
    inter-hunk-context invert-grep left-only left-right max-count merge-base merges minimal name-only name-status
    no-abbrev-commit no-color no-decorate no-ext-diff no-merges no-notes no-patch no-prefix no-renames no-textconv
    no-walk not numstat oneline patch patch-with-raw patch-with-stat patience perl-regexp pickaxe-all pickaxe-regex
    pretty quiet raw regexp-ignore-case relative remotes reverse right-only root shortstat simplify-by-decoration
    since skip src-prefix staged stat summary tags text topo-order unified until walk-reflogs word-diff
    word-diff-regex`),
  short: /^-(\d+|[abcgimpqrstuwzEFPRWD]|n\d*|U\d*|[MCB]\d*%?|l\d+|[SGL].*)$/s,
};
const GIT = {
  diff: HISTORY,
  log: HISTORY,
  show: HISTORY,
  status: {
    long: list(`ahead-behind branch find-renames ignored long no-ahead-behind no-renames porcelain short show-stash
      untracked-files verbose`),
    short: /^-([sbvz]+|u(no|normal|all)?|M\d*%?)$/,
  },
  "merge-base": { long: list("all fork-point independent is-ancestor octopus"), short: /^-a$/ },
  "rev-parse": {
    long: list(`abbrev-ref absolute-git-dir all branches git-common-dir git-dir is-bare-repository
      is-inside-git-dir is-inside-work-tree is-shallow-repository quiet remotes short show-cdup show-prefix
      show-superproject-working-tree show-toplevel symbolic symbolic-full-name tags verify`),
    short: /^-q$/,
  },
  "ls-files": {
    long: list(`abbrev cached deduplicate deleted directory eol error-unmatch exclude exclude-standard full-name
      ignored killed modified no-empty-directory others stage unmerged`),
    short: /^-[cdikmostuvz]+$/,
  },
};

GIT.blame = {
  long: list(`abbrev date first-parent ignore-rev incremental line-porcelain minimal porcelain reverse root show-email
    show-name show-number show-stats since`),
  short: /^-([bcefglnpstw]|L.*|[MC]\d*)$/s,
};

// Git takes a folder that looks like a bare repository for one, and starts programs named in its configuration.
// Such a folder can be committed. Git searches from the current folder upwards and stops at the first .git.
const checkRepository = () => {
  for (let folder = real(cwd) ?? block("the current folder does not exist"); ; folder = dirname(folder)) {
    if (has(folder, "HEAD") && (has(folder, "commondir") || (has(folder, "objects") && has(folder, "refs")))) {
      block(`${folder} looks like a bare Git repository, and its configuration could start a program`);
    }
    if (has(folder, ".git") || folder === dirname(folder)) return;
  }
};

const FORMATS = /^(|oneline|short|medium|full|fuller|reference|email|mboxrd|raw)$/;

const checkGit = (args) => {
  if (args[0] === "--no-pager") args = args.slice(1);
  checkSubcommand(args);
  checkRepository();
};

const checkSubcommand = ([sub, ...args]) => {
  if (sub === "branch") {
    if (args.length === 1 && args[0] === "--show-current") return;
    block('of "git branch" only "git branch --show-current" is allowed');
  }
  if (!sub || !Object.hasOwn(GIT, sub)) {
    block(`"git ${sub ?? ""}" is not allowed (allowed: ${Object.keys(GIT).join(", ")}, branch --show-current)`);
  }
  const { long, short } = GIT[sub];
  for (const arg of args) {
    // Also after "--": whether it ends the options depends on the option before it, and a path can be written ./-x.
    if (arg.startsWith("--")) {
      const name = arg.slice(2).split("=")[0];
      if (name !== "" && !long.has(name)) block(`the option --${name} of "git ${sub}" is not on the read-only list`);
    } else if (arg.startsWith("-") && arg !== "-" && !short.test(arg)) {
      block(`the option ${arg} of "git ${sub}" is not on the read-only list`);
    }
    const format = arg.match(/^--(?:format|pretty)=(.*)$/s)?.[1];
    if (format === undefined) continue;
    if (/%[-+ ]?G/.test(format)) block('"%G" in a format starts the signature program');
    // Any other word is a name from the configuration, which could hold "%G".
    if (!FORMATS.test(format) && !/^t?format:|%/.test(format)) block(`the format "${format}" is not a built-in one`);
  }
};

// ---------------------------------------------------------------- scripts of the project

const SCRIPTS = ["test", "typecheck", "type-check", "lint"];
// Each option must stay harmless in every tool a script may start. So there is no -p, -r, -e, -u, --config,
// --root, --fix, --write, --update, --coverage, --watch, --outputFile, and a reporter only by a known name.
const TEST_FLAG = new RegExp(
  `^(--|${[
    "--(no-watch|watch=false|watchAll=false|coverage=false|no-coverage|coverage.enabled=false)",
    "--(ci|bail|silent|verbose|runInBand|runTestsByPath|passWithNoTests|no-file-parallelism|no-color|color)",
    "--(bail|testTimeout|hookTimeout|retry|maxWorkers)=\\d+",
    "--(testNamePattern|testPathPattern|testPathPatterns|test-name-pattern|grep|project|exclude)=.*",
    "--(testNamePattern|grep)",
    "-t",
    "--reporter=(verbose|dot|default|basic|json|tap|tap-flat|spec|list|line)",
  ].join("|")})$`,
);
const TYPECHECK_FLAG = /^(--|--noEmit|--pretty|--no-color|--color)$/;
const LINT_FLAG = /^(--|--quiet|--max-warnings=\d+|--no-color|--color)$/;

const TEST_NAME = /(^|[._-])(test|spec)s?([._-]|$)/i;

// The script runs in the nearest folder upwards that has a manifest, and so do its arguments.
const packageFolder = (tool) => {
  const manifests = tool === "pnpm" ? ["package.json", "package.yaml", "package.json5"] : ["package.json"];
  let folder = real(cwd);
  if (folder === null || !inProject(folder)) block("the current folder is outside the project");
  while (!manifests.some((name) => has(folder, name))) {
    if (folder === root) block("there is no package.json here or above it inside the project");
    folder = dirname(folder);
  }
  return folder;
};

const checkScript = ([tool, ...args]) => {
  const folder = packageFolder(tool);
  if (/(^|[\\/])node_modules([\\/]|$)/i.test(relative(root, folder))) {
    block("node_modules holds other people's scripts, not the project's");
  }
  if (args[0] === "run") args.shift();
  const script = args.shift();
  if (!SCRIPTS.includes(script)) {
    block(`"${tool} ${script ?? ""}" is not allowed (allowed scripts: ${SCRIPTS.join(", ")}; options go after the script)`);
  }
  const isTest = script === "test";
  const flag = isTest ? TEST_FLAG : script === "lint" ? LINT_FLAG : TYPECHECK_FLAG;
  let passedOn = tool !== "npm"; // npm keeps options before "--" for itself, and it accepts shortened ones
  args.forEach((arg, index) => {
    if (/["']/.test(arg)) block("quotes inside an argument are not allowed: a second shell reads it");
    if (arg.startsWith("-")) {
      if (arg === "--") passedOn = true;
      else if (!passedOn) {
        if (!/^(--silent|-s|--if-present)$/.test(arg)) block(`write options for the script after "--": npm ${script} -- ${arg}`);
      } else if (arg === "--run" && isTest) {
        // For Vitest: run once. In `node --test --run <name>` it would start another script.
        if (index !== args.length - 1) block("--run must be the last argument");
      } else if (!flag.test(arg)) block(`the option ${arg} is not on the read-only list for "${script}"`);
      return;
    }
    // `tsc file.ts` ignores tsconfig.json and writes file.js; `tsc --noEmit false` writes too.
    if (!isTest) block(`"${script}" runs for the whole project, without the argument "${arg}"`);
    if (arg === "false" || arg.startsWith("@") || isAbsolute(arg) || arg.split("/").includes("..")) {
      block(`the argument "${arg}" is not allowed`);
    }
    // `node --test deploy.mjs` runs that file, and Node.js expands patterns itself.
    // The word after -t is the name of a test. Without a space and with a "/" it is more likely a path, which
    // `node --test a.test.js -t "scripts/*"` would expand.
    const isName = /^(-t|--testNamePattern|--grep)$/.test(args[index - 1]) && (/\s/.test(arg) || !arg.includes("/"));
    if (!isName && /[*?]/.test(arg)) block(`the pattern "${arg}" is not allowed; name one test file or folder`);
    let file;
    try {
      const path = resolve(folder, arg);
      file = statSync(path).isFile() ? realpathSync.native(path) : null;
    } catch {
      if (!isName && /[[\]()]/.test(arg)) block(`"${arg}" does not exist, so its brackets would be a pattern`);
    }
    if ((file || /\.([cm]?[jt]sx?|sh|py)$/i.test(arg)) && !TEST_NAME.test(basename(file || arg))) {
      block(`"${arg}" does not look like a test file: "test" or "spec" must be a word of its name`);
    }
  });
};

// ----------------------------------------------------------------

const [program, ...args] = argv;
if (program === "git") {
  if (moved) block("cd is allowed only before npm, pnpm and yarn; Git takes a path: git diff -- <folder>");
  checkGit(args);
}
else if (profile === "verify" && ["npm", "pnpm", "yarn"].includes(program)) checkScript(argv);
else block(`"${program ?? ""}" is not an allowed program`);
process.exit(0);
