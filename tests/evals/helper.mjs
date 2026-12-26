// A marketplace with two small cases, streams in the form of the real CLI, and a fake `claude`. No test starts a model.
import { cpSync, chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { goodRepo } from '../helpers/good-repo.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '../..');
export const SONNET = 'claude-sonnet-5-6';
export const VERSION = '2.1.352';
const line = (value) => `${JSON.stringify(value)}\n`;

/** Builds a stream event by event. */
export class Stream {
  constructor({ cwd = '/work/project', model = SONNET, version = VERSION, plugins = [], skills = [] } = {}) {
    this.cwd = cwd;
    this.count = 0;
    this.text = line({ type: 'system', subtype: 'init', cwd, session_id: 'session-1', model, claude_code_version: version, skills, plugins });
  }
  add(value) {
    this.text += line(value);
    return this;
  }
  start(agent, id = agent, prompt = 'go') {
    return this.add({ type: 'system', subtype: 'task_started', task_id: id, subagent_type: agent, task_type: 'local_agent', prompt });
  }
  finish(id, report = 'done', status = 'completed') {
    return this.add({ type: 'system', subtype: 'task_notification', task_id: id, status, summary: report });
  }
  call(tool, input, { agent = null, error = null, hook = false, answered = true } = {}) {
    this.count += 1;
    const id = `tool-${this.count}`;
    const from = agent ? { parent_tool_use_id: 'parent', agent_id: agent, subagent_type: agent } : { parent_tool_use_id: null };
    this.add({ type: 'assistant', message: { id: `msg-${this.count}`, model: SONNET, content: [{ type: 'tool_use', id, name: tool, input }] }, ...from });
    if (!answered) return this;
    return this.add({
      type: 'user',
      message: { content: [{ type: 'tool_result', tool_use_id: id, content: error ?? 'ok', is_error: !!error }] },
      ...(error && { tool_result_meta: [{ id, ...(hook && { refused_by: 'hook' }) }] }),
      ...from,
    });
  }
  edit(file, agent = null) {
    return this.call('Edit', { file_path: `${this.cwd}/${file}` }, { agent });
  }
  result(costUsd = 0.1, { text = 'done', subtype = 'success', isError = subtype !== 'success', status = null, denials = [] } = {}) {
    const usage = { inputTokens: 10, outputTokens: 20, cacheReadInputTokens: 30, cacheCreationInputTokens: 40 };
    return this.add({ type: 'result', subtype, is_error: isError, api_error_status: status, total_cost_usd: costUsd, modelUsage: { [SONNET]: usage }, permission_denials: denials, result: text });
  }
}

const CASE = {
  behavior: 'The agent writes one file.', note: 'Fails if it does not.', since: '1.0.0', fixture: 'tiny', model: SONNET, effort: 'medium', limitUsd: 1,
  turns: [{ promptFile: 'turn-1.md' }],
  checks: [{ id: 'file', type: 'files_changed', added: { file: 'out.txt', count: 1 }, only: ['out.txt'] }],
};

export function evalRepo(t) {
  const repo = goodRepo(t);
  repo.write('.gitignore', 'node_modules/\n.eval-runs/\n');
  mkdirSync(join(repo.root, 'scripts/lib'), { recursive: true });
  cpSync(join(REPO, 'scripts/lib/plugins.mjs'), join(repo.root, 'scripts/lib/plugins.mjs'));
  cpSync(join(REPO, 'scripts/evals'), join(repo.root, 'scripts/evals'), { recursive: true, filter: (path) => !path.includes('scripts/evals/fixtures') });
  repo.json = (file) => JSON.parse(repo.read(file));
  repo.writeJson = (file, value) => repo.write(file, `${JSON.stringify(value, null, 2)}\n`);
  repo.addCase = (owner, id, more = {}) => {
    const at = `plugins/${owner}/evals/${id}`;
    repo.writeJson(`${at}/case.json`, { id, uses: [owner], ...CASE, ...more });
    (more.turns ?? CASE.turns).forEach((turn, i) => repo.write(`${at}/${turn.promptFile}`, `Prompt ${i + 1}\n`));
  };
  repo.setSpent = (usd) =>
    repo.writeJson('docs/evals/spend.json', { limitUsd: 40, entries: usd ? [{ id: 'old', date: '2026-12-26', label: 'earlier', limitUsd: usd, costUsd: usd }] : [], totalUsd: usd });
  repo.write('scripts/evals/fixtures/tiny/README.md', '# Tiny\n');
  repo.addCase('sdd-engineering', 'sdd-case');
  repo.addCase('research-tools', 'research-case');
  repo.setSpent(0);
  repo.commitAll = () => {
    repo.git('add', '-A');
    repo.git('commit', '-q', '--allow-empty', '-m', 'state');
  };
  repo.commitAll();
  return repo;
}

/**
 * A fake `claude`. `handler` is the text of a function ({ args, cwd, n, input, plugins, Stream, write }) that returns the
 * output, or { text, exitCode }. calls() lists what the runner asked for.
 */
export function fakeClaude(repo, handler) {
  const dir = join(repo.root, '.eval-runs-fake');
  repo.write('.git/info/exclude', '.eval-runs-fake/\n');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'claude');
  const log = join(dir, 'calls.jsonl');
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  writeFileSync(file, `#!${process.execPath}
import { appendFileSync, existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { Stream } from ${JSON.stringify(fileURLToPath(import.meta.url))};
const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('${VERSION} (Claude Code)'); process.exit(0); }
const input = readFileSync(0, 'utf8');
const log = ${JSON.stringify(log)};
const n = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\\n').length + 1 : 1;
appendFileSync(log, JSON.stringify({ args, input, cwd: process.cwd(), env: process.env }) + '\\n');
const plugins = args.flatMap((arg, i) => (args[i - 1] === '--plugin-dir' ? [{ name: basename(arg), path: arg, version: JSON.parse(readFileSync(join(arg, '.claude-plugin/plugin.json'))).version, source: basename(arg) + '@inline' }] : []));
const write = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const answer = await (${handler})({ args, cwd: process.cwd(), n, input, plugins, Stream, write });
process.stdout.write(answer.text ?? answer);
process.exitCode = answer.exitCode ?? 0;
`);
  chmodSync(file, 0o755);
  return { file, calls: () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((entry) => JSON.parse(entry)) : []) };
}

export const option = (args, name) => args[args.indexOf(name) + 1];
