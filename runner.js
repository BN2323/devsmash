// Runs devs as live sessions, in Claude Code or in another AI tool from engines.js. A session stays open between messages, so a follow-up starts at once.
const { spawn } = require('child_process');
const { randomUUID, createHash } = require('crypto');
const fs = require('fs');
const path = require('path');
const git = require('./git');
const { kill } = require('./engines');

const WIN = process.platform === 'win32';
const UUID = /^[0-9a-f-]{36}$/i;
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const IDLE = 10 * 60 * 1000;
const PLAIN = new Set(['name', 'description', 'tools', 'model', 'skills', 'color']); // agent fields this file can apply itself
const FILE_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit']);
const DRAWING = '*diagram';
// "Run all" answers yes to everything except real questions, plans, and deleting a folder the computer depends on.
const ALWAYS_ASK = r => ['AskUserQuestion', 'ExitPlanMode'].includes(r.tool_name) || (/\b(rm|rmdir|rd|del|Remove-Item)\b/i.test(r.input?.command || '') && /critical|dangerous/i.test(`${r.decision_reason || ''} ${r.description || ''}`));

const asList = v => Array.isArray(v) ? v : v ? String(v).split(',').map(s => s.trim()).filter(Boolean) : [];
const inside = (dir, file) => {
  const rel = path.relative(path.resolve(dir), path.resolve(dir, String(file || '')));
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel) && !/^\.(git|claude)([\\/]|$)/i.test(rel);
};

