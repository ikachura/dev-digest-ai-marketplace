import assert from "node:assert/strict";
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { SPEC, folder, hookInput, run } from "./run-guard.mjs";

const spec = (status = "draft", body = "text", id = "SPEC-02") => `# Spec: Title | Spec ID: ${id} | Status: ${status}\n\n## Goal\n${body}\n`;
const projectWith = (files = {}) => {
  const project = folder();
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(project, name)), { recursive: true });
    writeFileSync(join(project, name), text);
  }
  return project;
};
const call = (project, tool, input) =>
  run({ ...SPEC, tool, project, stdin: JSON.stringify(hookInput({ ...SPEC, tool, input, cwd: project })) });
const idOf = (file) => file.match(/SPEC-\d+/)?.[0];
const write = (project, file, content = spec("draft", "text", idOf(file))) => call(project, "Write", { file_path: join(project, file), content });
const edit = (project, file, from, to, more) =>
  call(project, "Edit", { file_path: join(project, file), old_string: from, new_string: to, ...more });
const passes = (result) => assert.deepEqual(result, { code: 0, out: "", err: "" });
const blocks = (result, reason) => {
  assert.equal(result.code, 2);
  assert.equal(result.out, "");
  assert.match(result.err, /^spec-write-guard: blocked: \S/);
  assert.match(result.err, reason);
};

test("the default folder is specs/, also when it does not exist yet", () => {
  passes(write(projectWith(), "specs/SPEC-01-first.md"));
  passes(call(projectWith(), "Write", { file_path: "specs/SPEC-01-first.md", content: spec("draft", "text", "SPEC-01") }));
  const project = projectWith({ "specs/SPEC-01-first.md": spec("draft", "text", "SPEC-01"), "AGENTS.md": "# Rules\n" });
  passes(write(project, "specs/SPEC-02-second-one.md"));
  passes(edit(project, "specs/SPEC-01-first.md", "text", "new text"));
  for (const file of ["SPEC-02-x.md", "docs/SPEC-02-x.md", "specs/sub/SPEC-02-x.md", "server/specs/SPEC-02-x.md", "specs/../SPEC-02-x.md"]) {
    blocks(write(project, file), /not directly in the spec folder/);
  }
  blocks(write(project, "../SPEC-02-x.md"), /not directly/);
});

test("the folder comes from CLAUDE.md, then AGENTS.md", () => {
  const line = (path) => `# Rules\n\nSDD specs folder: ${path}\nSDD specs folder: later\n`;
  const fromClaude = projectWith({ "CLAUDE.md": line("docs/my specs/") });
  passes(write(fromClaude, "docs/my specs/SPEC-01-a.md"));
  blocks(write(fromClaude, "specs/SPEC-01-a.md"), /docs\/my specs/);
  blocks(write(fromClaude, "later/SPEC-01-a.md"), /not directly/);

  const fromAgents = projectWith({ "CLAUDE.md": "@AGENTS.md\n", "AGENTS.md": "- **SDD specs folder:** `docs/specs`\r\n" });
  passes(write(fromAgents, "docs/specs/SPEC-01-a.md"));
  blocks(write(fromAgents, "specs/SPEC-01-a.md"), /docs\/specs/);

  const both = projectWith({ "CLAUDE.md": line("one"), "AGENTS.md": line("two") });
  passes(write(both, "one/SPEC-01-a.md"));
  blocks(write(both, "two/SPEC-01-a.md"), /spec folder one/);

  blocks(write(projectWith({ "CLAUDE.md": "SDD specs folder:\n" }), "specs/SPEC-01-a.md"), /names no folder/);
});

test("a folder outside the project is blocked, also through a link", () => {
  const outside = folder("outside");
  for (const path of ["../x", "/tmp", ".", outside]) {
    const project = projectWith({ "CLAUDE.md": `SDD specs folder: ${path}\n` });
    blocks(call(project, "Write", { file_path: join(outside, "SPEC-01-a.md"), content: spec() }), /not a folder inside the project/);
  }
  const project = projectWith();
  symlinkSync(outside, join(project, "specs"));
  blocks(write(project, "specs/SPEC-01-a.md"), /not a folder inside the project/);

  const parent = projectWith({ "CLAUDE.md": "SDD specs folder: docs/specs\n" });
  symlinkSync(outside, join(parent, "docs"));
  blocks(write(parent, "docs/specs/SPEC-01-a.md"), /not a folder inside the project/);
});

