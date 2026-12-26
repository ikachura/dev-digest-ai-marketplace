import assert from "node:assert/strict";
import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { test as nodeTest } from "node:test";
import { ARCH, VERIFY, folder, hookInput, runAsync } from "./run-guard.mjs";

const project = folder();
for (const dir of ["server", "packages/web app", "node_modules/dep"]) mkdirSync(join(project, dir), { recursive: true });
symlinkSync(folder("outside"), join(project, "link-out"));

// `passes` and `blocks` only start a check; the test ends when all of its checks are done.
let checks = [];
const test = (name, body) =>
  nodeTest(name, async () => {
    checks = [];
    body();
    await Promise.all(checks);
  });
const call = (guard, command, cwd = project) =>
  runAsync({ ...guard, project, stdin: JSON.stringify(hookInput({ ...guard, input: { command }, cwd })) });
const passes = (guard, command, cwd) =>
  checks.push(call(guard, command, cwd).then((result) => {
    assert.deepEqual(result, { code: 0, out: "", err: "" }, `should pass: ${command}`);
  }));
const blocks = (guard, command, reason = /./, cwd) =>
  checks.push(call(guard, command, cwd).then(({ code, out, err }) => {
    assert.equal(code, 2, `should be blocked: ${command}`);
    assert.equal(out, "");
    assert.match(err, /^readonly-bash: blocked: \S/);
    assert.match(err, reason, command);
  }));

const GIT = [
  "git status",
  "git status --porcelain",
  "git status --porcelain=v1 -uall",
  "git status -sb",
  "git diff",
  "git diff --stat main...HEAD",
  "git diff --name-status --cached",
  "git diff -U10 HEAD~2 -- server/src/app.ts",
  'git diff main...HEAD -- "client/src/app/(shop)/[id]/page.tsx"',
  "git log --oneline -20",
  "git log -n 5 --format='%h %s' --since='2 days ago'",
  "git log -S 'createUser' --name-only",
  "git log main..HEAD --no-merges",
  "git show HEAD:server/src/index.ts",
  "git show --stat HEAD^",
  "git merge-base main HEAD",
  "git merge-base --is-ancestor main HEAD",
  "git rev-parse --abbrev-ref HEAD",
  "git rev-parse --show-toplevel",
  "git ls-files",
  "git ls-files --others --exclude-standard",
  "git ls-files '*.ts'",
  "git branch --show-current",
  "  git status  ",
];
const SCRIPTS = [
  ...["npm", "pnpm", "yarn"].flatMap((tool) =>
    ["test", "typecheck", "type-check", "lint"].flatMap((script) => [`${tool} run ${script}`, `${tool} ${script}`])),
  "cd server && npm test",
  'cd "packages/web app" && CI=1 NO_COLOR=1 pnpm test',
  "cd server && git status",
  "CI=true npm run lint",
  "pnpm_config_verify_deps_before_run=false pnpm typecheck",
  "npm test -- src/users.test.ts",
  "npm test -- tests/users.spec.ts -t 'creates a user' --reporter=verbose",
  "pnpm test src/users --run",
  "npm test --silent -- --bail",
  "npm run typecheck -- --noEmit",
  "npm run lint -- --max-warnings=0",
];

test("Git read commands pass for both agents (AC-45)", () => {
  for (const command of GIT) for (const guard of [ARCH, VERIFY]) passes(guard, command);
});

test("scripts of the project pass for plan-verifier only (AC-45)", () => {
  for (const command of SCRIPTS) passes(VERIFY, command);
  for (const command of ["npm test", "npm run lint", "pnpm typecheck", "cd server && npm test", "cd server && git status", "CI=1 git status"]) {
    blocks(ARCH, command);
  }
});

test("shell syntax is blocked", () => {
  for (const command of [
    "git status; rm -rf x", "git status && rm x", "git status || rm x", "git log | sh", "git status & rm x",
    "git diff > out.txt", "git diff >> out.txt", "git diff >| out.txt", "git show < in",
    "git log $(touch x)", "git log `touch x`", 'git log "$(touch x)"', 'git log "`touch x`"', "git diff <(touch x)",
    "git log $HOME", "git diff {a,--output=x}", "git diff \\--output=x", "npm test -- 'a;touch x'",
    "cd server && npm test && touch x", "cd server && npm test; touch x", "cd server; npm test", "(git status)",
  ]) blocks(VERIFY, command);
  for (const command of ["git status\nrm x", "git status\r\nrm x", "git diff a\rb"]) blocks(VERIFY, command, /one line/);
  for (const command of ["git diff a\u0000b", "git diff a\u001bb", "git diff a\u00a0b", "git diff a\u2028b"]) {
    blocks(VERIFY, command, /control character/);
  }
  for (const command of ["git diff *", "git diff a?", "git diff [a]", "git diff x(e:foo:)", "git diff ~", "git diff =ls"]) {
    blocks(VERIFY, command, /quote/);
  }
  blocks(VERIFY, "git log 'x", /not closed/);
  blocks(VERIFY, "   ", /no command/);
});

test("Git options that write files or start programs are blocked", () => {
  for (const command of [
    "git diff --output=x", "git diff --output x", "git diff --outp=x", "git log -p --output=x", "git show --output=x",
    'git diff --out"put"=x', "git diff '--output=x'", "git log -S -- --output=x", "git diff -- --output=x",
    "git diff --ext-diff", "git diff --ext-d", "git log -p --ext-diff", "git show --textconv", "git diff --textc",
    "git log --show-signature", "git log '--format=%G?'", "git log --remerge-diff", "git diff --submodule=diff",
    "git diff --no-index a b", "git diff -Oorder", "git log --stdin", "git rev-parse --parseopt",
  ]) for (const guard of [ARCH, VERIFY]) blocks(guard, command);
});