// findAgent(dir, id) -> parsed agent file. work: a private folder for prompts and attachments.
function createRunner({ env, settings, work, findAgent, send, onDone, engines, command = 'claude' }) {
  const running = new Map(); // key -> job, only while a dev is working
  const sessions = new Map(); // key -> live process, working or waiting
  const runKey = (dir, id) => `${dir}\0${id}`;
  const files = path.join(work, 'attachments');

  const start = (args, dir) => {
    const all = [...args, '--settings', settings];
    // On Windows claude can be a .cmd file, which needs a shell. Arguments are fixed words, checked values or our own paths.
    return WIN ? spawn(`${command} ${all.map(a => /^[\w.,:=\-[\]]+$/.test(a) ? a : `"${a}"`).join(' ')}`, { cwd: dir, env, shell: true, windowsHide: true })
      : spawn(command, all, { cwd: dir, env, detached: true, shell: command.includes(' ') });
  };

  function argsFor(dir, id, { access, model, effort, sessionId }) {
    const agent = findAgent(dir, id);
    if (!agent) throw new Error('This dev has no file in .claude/agents.');
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--replay-user-messages',
      '--forward-subagent-text', '--permission-prompt-tool', 'stdio', '--add-dir', files,
      '--permission-mode', access === 'look' ? 'plan' : access === 'ask' ? 'manual' : access === 'auto' ? 'auto' : 'acceptEdits',
      '--allowedTools', `Skill,WebSearch,WebFetch${access === 'full' ? ',Bash,PowerShell' : ''}`];
    // acceptEdits alone still runs commands such as rm without asking, so edit mode removes the command tools.
    if (!['full', 'look', 'ask', 'auto'].includes(access)) args.push('--disallowedTools', 'Bash,PowerShell,Monitor');
    const tools = asList(agent.fields.tools);
    if (Object.keys(agent.fields).every(k => PLAIN.has(k)) && tools.every(t => /^[\w-]+$/.test(t))) {
      // --agent would replace Claude Code's own instructions. Adding the role to them keeps a dev as capable as the terminal.
      const file = path.join(work, 'prompts', `${createHash('sha1').update(agent.body).digest('hex')}.md`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, agent.body);
      args.push('--append-system-prompt-file', file);
      if (tools.length) args.push('--tools', [...new Set([...tools, 'AskUserQuestion'])].join(','), '--strict-mcp-config');
    } else args.push('--agent', id);
    const chosen = model || agent.fields.model;
    if (chosen && chosen !== 'inherit' && /^[\w.\-[\]]+$/.test(chosen)) args.push('--model', chosen);
    if (EFFORTS.includes(effort)) args.push('--effort', effort);
    if (sessionId && UUID.test(sessionId)) args.push('--resume', sessionId);
    return args;
  }

  // The dev's instructions, for tools that do not read .claude/agents or load skills by themselves.
  function roleFor(dir, id) {
    const agent = findAgent(dir, id);
    if (!agent) throw new Error('This dev has no file in .claude/agents.');
    const skills = asList(agent.fields.skills).filter(s => /^[\w-]+$/.test(s)), tools = asList(agent.fields.tools);
    return { readOnly: tools.length > 0 && !tools.some(t => /^(Edit|Write|NotebookEdit|Bash|PowerShell)\b/.test(t)),
      text: [agent.body.replace(/\n*Skills that suit your role: .*$/m, '').trim(),
        skills.length ? `Notes that suit your role are in ${skills.map(s => `.claude/skills/${s}/SKILL.md`).join(', ')}. Read one only when the task needs it.` : '',
        'In this chat you work alone. If your instructions mention an Agent tool or handing work to teammates, do that work yourself.'].filter(Boolean).join('\n\n') };
  }
  function openOther(dir, id, o) {
    const key = runKey(dir, id), role = roleFor(dir, id), access = role.readOnly ? 'look' : o.access || 'ask';
    const config = JSON.stringify([o.engine, access, o.model, o.effort, role.text]), old = sessions.get(key);
    if (old && old.config === config && old.id === (o.sessionId || null) && old.child.exitCode === null) { clearTimeout(old.timer); return old; }
    if (old) close(key);
    const talkTo = { dir, files, access, model: o.model, effort: o.effort, sessionId: o.sessionId || null, role: role.text, editable: inside };
    const child = engines.start(o.engine, dir), s = { talkTo, readOnly: role.readOnly, key, dir, dev: id, child, config, id: o.sessionId || null, waiting: new Set(), asks: new Map(), errors: '' };
    sessions.set(key, s);
    s.chat = engines.connect(o.engine, child, talkTo, {
      event: ev => send('event', dir, id, ev), delta: text => send('delta', dir, id, text), id: value => { s.id = value; },
      asked: q => { send('asked', dir, id, q); onDone(dir, id, 'needs your answer'); }, done: code => finish(s, code),
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', c => { s.errors = (s.errors + c).slice(-2000); });
    child.on('error', e => { s.dead = true; s.failed = e.message; finish(s, -1, e.message); });
    child.on('close', code => { s.dead = true; s.code = code ?? -1; if (sessions.get(key) === s) sessions.delete(key); finish(s, code ?? -1); });
    return s;
  }

  function open(dir, id, options) {
    if (options.engine && options.engine !== 'claude') return openOther(dir, id, options);
    const key = runKey(dir, id), args = argsFor(dir, id, options), config = JSON.stringify([args.filter(a => a !== options.sessionId && a !== '--resume')]);
    const old = sessions.get(key);
    if (old && old.config === config && old.id === (options.sessionId || null) && old.child.exitCode === null) { clearTimeout(old.timer); return old; }
    if (old) close(key);
    const child = start(args, dir), s = { key, dir, dev: id, child, config, id: options.sessionId || null, waiting: new Set(), asks: new Map(), buffer: '', errors: '', spent: 0 };
    sessions.set(key, s);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => { const lines = (s.buffer + chunk).split('\n'); s.buffer = lines.pop(); for (const l of lines) take(s, l); });
    child.stderr.on('data', c => { s.errors = (s.errors + c).slice(-2000); });
    child.stdin.on('error', () => {});
    child.on('error', e => { s.dead = true; s.failed = e.message; finish(s, -1, e.message); });
    child.on('close', code => { s.dead = true; s.code = code ?? -1; take(s, s.buffer); s.buffer = ''; if (sessions.get(key) === s) sessions.delete(key); finish(s, code ?? -1); });
    return s;
  }
  function close(key) {
    const s = sessions.get(key);
    if (!s) return;
    clearTimeout(s.timer);
    sessions.delete(key);
    kill(s.child);
  }

  const write = (s, o) => s.child.stdin.write(`${JSON.stringify(o)}\n`);
  function say(s, content) {
    if (s.chat) return s.chat.say(content);
    const uuid = randomUUID();
    s.waiting.add(uuid);
    write(s, { type: 'user', uuid, message: { role: 'user', content }, parent_tool_use_id: null, session_id: s.id || '' });
  }

  function take(s, line) {
    if (!line.trim()) return;
    let ev;
    try { ev = JSON.parse(line); } catch { return; }
    if (ev.type === 'stream_event') {
      if (!ev.parent_tool_use_id && ev.event?.delta?.type === 'text_delta') send('delta', s.dir, s.dev, ev.event.delta.text);
      return;
    }
    if (ev.type === 'control_request') return question(s, ev);
    if (ev.type === 'control_cancel_request') { s.asks.delete(ev.request_id); send('asked', s.dir, s.dev, { id: ev.request_id, gone: true }); return; }
    if (ev.type === 'user' && ev.isReplay) { s.waiting.delete(ev.uuid); return; }
    if (ev.type === 'system' && ev.subtype === 'init') s.id = ev.session_id;
    if (ev.type === 'result') {
      // The total counts the whole live session, so show only what this turn added.
      const total = ev.total_cost_usd || 0;
      ev.turn_cost_usd = Math.max(0, total - s.spent); s.spent = total;
    }
    if (ev.type === 'assistant' || ev.type === 'user' || ev.type === 'system' || ev.type === 'result') send('event', s.dir, s.dev, ev);
    // A message sent at the last moment starts another turn, so wait for that one too.
    if (ev.type === 'result' && !s.waiting.size) finish(s, 0);
  }

  const reply = (s, id, response) => { s.asks.delete(id); write(s, { type: 'control_response', response: { subtype: 'success', request_id: id, response } }); };
  function question(s, { request_id: id, request: r }) {
    if (r.subtype !== 'can_use_tool') return write(s, { type: 'control_response', response: { subtype: 'error', request_id: id, error: 'Not supported' } });
    s.asks.set(id, r);
    if (s.access === 'full' && !ALWAYS_ASK(r)) return reply(s, id, { behavior: 'allow', updatedInput: r.input });
    if (FILE_TOOLS.has(r.tool_name) && s.access !== 'look' && inside(s.dir, r.input.file_path || r.input.notebook_path)) return reply(s, id, { behavior: 'allow', updatedInput: r.input });
    if (r.tool_name === 'ExitPlanMode') {
      if (r.input.plan) send('event', s.dir, s.dev, { type: 'assistant', message: { content: [{ type: 'text', text: r.input.plan }] } });
      return reply(s, id, { behavior: 'deny', message: 'The user can now see the plan. They chose look-only mode, so stop here and wait for their reply.' });
    }
    send('asked', s.dir, s.dev, { id, tool: r.tool_name, input: r.input, why: r.decision_reason || '', about: r.description || '', always: !!r.permission_suggestions?.length });
    onDone(s.dir, s.dev, 'needs your answer');
  }
  // answer: { allow, always, answers, note }
  function answer(dir, dev, id, a) {
    const s = sessions.get(runKey(dir, dev)), r = s?.asks.get(id);
    if (s?.chat) return s.chat.answer(id, a);
    if (!r) throw new Error('That question has expired.');
    if (!a.allow) return reply(s, id, { behavior: 'deny', message: a.note ? `The user said no: ${a.note}` : 'The user said no. Do not try another way to do the same thing. Ask what they would like, or continue without it.' });
    reply(s, id, { behavior: 'allow', updatedInput: a.answers ? { ...r.input, answers: a.answers } : r.input,
      ...(a.always && r.permission_suggestions ? { updatedPermissions: r.permission_suggestions.map(p => ({ ...p, destination: 'session' })) } : {}) });
  }

  // Changes what devs may do while they are working. More freedom counts at once. Less counts from the next message, except for questions still to come.
  function setAccess(dir, access) {
    for (const s of sessions.values()) {
      if (s.dir !== dir || !running.has(s.key) || s.readOnly) continue;
      s.access = access;
      if (s.talkTo) s.talkTo.access = access;
      if (access !== 'full') continue;
      if (s.chat) { for (const id of s.chat.settle()) send('asked', dir, s.dev, { id, gone: true }); continue; }
      for (const [id, r] of [...s.asks]) if (!ALWAYS_ASK(r)) { reply(s, id, { behavior: 'allow', updatedInput: r.input }); send('asked', dir, s.dev, { id, gone: true }); }
    }
  }

  async function finish(s, code, message) {
    const job = running.get(s.key);
    if (!job || job.session !== s || job.ending) return;
    job.ending = true;
    let changes = null;
    if (job.before) try { changes = await git.finish(s.dir, job.before); } catch (e) { console.warn('No change list:', e.message); }
    running.delete(s.key);
    s.asks.clear();
    s.waiting.clear();
    s.timer = setTimeout(() => close(s.key), IDLE);
    s.timer.unref?.();
    send('ended', s.dir, s.dev, { code, stopped: !!job.stopped, error: message || s.errors.trim(), changes: changes && { before: job.before, after: changes.after, count: changes.files.length, shared: job.shared } });
    if (!job.stopped) onDone(s.dir, s.dev, code === 0 ? 'finished' : 'hit a problem');
  }

  const content = ({ prompt, images = [], attached = [] }) => {
    const names = attached.filter(f => inside(files, f) && fs.existsSync(f));
    const text = [prompt, names.length ? `Attached files:\n${names.map(f => `- ${f}`).join('\n')}` : ''].filter(Boolean).join('\n\n');
    return [...images.map(i => ({ type: 'image', source: { type: 'base64', media_type: i.type, data: i.data } })), ...(text ? [{ type: 'text', text }] : [])];
  };

  async function run(dir, o) {
    const key = runKey(dir, o.id), message = content(o), now = running.get(key);
    if (!message.length) throw new Error('Write a message first.');
    if (now) { // already working: the dev reads this at the next step
      if (now.ending) throw new Error('Just finishing. Send that again in a moment.');
      now.session ? say(now.session, message) : now.later.push(message);
      return;
    }
    // Devs at work together in one folder share its files, so a change list may include a teammate's work.
    const job = { shared: false, later: [message] };
    for (const [k, other] of running) if (k.startsWith(`${dir}\0`) && !k.endsWith(DRAWING)) job.shared = other.shared = true;
    running.set(key, job);
    try {
      fs.mkdirSync(files, { recursive: true });
      const s = open(dir, o.id, o); // starts up while the restore point is made
      s.errors = ''; s.access = o.access;
      try { job.before = await git.snapshot(dir, `Before ${o.id}`); } catch (e) { console.warn('No restore point:', e.message); }
      if (job.stopped) { running.delete(key); close(key); send('ended', dir, o.id, { code: 0, stopped: true }); return; }
      job.session = s;
      if (s.dead) return finish(s, s.code ?? -1, s.failed);
      job.later.splice(0).forEach(m => say(s, m));
    } catch (e) { running.delete(key); throw e; }
  }

  // Opens a dev's session while the user is still typing. Nothing is sent, so it costs nothing.
  function warm(dir, o) {
    const key = runKey(dir, o.id);
    if (running.has(key)) return;
    fs.mkdirSync(files, { recursive: true });
    const s = open(dir, o.id, o);
    clearTimeout(s.timer);
    s.timer = setTimeout(() => { if (!running.has(key) && sessions.get(key) === s) close(key); }, s.id ? IDLE : IDLE / 3);
    s.timer.unref?.();
  }

  function stop(key) {
    const job = running.get(key);
    if (!job) return;
    job.stopped = true;
    kill(job.child || job.session?.child);
  }
  const stopAll = () => { [...running.keys()].forEach(stop); [...sessions.keys()].forEach(close); };
  // Closes a waiting session, so the next message starts with the dev's new settings.
  const refresh = (dir, id) => { for (const key of [...sessions.keys()]) if (!running.has(key) && (id ? key === runKey(dir, id) : key.startsWith(`${dir}\0`))) close(key); };

  function attach(name, data) {
    const bytes = Buffer.from(data);
    if (bytes.length > 30 * 1024 * 1024) throw new Error('That file is over 30 MB. Put it in the project folder and mention its name.');
    const folder = path.join(files, randomUUID().slice(0, 8)), clean = path.basename(String(name)).replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(-100) || 'file';
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, clean), bytes);
    return path.join(folder, clean);
  }
  // Attachments are private copies, so old ones are cleared.
  function tidy(days = 30) {
    let items = [];
    try { items = fs.readdirSync(files); } catch { return; }
    for (const n of items) { const p = path.join(files, n); try { if (Date.now() - fs.statSync(p).mtimeMs > days * 864e5) fs.rmSync(p, { recursive: true, force: true }); } catch { /* in use */ } }
  }
  return { running, sessions, runKey, start, run, warm, answer, setAccess, stop, stopAll, refresh, attach, tidy };
}

module.exports = { createRunner, inside, DRAWING };