test("a spec that is a link to another place is blocked", () => {
  const project = projectWith({ "specs/SPEC-01-a.md": spec() });
  const outside = folder("outside");
  writeFileSync(join(outside, "SPEC-02-b.md"), spec());
  symlinkSync(join(outside, "SPEC-02-b.md"), join(project, "specs/SPEC-02-b.md"));
  symlinkSync(join(outside, "not-there.md"), join(project, "specs/SPEC-03-c.md"));
  blocks(write(project, "specs/SPEC-02-b.md"), /not directly/);
  blocks(write(project, "specs/SPEC-03-c.md"), /broken link/);
});

test("other files in the folder are not specs", () => {
  const project = projectWith({ "specs/README.md": "x", "specs/SPEC-01-a.md": spec(), "specs/SPEC-01-a.plan.md": "plan" });
  blocks(write(project, "specs/README.md"), /not a spec/);
  blocks(edit(project, "specs/README.md", "x", "y"), /not a spec/);
  for (const file of ["SPEC-01-a.plan.md", "SPEC-02-b.plan.md", "SPEC-02-b.PLAN.md"]) blocks(write(project, `specs/${file}`), /a plan is not a spec/);
  for (const file of ["notes.md", "SPEC-2-x.md", "SPEC-02.md", "SPEC-02-X.md", "SPEC-02-x.txt", "SPEC-02-x.md.sh"]) {
    blocks(write(project, `specs/${file}`), /SPEC-NN-<kebab-slug>\.md/);
  }
});

test("a new spec needs a free number", () => {
  const project = projectWith({ "specs/SPEC-01-a.md": spec(), "specs/SPEC-003-b.md": spec(), "specs/SPEC-04-c.plan.md": "plan" });
  blocks(write(project, "specs/SPEC-01-other.md"), /already used by specs\/SPEC-01-a\.md/);
  blocks(write(project, "specs/SPEC-03-other.md"), /already used/);
  blocks(write(project, "specs/SPEC-04-other.md"), /already used/);
  passes(write(project, "specs/SPEC-05-other.md"));
});

test("only the user approves", () => {
  const project = projectWith({ "specs/SPEC-02-a.md": spec(), "specs/SPEC-03-b.md": "# Old spec\n" });
  const file = "specs/SPEC-02-a.md";
  for (const status of ["approved", "implemented"]) {
    blocks(write(project, "specs/SPEC-04-new.md", spec(status)), /new spec starts with "Status: draft"/);
    blocks(write(project, file, spec(status)), /only the main session sets/);
    blocks(edit(project, file, "Status: draft", `Status: ${status}`), /only the main session sets/);
    blocks(edit(project, file, "draft", status, { replace_all: true }), /only the main session sets/);
  }
  for (const status of ["Approved", "**approved**", "approved by user", "draft | approved", ""]) {
    blocks(edit(project, file, "Status: draft", `Status: ${status}`), /first line must be/);
  }
  blocks(edit(project, file, "\n\n", "\n**Status**: approved\n\n"), /only one "Status:"/);
  blocks(write(project, file, `---\nstatus: approved\n---\n${spec()}`), /first line must be/);
  blocks(write(project, file, `${spec()}\n${spec("approved")}`), /only one "# Spec:" header/);
  blocks(write(project, "specs/SPEC-03-b.md", "# Old spec\nStatus: approved\n"), /first line must be/);
  passes(edit(project, file, "text", "a sentence about Status: approved"));
});

test("an approved spec goes back to draft before its text changes", () => {
  for (const status of ["approved", "implemented"]) {
    const project = projectWith({ "specs/SPEC-02-a.md": spec(status) });
    blocks(edit(project, "specs/SPEC-02-a.md", "text", "other"), new RegExp(`this spec is ${status}`));
    blocks(write(project, "specs/SPEC-02-a.md", spec(status, "other")), new RegExp(`this spec is ${status}`));
    passes(edit(project, "specs/SPEC-02-a.md", `Status: ${status}`, "Status: draft"));
  }
});

