// Lets a dev run on something other than Claude Code. Codex has its own app protocol. Most other agents speak ACP
// (agentclientprotocol.com). Both are turned into the same events the studio already draws for Claude Code.
const path = require('path');

// Some agents write C:\a as /C:/a.
const tidy = p => process.platform === 'win32' ? String(p).replace(/^\/(?=[A-Za-z]:)/, '').replace(/\//g, '\\') : String(p);
const within = (dir, file) => { const rel = path.relative(path.resolve(dir), path.resolve(dir, String(file || ''))); return !rel.startsWith('..') && !path.isAbsolute(rel); };
const cap = (t, n = 20000) => { const s = String(t ?? ''); return s.length > n ? `${s.slice(0, n)}\n…` : s; };
const said = text => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
const step = (id, name, input) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } });
const outcome = (id, text, failed) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: failed, content: cap(text) }] } });

// JSON-RPC, one message per line.
function link(child, { ask, note }) {
  const waiting = new Map();
  let buffer = '', next = 0, closed = null;
  const write = o => { if (!closed) child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...o })}\n`); };
  const end = why => { closed ||= why; for (const w of waiting.values()) w.fail(closed); waiting.clear(); };
  child.stdin.on('error', () => {});
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    const lines = (buffer + chunk).split('\n');
    buffer = lines.pop();
    for (const l of lines) {
      let m;
      try { m = JSON.parse(l); } catch { continue; } // some agents print a plain line first
      if (!m || typeof m !== 'object') continue;
      if (m.method && m.id !== undefined) ask(m.method, m.params || {}, result => write({ id: m.id, result }), message => write({ id: m.id, error: { code: -32601, message } }));
      else if (m.method) note(m.method, m.params || {});
      else if (waiting.has(m.id)) {
        const w = waiting.get(m.id);
        waiting.delete(m.id);
        if (m.error) w.fail(Object.assign(new Error(typeof m.error.data === 'string' ? `${m.error.message}: ${m.error.data}` : m.error.data?.message || m.error.data?.details || m.error.message || 'The agent reported an error.'), { code: m.error.code }));
        else w.done(m.result ?? {});
      }
    }
  });
  child.on('error', end);
  child.on('close', () => end(new Error('The agent stopped.')));
  // limit is for the steps before a dev starts work. The work itself can take as long as it needs.
  const call = (method, params, limit = 0) => new Promise((done, fail) => {
    if (closed) return fail(closed);
    const id = ++next, t = limit && setTimeout(() => { waiting.delete(id); fail(new Error('The agent did not answer. Open it once in a terminal to check that it works and is signed in.')); }, limit);
    waiting.set(id, { done: r => { clearTimeout(t); done(r); }, fail: e => { clearTimeout(t); fail(e); } });
    write({ id, method, params });
  });
  return { call, tell: (method, params) => write({ method, ...(params ? { params } : {}) }) };
}
const START = 60000;
const CLIENT = { name: 'devsmash', title: 'DevSmash', version: require('./package.json').version };

// What to do when an agent asks before a step: 'yes', 'no', or 'ask' the person.
function judge(access, kind, paths, { dir, files, editable }) {
  if (access === 'full') return 'yes';
  const known = paths.length && paths.every(p => within(dir, p) || within(files, p));
  if (['read', 'search'].includes(kind)) return !paths.length || known ? 'yes' : ['ask', 'auto'].includes(access) ? 'ask' : 'no';
  if (['think', 'fetch', 'switch_mode'].includes(kind)) return kind === 'switch_mode' ? 'no' : 'yes';
  if (access === 'look') return 'no';
  const mine = paths.length && paths.every(p => editable(dir, p));
  if (kind === 'edit' && mine) return 'yes';
  if (access === 'edit') return ['delete', 'move'].includes(kind) && mine ? 'yes' : 'no';
  return 'ask';
}
// Codex reads files by running commands. One plain command that can only read, and only inside the project, needs no question.
const READS = /^(?:Get-Content|gc|cat|type|Get-ChildItem|gci|ls|dir|Select-String|Test-Path|Get-Location|pwd|head|tail|wc)(?:\s+[\w.\-*/\\'", ]*)?$/i;
const onlyReads = command => READS.test(command) && !/\.\.|(?:^|[\s'",])[/\\]/.test(command);
// Agents often send a whole file before and after. Only the part that changed is worth showing.
function changed(before, after) {
  const a = String(before || '').split('\n'), b = String(after || '').split('\n');
  let s = 0, e = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  return { old_string: a.slice(s, a.length - e).join('\n'), new_string: b.slice(s, b.length - e).join('\n') };
}

// Shared by both kinds: one turn at a time, the words as they arrive, and the questions still open.
// o: { dir, files, access, model, effort, sessionId, role, editable }. hooks: { event, delta, asked, done, id }
function chat(o, hooks) {
  const c = { id: o.sessionId || null, busy: false, queue: [], asks: new Map(), allowed: new Set(), words: '', used: 0, room: 0, cost: 0, spent: 0, model: '', commands: undefined, since: 0 };
  let n = 0;
  c.hear = text => { c.words += text; hooks.delta(text); };
  c.flush = () => { const t = c.words.trim(); c.words = ''; if (t) hooks.event(said(t)); };
  c.hello = () => hooks.event({ type: 'system', subtype: 'init', session_id: c.id, model: c.model, slash_commands: c.commands });
  c.ask = (tool, input, extra, reply) => { const id = `q${++n}`; reply.question = tool === 'AskUserQuestion'; c.asks.set(id, reply); hooks.asked({ id, tool, input, why: '', about: '', always: false, ...extra }); return id; };
  c.answer = (id, a) => { const r = c.asks.get(id); if (!r) throw new Error('That question has expired.'); c.asks.delete(id); r(a); };
  // Says yes to every step still waiting, but leaves real questions for the person.
  c.settle = () => [...c.asks].filter(([, r]) => !r.question).map(([id]) => { c.answer(id, { allow: true }); return id; });
  c.over = error => {
    c.flush();
    if (c.used) hooks.event({ type: 'assistant', message: { content: [], usage: { input_tokens: c.used } } });
    hooks.event({ type: 'result', is_error: !!error, result: error || '', duration_ms: Date.now() - c.since, turn_cost_usd: Math.max(0, c.cost - c.spent), modelUsage: c.room ? { [c.model || 'model']: { contextWindow: c.room } } : {} });
    c.spent = c.cost;
    if (error) c.queue.length = 0;
    if (c.queue.length) return c.go(c.queue.shift());
    c.busy = false;
    hooks.done(0);
  };
  let ready = null;
  c.go = async content => {
    c.busy = true; c.since = Date.now();
    try { await (ready ||= c.setUp()); await c.turn(content); } catch (e) { c.over(e.message); }
  };
  c.say = content => { if (!c.busy) c.go(content); else c.queue.push(content); };
  return c;
}

function acp(child, o, hooks) {
  const c = chat(o, hooks), steps = new Map();
  let caps = {}, quiet = false, fresh = false, options = [], message = null;
  const wire = link(child, { ask: question, note: heard });
  const init = wire.call('initialize', { protocolVersion: 1, clientCapabilities: {}, clientInfo: CLIENT }, START);
  init.catch(() => {});

  const pick = category => options.find(x => (x.category || x.id) === category && x.type === 'select');
  const values = x => (x?.options || []).flatMap(v => v.options || [v]);
  async function set(category, value) {
    const x = pick(category);
    if (!x || x.currentValue === value || !values(x).some(v => v.value === value)) return false;
    options = (await wire.call('session/set_config_option', { sessionId: c.id, configId: x.id, value }, START)).configOptions || options;
    return true;
  }
  c.setUp = async () => {
    caps = (await init).agentCapabilities || {};
    const place = { cwd: path.resolve(o.dir), mcpServers: [], ...(caps.sessionCapabilities?.additionalDirectories ? { additionalDirectories: [o.files] } : {}) };
    let r;
    try {
      if (!c.id) { r = await wire.call('session/new', place, START); c.id = r.sessionId; fresh = true; }
      else if (caps.sessionCapabilities?.resume) r = await wire.call('session/resume', { sessionId: c.id, ...place }, START);
      else if (caps.loadSession) { quiet = true; r = await wire.call('session/load', { sessionId: c.id, ...place }, START); quiet = false; }
      else throw new Error('This agent cannot reopen an old chat. Press New chat to start again.');
    } catch (e) {
      if (e.code === -32000) throw new Error('This agent is not signed in yet. Open More > AI tools and press Sign in.');
      if (o.sessionId && /not found|no .*session|unknown session/i.test(e.message)) throw new Error('No conversation found');
      throw e;
    }
    hooks.id(c.id);
    options = r.configOptions || [];
    c.options = options; c.models = r.models;
    if (o.model && !await set('model', o.model) && pick('model')?.currentValue !== o.model && r.models?.availableModels?.some(m => m.modelId === o.model)) await wire.call('session/set_model', { sessionId: c.id, modelId: o.model }, START);
    if (o.effort) await set('thought_level', o.effort);
    const modes = values(pick('mode')), mode = o.access === 'look' ? modes.find(m => /plan$|read-?only$/i.test(m.value)) : (o.access === 'auto' && modes.find(m => m.value === 'auto')) || modes.find(m => m.value === 'default');
    if (mode) await set('mode', mode.value);
    c.model = o.model || pick('model')?.currentValue || r.models?.currentModelId || '';
    c.hello();
  };
  c.turn = async content => {
    const parts = content.flatMap(p => p.type === 'text' ? [{ type: 'text', text: p.text }] : caps.promptCapabilities?.image ? [{ type: 'image', mimeType: p.source.media_type, data: p.source.data }] : []);
    // ACP has no place for a dev's instructions, so a new chat starts with them.
    if (fresh) { fresh = false; parts.unshift({ type: 'text', text: `<your_role>\n${o.role}\n</your_role>\n\nThe message from the user follows.` }); }
    const { stopReason: why } = await wire.call('session/prompt', { sessionId: c.id, prompt: parts });
    c.over(why === 'refusal' ? 'The agent declined this request.' : why === 'max_tokens' || why === 'max_turn_requests' ? 'The agent reached its limit before it finished. Send a message to carry on.' : '');
  };

  const merge = u => { const t = { ...steps.get(u.toolCallId), ...Object.fromEntries(Object.entries(u).filter(([, v]) => v != null)) }; steps.set(u.toolCallId, t); return t; };
  const pathsOf = t => [...new Set([...(t.locations || []).map(l => l.path), ...(t.content || []).filter(x => x.type === 'diff').map(x => x.path)].filter(Boolean).map(tidy))];
  const commandOf = t => { const r = t.rawInput, v = r && typeof r === 'object' && Object.entries(r).find(([k]) => /^(command|command_?line|cmd)$/i.test(k))?.[1]; return Array.isArray(v) ? v.join(' ') : v || t.title || ''; };
  const parts = t => {
    const diffs = (t.content || []).filter(x => x.type === 'diff');
    if (diffs.length) return diffs.map(x => x.oldText ? ['Edit', { file_path: tidy(x.path), ...changed(x.oldText, x.newText) }] : ['Write', { file_path: tidy(x.path), content: x.newText }]);
    if (t.kind === 'execute') return [['Bash', { command: commandOf(t) }]];
    if (t.kind === 'read' && pathsOf(t).length === 1) return [['Read', { file_path: pathsOf(t)[0] }]];
    return [['Step', { label: t.title || 'Working' }]];
  };
  function show(t) {
    if (t.shown) return;
    t.shown = true; steps.set(t.toolCallId, t);
    c.flush();
    parts(t).forEach(([name, input], i) => hooks.event(step(i ? `${t.toolCallId}:${i}` : t.toolCallId, name, input)));
  }
  function heard(method, p) {
    if (method !== 'session/update' || quiet || (c.id && p.sessionId !== c.id)) return;
    const u = p.update || {};
    if (u.sessionUpdate === 'agent_message_chunk') {
      if (u.messageId && message && u.messageId !== message) c.flush();
      message = u.messageId || message;
      if (u.content?.type === 'text') c.hear(u.content.text);
    } else if (u.sessionUpdate === 'tool_call' || u.sessionUpdate === 'tool_call_update') {
      const t = merge(u), ended = t.status === 'completed' || t.status === 'failed';
      // An edit says what it changed at the end, so it waits until there is something to show.
      if (ended || (t.status === 'in_progress' && (t.kind !== 'edit' || (t.content || []).some(x => x.type === 'diff')))) show(t);
      if (!ended) return;
      const words = (t.content || []).filter(x => x.type === 'content' && x.content?.type === 'text').map(x => x.content.text).join('\n') || (typeof t.rawOutput === 'string' ? t.rawOutput : '');
      hooks.event(outcome(t.toolCallId, words, t.status === 'failed'));
      steps.delete(t.toolCallId);
    } else if (u.sessionUpdate === 'usage_update') { c.used = u.used || 0; c.room = u.size || 0; if (u.cost?.currency === 'USD') c.cost = u.cost.amount || 0; }
    else if (u.sessionUpdate === 'available_commands_update') { c.commands = (u.availableCommands || []).map(x => x.name); if (c.model) c.hello(); }
    else if (u.sessionUpdate === 'config_option_update') options = u.configOptions || options;
  }
  function question(method, p, reply, fail) {
    if (method !== 'session/request_permission') return fail('Not supported');
    const t = merge(p.toolCall || {}), choices = p.options || [], find = (...kinds) => kinds.map(k => choices.find(x => x.kind === k)).find(Boolean);
    // "Once" is always preferred, because some agents write "always" into the settings for every project.
    const say = yes => { const x = yes ? find('allow_once', 'allow_always') : find('reject_once', 'reject_always'); reply({ outcome: x ? { outcome: 'selected', optionId: x.optionId } : { outcome: 'cancelled' } }); };
    const command = t.kind === 'execute' ? commandOf(t) : '', paths = pathsOf(t), same = JSON.stringify([t.kind, command || t.title, paths]);
    const what = c.allowed.has(same) ? 'yes' : judge(o.access, t.kind || 'other', paths, o);
    if (what !== 'ask') return say(what === 'yes');
    c.flush();
    c.ask(command ? 'Bash' : t.title || 'a tool', command ? { command } : { file_path: paths.join('\n') || t.title }, { about: command && t.title !== command ? t.title : '', always: true }, a => {
      if (a.allow && a.always) c.allowed.add(same);
      if (!a.allow && a.note) c.queue.push([{ type: 'text', text: a.note }]); // ACP cannot carry a reason, so it follows as a message
      say(!!a.allow);
    });
  }
  return c;
}

function codex(child, o, hooks) {
  const c = chat(o, hooks), items = new Map();
  let turn = null;
  const wire = link(child, { ask: question, note: heard });
  const init = wire.call('initialize', { clientInfo: CLIENT, capabilities: { experimentalApi: true } }, START).then(() => wire.tell('initialized'));
  init.catch(() => {});
  c.wire = wire; c.init = init;
  // "untrusted" asks before anything except commands that are known to only read.
  const rules = o.access === 'full' ? { approvalPolicy: 'never', sandbox: 'danger-full-access' } : { approvalPolicy: o.access === 'auto' ? 'on-request' : 'untrusted', sandbox: o.access === 'look' ? 'read-only' : 'workspace-write' };
  c.setUp = async () => {
    await init;
    const place = { cwd: path.resolve(o.dir), ...rules, approvalsReviewer: o.access === 'auto' ? 'auto_review' : 'user', developerInstructions: o.role, config: { commit_attribution: '' }, ...(o.model ? { model: o.model } : {}) };
    let r;
    try { r = c.id ? await wire.call('thread/resume', { threadId: c.id, excludeTurns: true, ...place }, START) : await wire.call('thread/start', place, START); }
    catch (e) { throw c.id && /not found|no rollout/i.test(e.message) ? new Error('No conversation found') : e; }
    c.id = r.thread.id; c.model = r.model;
    hooks.id(c.id); c.hello();
  };
  const input = content => content.map(p => p.type === 'text' ? { type: 'text', text: p.text, text_elements: [] } : { type: 'image', url: `data:${p.source.media_type};base64,${p.source.data}` });
  c.turn = async content => { turn = (await wire.call('turn/start', { threadId: c.id, input: input(content), ...(o.effort ? { effort: o.effort } : {}) })).turn.id; };
  // Codex can read a new message in the middle of a job. If the job has just ended, the message starts the next one.
  c.say = content => {
    if (!c.busy) return c.go(content);
    if (!turn) return c.queue.push(content);
    wire.call('turn/steer', { threadId: c.id, expectedTurnId: turn, input: input(content) }).catch(() => { c.busy ? c.queue.push(content) : c.go(content); });
  };
  // Codex wraps each command in a call to the shell. The part inside is what matters.
  const plain = x => (x.commandActions || []).map(a => a.command).filter(Boolean).join(' && ') || x.command || '';
  const lines = (diff, sign) => String(diff || '').split('\n').filter(l => l[0] === sign && !/^(\+\+\+|---) /.test(l)).map(l => l.slice(1)).join('\n');
  const changes = x => (x.changes || []).map(f => f.kind?.type === 'add' ? ['Write', { file_path: f.path, content: f.diff }] : ['Edit', { file_path: f.path, old_string: f.kind?.type === 'delete' ? f.diff : lines(f.diff, '-'), new_string: f.kind?.type === 'delete' ? '' : lines(f.diff, '+') }]);
  const LABEL = { webSearch: 'Searching the web', imageView: 'Looking at a picture', collabAgentToolCall: 'Working with a helper', contextCompaction: 'Shortening the chat to free up memory', imageGeneration: 'Making a picture' };
  function heard(method, p) {
    if (p.threadId && c.id && p.threadId !== c.id) return; // a helper Codex started by itself
    const x = p.item;
    if (method === 'turn/started') turn = p.turn.id;
    else if (method === 'item/agentMessage/delta') c.hear(p.delta);
    else if (method === 'item/started') {
      items.set(x.id, x);
      if (x.type === 'commandExecution') { c.flush(); hooks.event(step(x.id, 'Bash', { command: plain(x) })); }
      else if (x.type === 'mcpToolCall') { c.flush(); hooks.event(step(x.id, 'Step', { label: `Using ${x.tool} from ${x.server}` })); }
      else if (LABEL[x.type]) { c.flush(); hooks.event(step(x.id, 'Step', { label: x.query ? `Looking up ${x.query}` : LABEL[x.type] })); }
    } else if (method === 'item/completed') {
      items.delete(x.id);
      if (x.type === 'agentMessage') { c.words = x.text || c.words; c.flush(); }
      else if (x.type === 'plan') hooks.event(said(x.text));
      else if (x.type === 'commandExecution') hooks.event(outcome(x.id, x.status === 'declined' ? 'Not run: it was not allowed.' : x.aggregatedOutput || '', x.status !== 'completed'));
      else if (x.type === 'fileChange') { c.flush(); changes(x).forEach(([name, i], n) => { hooks.event(step(`${x.id}:${n}`, name, i)); if (x.status !== 'completed') hooks.event(outcome(`${x.id}:${n}`, 'This edit was not made.', true)); }); }
      else if (x.type === 'mcpToolCall') hooks.event(outcome(x.id, x.error?.message || (x.result?.content || []).map(b => b.text || '').join('\n'), x.status !== 'completed'));
    } else if (method === 'thread/tokenUsage/updated') { c.used = p.tokenUsage.last.totalTokens; c.room = p.tokenUsage.modelContextWindow || 0; }
    else if (method === 'turn/completed') { turn = null; items.clear(); c.over(p.turn.status === 'failed' ? p.turn.error?.message || 'Codex stopped early.' : ''); }
  }
  function question(method, p, reply, fail) {
    const settle = (what, tool, about, extra, yes = 'accept', always = 'acceptForSession') => {
      if (what !== 'ask') return reply({ decision: what === 'yes' ? yes : 'decline' });
      c.flush();
      c.ask(tool, about, extra, a => { reply({ decision: a.allow ? (a.always ? always : yes) : 'decline' }); if (!a.allow && a.note) c.say([{ type: 'text', text: a.note }]); });
    };
    if (method === 'item/commandExecution/requestApproval') return settle(!p.networkApprovalContext && onlyReads(plain(p)) ? 'yes' : judge(o.access, 'execute', [], o), 'Bash', { command: plain(p) || (p.networkApprovalContext ? `Connect to ${p.networkApprovalContext.host}` : 'Continue the running command') }, { about: p.reason || '', always: true });
    if (method === 'item/fileChange/requestApproval') {
      const paths = [...(items.get(p.itemId)?.changes || []).map(f => f.path), ...(p.grantRoot ? [p.grantRoot] : [])];
      return settle(judge(o.access, 'edit', paths, o), 'edit files outside the project', { file_path: paths.join('\n') || 'Unknown files' }, { about: p.reason || '', always: false });
    }
    if (method === 'item/tool/requestUserInput') {
      const list = (p.questions || []).map(q => ({ question: q.question, header: q.header, options: q.options || [], multiSelect: false }));
      return c.ask('AskUserQuestion', { questions: list }, {}, a => reply({ answers: a.allow ? Object.fromEntries(p.questions.map(q => [q.id, { answers: [a.answers?.[q.question]].filter(Boolean) }])) : {} }));
    }
    if (method === 'item/permissions/requestApproval') return reply({ permissions: {}, scope: 'turn' });
    if (method === 'mcpServer/elicitation/request') return reply({ action: 'decline', content: null, _meta: null });
    fail('Not supported');
  }
  return c;
}

module.exports = { acp, codex, judge, changed, onlyReads };
