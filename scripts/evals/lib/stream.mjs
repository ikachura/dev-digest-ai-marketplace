// Turns the `stream-json` output of `claude -p` into facts. One run is one session with one process per turn.
// This file is grading code (see gradingHash in cases.mjs).
//
// What the CLI does (2.1.352):
//  - Subagents run in the background, so one process can print several `result` events. The last one counts.
//  - After --resume, total_cost_usd and modelUsage contain the earlier turns. So the last turn holds the whole run.
//  - A resumed subagent gets a new `task_started` with the same task_id.

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const SERVICE_TEXT = [
  [/rate.?limit|usage limit|(?:hit|reached) your .{0,40}limit|too many requests/i, 'rate or usage limit'],
  [/overloaded|service unavailable|internal server error|bad gateway|gateway timeout/i, 'service error'],
  [/ECONN\w+|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|connection (?:error|refused|reset|closed)|network error|fetch failed|socket hang up|unable to connect/i, 'network error'],
  [/authentication_error|invalid authentication|oauth token has expired|please run \/login|not logged in/i, 'authentication failure of the service'],
];

const PATH = /(?:[\w@.[\]-]*\/)*[\w@.[\]-]+\.[A-Za-z]\w*/g;
const SCRIPT_WRITES = /\bopen\([^)]*,\s*(?:mode\s*=\s*)?['"][wa]\+?['"]|\bwrite_text\(|\b(?:write|append)File(?:Sync)?\(/;

/**
 * Files that a shell command writes, as far as its text shows it: a redirect, `tee`, `sed -i`, `perl -i`, or a script with
 * a write call. A script counts for every path it names, because its text does not say which one it writes.
 */
export function bashWrites(command) {
  const files = [...command.matchAll(/(?<![0-9&=-])>{1,2}(?!=)\s*["']?([^\s"'&|;<>()]+)/g), ...command.matchAll(/\btee\s+(?:-a\s+)?["']?([^\s"'&|;<>()]+)/g)].map((match) => match[1]);
  for (const [part] of command.matchAll(/\b(?:sed|perl)\s+(?:-\S+\s+)*-\w*i[^\n;|&]*/g)) files.push(...(part.match(PATH) ?? []));
  if (SCRIPT_WRITES.test(command)) files.push(...(command.match(PATH) ?? []));
  return [...new Set(files)].filter((file) => !file.startsWith('/dev/'));
}

/** Reason why a failed turn is a network, service or limit failure (AC-61), or null. Never quotes the message. */
export function serviceFailure({ result, stderr = '', lastError = '' }) {
  if (result && !result.isError) return null;
  // Its own spending limit is a result of the workflow, not of the service (plan, Q5).
  if (result?.subtype === 'error_max_budget_usd') return null;
  const status = Number(result?.apiErrorStatus);
  if (status === 429) return 'rate or usage limit (HTTP 429)';
  if (status === 401 || status === 403) return `authentication failure of the service (HTTP ${status})`;
  if (status === 408 || status >= 500) return `service error (HTTP ${status})`;
  const text = result ? `${result.text}\n${result.errors}` : `${stderr}\n${lastError}`;
  return SERVICE_TEXT.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

const textOf = (content) =>
  typeof content === 'string' ? content : (content ?? []).map((part) => (typeof part === 'string' ? part : (part.text ?? ''))).join('\n');
const plainPath = (path) => String(path ?? '').replace(/^\/private\//, '/');

/** Turns that ended by a service failure and were sent again: a later turn finished (AC-61). */
export const replacedTurns = (run) => run.turns.filter((turn, i) => turn.serviceFailure && run.turns.slice(i + 1).some((later) => later.finished));

/** `turns` is [{ text, prompt, stderr, killed }]. A killed process has no final cost, even if it printed a result before. */
export function parseRun(turns) {
  const run = { events: [], turns: [], sessionId: null, costUsd: null, tokens: {}, apiCalls: 0, toolCalls: 0 };
  const agents = new Map(); // task id → state of its current run
  const tools = new Map(); // tool_use id → event
  const apiCalls = new Set();
  const push = (event) => {
    run.events.push(event);
    return event;
  };

  turns.forEach(({ text, prompt = '', stderr = '', killed = false }, index) => {
    const turn = { number: index + 1, init: null, results: [], denials: [], lastError: '' };
    run.turns.push(turn);

    const onSystem = (entry) => {
      if (entry.subtype === 'init') {
        run.sessionId ??= entry.session_id;
        if (turn.init) return;
        turn.init = {
          cwd: plainPath(entry.cwd),
          model: entry.model,
          version: entry.claude_code_version,
          skills: [...(entry.skills ?? []), ...(entry.slash_commands ?? [])],
          plugins: (entry.plugins ?? []).filter((plugin) => !plugin.source?.endsWith('@builtin')),
        };
        const command = prompt.match(/^\/([\w:-]+)/)?.[1];
        if (command && turn.init.skills.includes(command)) {
          push({ kind: 'tool', turn: turn.number, agent: 'user', tool: 'Skill', skill: command, input: { skill: command }, ok: true });
        }
      }
      if (entry.subtype === 'task_started' && (entry.task_type ?? 'local_agent') === 'local_agent') {
        const known = agents.get(entry.task_id);
        const state = {
          agent: entry.subagent_type ?? known?.agent ?? 'general-purpose',
          firstPrompt: known?.firstPrompt ?? entry.prompt ?? '',
          startSeq: run.events.length,
          running: true,
          report: '',
          messageId: null,
          handback: null,
        };
        agents.set(entry.task_id, state);
        push({ kind: 'agent_started', turn: turn.number, agent: state.agent, agentId: entry.task_id, firstPrompt: state.firstPrompt, resumed: !!known });
      }
      if (entry.subtype === 'task_notification') {
        const state = agents.get(entry.task_id);
        if (!state?.running) return;
        state.running = false;
        push({
          kind: entry.status === 'completed' ? 'agent_finished' : 'agent_failed',
          turn: turn.number,
          agent: state.agent,
          agentId: entry.task_id,
          firstPrompt: state.firstPrompt,
          startSeq: state.startSeq,
          report: state.handback ?? (state.report || (entry.summary ?? '')),
        });
      }
    };

    const onAssistant = (entry) => {
      const { id, content = [] } = entry.message ?? {};
      if (entry.error) turn.lastError = `${entry.error} ${textOf(content)}`;
      if (id && entry.message.model !== '<synthetic>') apiCalls.add(id);
      const inAgent = !!entry.parent_tool_use_id;
      const state = agents.get(entry.agent_id);
      const agent = inAgent ? (entry.subagent_type ?? state?.agent ?? 'unknown') : 'main';
      for (const part of content) {
        if (part.type === 'text' && inAgent && state) {
          state.report = state.messageId === id ? `${state.report}\n${part.text}` : part.text;
          state.messageId = id;
        }
        if (part.type !== 'tool_use' || tools.has(part.id)) continue;
        const input = part.input ?? {};
        if (part.name === 'SubagentHandback' && state) state.handback = String(input.message ?? '');
        const event = push({ kind: 'tool', turn: turn.number, agent, tool: part.name, input, ok: null, byHook: false, message: '' });
        if (part.name === 'Skill') event.skill = fullSkillName(String(input.skill ?? input.command ?? ''), turn.init?.skills ?? []);
        tools.set(part.id, event);
      }
    };

    const pushEdit = (event, file) => {
      const root = `${turn.init?.cwd}/`;
      push({ kind: 'edit', turn: turn.number, agent: event.agent, file: file.startsWith(root) ? file.slice(root.length) : file });
    };

    const onUser = (entry) => {
      const content = Array.isArray(entry.message?.content) ? entry.message.content : [];
      for (const part of content) {
        const event = part.type === 'tool_result' && tools.get(part.tool_use_id);
        if (!event || event.ok !== null) continue;
        event.ok = !part.is_error;
        if (!event.ok) {
          const meta = (entry.tool_result_meta ?? []).find((item) => item.id === part.tool_use_id);
          event.message = textOf(part.content);
          event.byHook = meta ? meta.refused_by === 'hook' : /^PreToolUse:\w+ hook error/.test(event.message);
        } else if (EDIT_TOOLS.has(event.tool)) {
          pushEdit(event, plainPath(event.input.file_path ?? event.input.notebook_path));
        } else if (event.tool === 'Bash') {
          for (const file of bashWrites(event.input.command ?? '')) pushEdit(event, file);
        }
      }
    };

    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        continue; // A killed process leaves half a line; the missing result event tells the rest.
      }
      if (entry.type === 'system') onSystem(entry);
      else if (entry.type === 'assistant') onAssistant(entry);
      else if (entry.type === 'user') onUser(entry);
      else if (entry.type === 'result') {
        turn.results.push({
          isError: entry.is_error === true || (entry.subtype ?? 'success') !== 'success',
          subtype: entry.subtype,
          apiErrorStatus: entry.api_error_status ?? null,
          text: typeof entry.result === 'string' ? entry.result : '',
          errors: (entry.errors ?? []).map(String).join('\n'),
          costUsd: entry.total_cost_usd,
          modelUsage: entry.modelUsage ?? {},
        });
        turn.denials.push(...(entry.permission_denials ?? []).map((item) => ({ tool: item.tool_name, input: item.tool_input ?? {} })));
      }
    }
    turn.result = turn.results.at(-1) ?? null;
    turn.reply = turn.result?.text ?? '';
    turn.serviceFailure = serviceFailure({ result: turn.result, stderr, lastError: turn.lastError });
    turn.finished = !killed && !!turn.result && !turn.result.isError;
    turn.costUsd = killed ? null : turn.result?.costUsd;
  });

  run.apiCalls = apiCalls.size;
  run.toolCalls = tools.size;
  // Every turn needs a cost and the totals may only grow; otherwise the real cost is unknown (null), never guessed.
  const totals = run.turns.map((turn) => turn.costUsd);
  if (totals.length && totals.every((total, i) => Number.isFinite(total) && total >= (totals[i - 1] ?? 0))) run.costUsd = totals.at(-1);
  for (const [model, usage] of Object.entries(run.turns.findLast((turn) => turn.result)?.result.modelUsage ?? {})) {
    run.tokens[model] = {
      input: usage.inputTokens ?? 0,
      output: usage.outputTokens ?? 0,
      cacheRead: usage.cacheReadInputTokens ?? 0,
      cacheWrite: usage.cacheCreationInputTokens ?? 0,
    };
  }
  return run;
}

/** The model may write a short skill name; the full one is taken from the list of the session if it is unique. */
function fullSkillName(name, skills) {
  const plain = name.replace(/^\//, '');
  if (plain.includes(':') || skills.includes(plain)) return plain;
  const full = [...new Set(skills.filter((skill) => skill.endsWith(`:${plain}`)))];
  return full.length === 1 ? full[0] : plain;
}