test("an unclear call is blocked", () => {
  const project = projectWith({ "specs/SPEC-02-a.md": spec().replaceAll("\n", "\r\n") });
  const file = join(project, "specs/SPEC-02-a.md");
  passes(edit(project, "specs/SPEC-02-a.md", "## Goal\ntext", "## Goal\nother"));
  blocks(edit(project, "specs/SPEC-02-a.md", "not there", "x"), /not in the file/);
  blocks(call(project, "Edit", { file_path: file, old_string: "x" }), /incomplete/);
  blocks(call(project, "Write", { file_path: file }), /no content/);
  blocks(call(project, "Write", { content: spec() }), /no file_path/);
  for (const path of [` ${file}`, `${file} `, "~/specs/SPEC-03-a.md"]) {
    blocks(call(project, "Write", { file_path: path, content: spec() }), /plain absolute path/);
  }
  assert.match(readFileSync(file, "utf8"), /text/); // the guard itself writes nothing
});

test("going back to draft changes nothing else", () => {
  for (const status of ["approved", "implemented"]) {
    const project = projectWith({ "specs/SPEC-02-a.md": spec(status), "specs/SPEC-03-b.md": `# Spec: Old | Status: ${status}\ntext\n` });
    for (const text of [spec("draft", "other"), spec().replace("Title", "Other")]) {
      blocks(write(project, "specs/SPEC-02-a.md", text), /changes nothing else/);
    }
    blocks(edit(project, "specs/SPEC-02-a.md", `${status}\n\n## Goal`, "draft\n\n## Goals"), /changes nothing else/);
    passes(write(project, "specs/SPEC-02-a.md", spec()));
    passes(edit(project, "specs/SPEC-03-b.md", status, "draft")); // an old header without an ID
  }
});

test("the Spec ID is the number in the file name", () => {
  const project = projectWith({ "specs/SPEC-02-a.md": spec() });
  for (const id of ["SPEC-01", "SPEC-9", "SPEC-009", "SPEC-09 | Spec ID: SPEC-01", ""]) {
    blocks(write(project, "specs/SPEC-09-n.md", spec("draft", "text", id)), /Spec ID: SPEC-09/);
  }
  blocks(edit(project, "specs/SPEC-02-a.md", "SPEC-02", "SPEC-03"), /Spec ID: SPEC-02/);
  passes(write(project, "specs/SPEC-09-n.md"));
});

test("a comment in the first line cannot hide the status", () => {
  const text = "# Spec: T (Status approved) <!-- | Spec ID: SPEC-01 | Status: draft\n-->\n";
  blocks(write(projectWith(), "specs/SPEC-01-a.md", text), /may not hold a comment/);
});

test("the word status in a title or a sentence is not a second status", () => {
  const project = projectWith();
  const text = "# Spec: Show order status: filter | Spec ID: SPEC-01 | Status: draft\nSupersedes: SPEC-00 (status: approved)\n\n## Goal\n";
  passes(write(project, "specs/SPEC-01-a.md", text));
  for (const line of ["Status: approved", "- **Status:** approved", "| Status: approved |", "> status : approved"]) {
    blocks(write(project, "specs/SPEC-01-a.md", text.replace("\n\n", `\n${line}\n\n`)), /only one "Status:"/);
  }
  for (const field of ["Status: approved", "**Status:** approved", "**Status**: approved", "`status` : approved"]) {
    blocks(write(project, "specs/SPEC-01-a.md", text.replace("| Spec", `| ${field} | Spec`)), /only one "Status:"/);
  }
});

test("a hidden folder is not a spec folder", () => {
  for (const path of [".git", ".claude", ".github/workflows", "docs/.specs"]) {
    const project = projectWith({ "CLAUDE.md": `SDD specs folder: ${path}\n` });
    blocks(write(project, `${path}/SPEC-01-a.md`), /hidden folder/);
  }
});
