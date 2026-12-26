import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { runEnv, turnArgs } from '../../scripts/evals/lib/claude.mjs';
import { readTelemetry } from '../../scripts/evals/lib/installed.mjs';
import { bashWrites, parseRun, serviceFailure } from '../../scripts/evals/lib/stream.mjs';
import { clean } from '../../scripts/evals/lib/util.mjs';
import { SONNET, Stream, option } from './helper.mjs';

const stored = (name) => readFileSync(new URL(`./streams/${name}.jsonl`, import.meta.url), 'utf8');

describe('stream', () => {
  test('real stream with three results: the last one gives cost, tokens and text', () => {
    const run = parseRun([{ text: stored('resumed-agent') }]);
    assert.equal(run.turns[0].results.length, 3);
    assert.equal(run.costUsd, 0.004466585);
    assert.deepEqual(run.tokens, { 'claude-haiku-5-5': { input: 16, output: 1088, cacheRead: 146371, cacheWrite: 13303 } });
    assert.match(run.turns[0].reply, /FINAL teal and PEBBLE/);
    assert.deepEqual(run.events.filter((event) => event.kind === 'agent_started').map((event) => event.resumed), [false, true]);
    assert.deepEqual(run.events.filter((event) => event.kind === 'agent_finished').map((event) => event.report), ['QUESTION: which colour?', 'FINAL teal and PEBBLE']);
    assert.deepEqual(run.turns[0].init.plugins.map((plugin) => plugin.name), ['pf']);
  });

  test('an earlier result keeps its denied calls', () => {
    const run = parseRun([{ text: stored('blocked-call') }]);
    assert.deepEqual(run.turns[0].denials, [{ tool: 'Bash', input: { command: 'git status', description: 'Show working tree status' } }]);
  });

  test('a message sent in parts is one API call', () => {
    const stream = new Stream().call('Read', {}).result();
    const part = stream.text.split('\n').find((line) => line.includes('"assistant"'));
    assert.equal(parseRun([{ text: `${stream.text}${part}\n` }]).apiCalls, 1);
  });

  test('the cost of a resumed run is not added up; without a result it is unknown', () => {
    const first = { text: new Stream().result(0.3).text };
    assert.equal(parseRun([first, { text: new Stream().result(0.5).text }]).costUsd, 0.5);
    assert.equal(parseRun([first, { text: new Stream().text }]).costUsd, null);
    assert.equal(parseRun([first, { text: new Stream().result(0.1).text }]).costUsd, null); // The total may only grow.
  });

  test('E4: a killed process is not finished and its cost is unknown, also after an early result', () => {
    const run = parseRun([{ text: new Stream().result(0.1).text, killed: true }]);
    assert.deepEqual([run.turns[0].finished, run.costUsd], [false, null]);
  });

  test('files written by a shell command count as edited, files that are only read do not', () => {
    const script = "python3 -I - <<'EOF'\np='src/domain/stats.ts'\ns=open(p).read()\nopen(p,'w').write(s)\nEOF\nnpm test 2>&1 | tail -30";
    for (const [command, files] of [
      [script, ['src/domain/stats.ts']],
      ["sed -i '' 's/createdAt/closedAt/' src/domain/stats.ts", ['src/domain/stats.ts']],
      ["perl -pi -e 's/a/b/' src/a.ts", ['src/a.ts']],
      ["cat > src/a.ts <<'EOF'\nx\nEOF", ['src/a.ts']],
      ['echo x | tee -a "docs/a.md"', ['docs/a.md']],
      ['cat src/domain/stats.ts && npm test 2>&1 | tail -3 > /dev/null', []],
      ["node -e \"import {a} from './src/a.ts'; for (let i=1;i<=6;i++) if (a(i)>=3) console.log(i => i)\"", []],
      ["python3 -c \"print(open('src/a.ts').read())\"", []],
    ]) assert.deepEqual(bashWrites(command), files, command);
    const run = parseRun([{ text: new Stream().call('Bash', { command: script }).result().text }]);
    assert.deepEqual(run.events.filter((event) => event.kind === 'edit').map((event) => event.file), ['src/domain/stats.ts']);
  });

  test('only network, service and limit failures are replaced', () => {
    const failed = (more) => serviceFailure({ result: { isError: true, subtype: 'error_during_execution', text: '', errors: '', ...more } });
    assert.match(failed({ apiErrorStatus: 429 }), /limit/);
    assert.match(failed({ apiErrorStatus: 529 }), /service/);
    assert.match(failed({ text: "You've hit your 5-hour limit" }), /limit/);
    assert.match(failed({ errors: 'API Error: Connection error.' }), /network/);
    assert.match(serviceFailure({ result: null, stderr: 'getaddrinfo ENOTFOUND api.anthropic.com' }), /network/);
    assert.equal(failed({ subtype: 'error_max_budget_usd', text: 'usage limit' }), null);
    assert.equal(failed({ text: 'something broke' }), null);
    assert.equal(serviceFailure({ result: { isError: false, text: 'usage limit reached in the API design' } }), null);
    assert.equal(serviceFailure({ result: null }), null);
  });
});