test("Git options before the command, other commands and aliases are blocked", () => {
  for (const command of [
    "git -c diff.external=evil diff", "git -c core.pager=evil log", "git -p log", "git --paginate log",
    "git --exec-path=. status", "git --git-dir=x status", "git -C /tmp status", "git --config-env=a=B status",
    "git", "git push", "git commit -m x", "git checkout .", "git reset --hard", "git stash", "git add .", "git fetch",
    "git fetch --upload-pack=evil", "git ls-remote --upload-pack=evil x", "git grep -Oevil x", "git config alias.x '!evil'",
    "git x", "git constructor", "git branch", "git branch x", "git branch -D main", "git branch --show-current x",
    "git worktree add x", "git apply x", "git archive -o x HEAD", "git difftool", "git bisect run x", "git reflog expire",
    "./git status", "/tmp/git status", "env git status", "command git status", "sudo git status", "exec git status", "! git status",
  ]) for (const guard of [ARCH, VERIFY]) blocks(guard, command);
});

test("other programs and scripts are blocked", () => {
  for (const command of [
    "rm -rf x", "ls", "cat x", "node x.js", "sh -c x", "npx vitest", "bun test", "make test", "toString",
    "npm install", "npm i", "npm ci", "npm publish", "npm exec x", "npm run build", "npm run lint:fix", "npm run test:update",
    "npm run", "npm", "npm run-script x", "pnpm add x", "pnpm dlx x", "pnpm exec x", "pnpm -r test", "yarn", "yarn add x", "yarn node x",
  ]) blocks(VERIFY, command);
});

test("options of a package manager are blocked before the script, after it and shortened", () => {
  for (const option of [
    "--prefix=/tmp/x", "--prefix /tmp/x", "--pref=/tmp/x", "-C /tmp/x", "--script-shell=evil", "--script-shell evil",
    "--script-s=evil", "--node-options=--import=x", "--userconfig=x", "--workspace=x", "-w x", "--ignore-scripts=false",
  ]) {
    blocks(VERIFY, `npm ${option} test`);
    blocks(VERIFY, `npm test ${option}`);
    blocks(VERIFY, `npm run ${option} test`);
  }
  for (const command of ["pnpm --dir /tmp test", "pnpm --config.script-shell=evil test", "yarn --cwd /tmp test", "npm test --bail"]) {
    blocks(VERIFY, command);
  }
});

test("options that make a script write, watch or load other code are blocked", () => {
  for (const option of [
    "--fix", "--write", "-u", "--update", "--updateSnapshot", "-w", "--watch", "--watch=true", "--ui", "--coverage",
    "--outputFile=x", "--config=x", "-c x", "--root=/tmp", "--globalSetup=x", "--reporter=./evil.js", "--reporter ./evil.js",
    "--require ./x.js", "-r ./x.js", "--import=./x.mjs", "-e 1", "-p 1", "--eval=1", "--noEmit=false", "--cache-location=x",
  ]) for (const script of ["test", "lint", "typecheck"]) blocks(VERIFY, `npm run ${script} -- ${option}`);
  for (const command of [
    "npm run typecheck -- --noEmit false", // tsc would write its output
    "npm run typecheck -- src/a.ts", // tsc would ignore tsconfig.json and write src/a.js
    "npm run typecheck -- --outDir x",
    "npm run lint -- src",
    "npm test -- scripts/deploy.mjs", // node --test would run it
    "npm test -- --run deploy", // node --test --run deploy would start the script "deploy"
    "npm test -- --run=deploy",
    "npm test -- /tmp/x.test.js",
    "npm test -- ../x.test.js",
    "npm test -- @args",
    `npm test -- "it's"`,
  ]) blocks(VERIFY, command);
});

test("only the listed variables with harmless values may stand in front", () => {
  for (const command of [
    "FOO=1 npm test", "PATH=/tmp npm test", "NODE_OPTIONS=--import=x npm test", "npm_config_script_shell=x npm test",
    "GIT_EXTERNAL_DIFF=evil git diff", "GIT_PAGER=evil git log", "CI=1 GIT_SSH=x git status", "PATH+=x npm test",
    "pnpm_config_verify_deps_before_run=install pnpm test", "CI=evil npm test", "toString=1 npm test", "CI=1",
  ]) blocks(VERIFY, command);
});

test("cd stays inside the project", () => {
  for (const command of [
    "cd .. && npm test", "cd server/../.. && npm test", "cd / && npm test", "cd /tmp && npm test", "cd ~ && npm test",
    "cd - && npm test", "cd && npm test", "cd -P server && npm test", "cd server x && npm test", "cd server",
    "cd node_modules/dep && npm test", 'cd "server" && cd .. && npm test',
  ]) blocks(VERIFY, command);
  blocks(VERIFY, `cd "${project}" && npm test`, /relative/);
  for (const command of ["cd .. && npm test", "cd server/../server && npm test"]) blocks(VERIFY, command, /without "\.\."/);
  for (const command of ["cd link-out && npm test", "cd link-out && git status"]) blocks(VERIFY, command, /leads outside the project/);
  blocks(VERIFY, "cd missing && npm test", /does not exist/);
  blocks(VERIFY, "npm test", /outside the project/, folder("elsewhere"));
  passes(VERIFY, "npm test", join(project, "server"));
});