describe('command line', () => {
  test('flags of the plan, session, cap and tools', () => {
    const args = turnArgs({ prompt: 'hi', model: SONNET, effort: 'medium', pluginDirs: ['/p/a', '/p/b'], sessionId: 's1', allowedTools: ['Bash(npm test *)'], capUsd: 0.7 });
    assert.deepEqual(args, [
      '-p', 'hi', '--model', SONNET, '--effort', 'medium', '--plugin-dir', '/p/a', '--plugin-dir', '/p/b', '--resume', 's1',
      '--setting-sources', 'project', '--strict-mcp-config', '--permission-mode', 'acceptEdits', '--permission-prompts', 'none',
      '--allowedTools', 'Skill', 'Agent', 'SendMessage', 'Bash(npm test *)',
      '--disallowedTools', 'Bash(git push *)', 'Bash(git push)', 'Bash(gh *)',
      '--output-format', 'stream-json', '--verbose', '--forward-subagent-text', '--include-hook-events', '--max-budget-usd', '0.7',
    ]);
    assert.equal(option(args, '--max-budget-usd'), '0.7');
  });

  test('settings of the calling session do not reach the run, the login does', () => {
    const env = runEnv({ subagentModel: 'claude-haiku-5-5' }, { PATH: '/bin', HOME: '/h', CLAUDE_EFFORT: 'max', CLAUDE_CODE_SIMPLE: '1', ANTHROPIC_MODEL: 'x', OTEL_LOGS_EXPORTER: 'console', ANTHROPIC_API_KEY: 'k' });
    for (const key of ['CLAUDE_EFFORT', 'CLAUDE_CODE_SIMPLE', 'ANTHROPIC_MODEL', 'OTEL_LOGS_EXPORTER']) assert.ok(!(key in env), key);
    assert.equal(env.ANTHROPIC_API_KEY, 'k');
    assert.equal(env.HOME, '/h');
    assert.equal(env.ANTHROPIC_DEFAULT_SONNET_MODEL, SONNET);
    assert.equal(env.CLAUDE_CODE_SUBAGENT_MODEL_FORCE, '1');
    assert.ok(!('CLAUDE_CODE_SUBAGENT_MODEL' in runEnv({}, { PATH: '/bin' })));
  });
});

describe('what is published', () => {
  test('paths, addresses and session IDs are removed', () => {
    const dirty = '/Users/someone/x.md /home/someone/y /private/var/folders/ab/T/project-1/z -Users-someone-Projects a.b@mail.example.com 9d861026-c987-4aed-aade-b5c1a98c80d9 specs/SPEC-02-a.md';
    assert.equal(clean(dirty), '<home>/x.md <home>/y <tmp> <home> <email> <id> specs/SPEC-02-a.md'.replace('<home>/x.md <home>/y', '<home> <home>'));
  });

  const event = (name, attributes) => `{\n  resource: {\n    attributes: {\n      "service.version": "2.1.352",\n    },\n  },\n  body: "claude_code.${name}",\n  attributes: {\n    "user.email": "person@mail.example.com",\n    "organization.id": "org-secret",\n${attributes}\n  },\n}\n`;
  const loaded = (name, version, marketplace) => event('plugin_loaded', `    "event.timestamp": "2026-12-27T01:02:03.004Z",\n    "plugin.name": "${name}",\n    "marketplace.name": "${marketplace}",\n    "plugin.version": "${version}",`);

  test('telemetry keeps five fields of the plugins and nothing of the account', () => {
    const text = `done\n${loaded('sdd-engineering', '1.0.0', 'dev-digest-ai-marketplace')}${loaded('cc-plugin-x', '', 'builtin')}${event('api_request', '    cost_usd: 0.002,')}${event('api_request', '    cost_usd: 0.001,')}`;
    const result = readTelemetry(text);
    assert.deepEqual(result, {
      plugins: [{ name: 'sdd-engineering', version: '1.0.0', marketplace: 'dev-digest-ai-marketplace', date: '2026-12-27', claudeCodeVersion: '2.1.352' }],
      costUsd: 0.003,
    });
    assert.equal(readTelemetry('done\n').costUsd, null);
  });
});
