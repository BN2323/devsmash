// The AI tools a dev can run on. Claude Code is built into runner.js. The others are started here and spoken to in talk.js.
const { spawn, spawnSync, execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const talk = require('./talk');
const { fetchFile, unpack } = require('./download');

const WIN = process.platform === 'win32';
const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } };

const ENGINES = [
  { id: 'claude', name: 'Claude Code', cmd: ['claude'], login: 'claude', resume: 'claude --resume', get: 'https://code.claude.com/docs' },
  { id: 'codex', name: 'Codex', kind: 'codex', cmd: ['codex', 'app-server'], login: 'codex login', resume: 'codex resume', get: 'https://developers.openai.com/codex/cli' },
  { id: 'antigravity', name: 'Antigravity', cmd: ['agy', 'acp'], login: 'agy', resume: 'agy --conversation', get: 'https://antigravity.google/docs/cli/acp' },
  { id: 'opencode', name: 'OpenCode', cmd: ['opencode', 'acp'], login: 'opencode', resume: 'opencode --session', get: 'https://opencode.ai', keys: true },
  { id: 'gemini', name: 'Gemini CLI', cmd: ['gemini', '--acp'], login: 'gemini', get: 'https://geminicli.com' },
  { id: 'copilot', name: 'GitHub Copilot', cmd: ['copilot', '--acp', '--stdio'], login: 'copilot', get: 'https://github.com/features/copilot/cli' },
  { id: 'cursor', name: 'Cursor', cmd: ['cursor-agent', 'acp'], login: 'cursor-agent login', get: 'https://cursor.com/docs/cli/acp' },
  { id: 'qwen', name: 'Qwen Code', cmd: ['qwen', '--acp'], login: 'qwen', get: 'https://github.com/QwenLM/qwen-code' },
  { id: 'grok', name: 'Grok Build', cmd: ['grok', 'agent', 'stdio'], login: 'grok', get: 'https://grok.com/build' },
];
// API keys go to OpenCode, which can use a model from any of these companies.
const KEYS = {
  openrouter: ['OpenRouter (many models)', 'OPENROUTER_API_KEY'], openai: ['OpenAI', 'OPENAI_API_KEY'], anthropic: ['Anthropic', 'ANTHROPIC_API_KEY'],
  google: ['Google Gemini', 'GEMINI_API_KEY'], deepseek: ['DeepSeek', 'DEEPSEEK_API_KEY'], groq: ['Groq', 'GROQ_API_KEY'], mistral: ['Mistral', 'MISTRAL_API_KEY'], xai: ['xAI', 'XAI_API_KEY'],
};
// One fixed version, checked against these fingerprints after the download. To update: change both from the ACP registry.
const OPENCODE = { version: '2.7.0', files: {
  'win32-x64': ['opencode-windows-x64.zip', 'f4c6984bf4c2a1992ddaba521ffb6d2010928257b625a73c503f7f793c0dd7fa'],
  'win32-arm64': ['opencode-windows-arm64.zip', '72c504b5b96a5bb300c0603dd97d223ebd289a9f48e38c0cd08755eca74b1b71'],
  'darwin-arm64': ['opencode-darwin-arm64.zip', '241b846a3008c6b5ca091f50d9cedcfcebd21b298d51e9b83c451bb2821a055c'],
  'darwin-x64': ['opencode-darwin-x64.zip', 'd6de7ff9c2d230d1db7b0ef7be6b94c586c6bf88c719b9b2c35be849b8781061'],
  'linux-arm64': ['opencode-linux-arm64.tar.gz', '15ed34ebf68256a86b808ccbd99d32e9ab654186487c06d8199acb662edb498a'],
  'linux-x64': ['opencode-linux-x64.tar.gz', 'da3079ad0a80fa2c4c751ac5a14e1d6f7877f2529cbc417a039fe563e7171c60'],
} };

// "my tool" --flag "two words" becomes its parts.
const split = text => [...String(text).matchAll(/"([^"]*)"|(\S+)/g)].map(m => m[1] ?? m[2]);
// Finds a program the way a terminal does, but never in the project folder, where a downloaded project could hide one.
function find(name, env) {
  if (!name) return null;
  const key = Object.keys(env).find(k => k.toUpperCase() === 'PATH') || 'PATH', ends = WIN ? ['.exe', '.cmd', '.bat', ''] : [''];
  const places = path.isAbsolute(name) ? [''] : /[\\/]/.test(name) ? [] : (env[key] || '').split(path.delimiter).filter(p => path.isAbsolute(p));
  for (const p of places) for (const e of ends) { const f = path.join(p, name + e); try { if (fs.statSync(f).isFile() && (!WIN || /\.(exe|cmd|bat)$/i.test(f))) return f; } catch { /* not here */ } }
  return null;
}
function launch(file, args, options) {
  if (WIN && /\.(cmd|bat)$/i.test(file)) return spawn([file, ...args].map(a => /^[\w.:=\-\\/]+$/.test(a) ? a : `"${a.replace(/"/g, '')}"`).join(' '), { ...options, shell: true, windowsHide: true });
  return spawn(file, args, { ...options, windowsHide: true, detached: !WIN });
}

// Stops a program and everything it started.
function kill(child) {
  if (!child?.pid || child.exitCode !== null) return;
  if (WIN) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
  else try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already gone */ }
}

// lock: the computer's own encryption for keys, from Electron.
function createEngines({ env, work, lock, progress = () => {} }) {
  const own = path.join(work, 'tools', `opencode-${OPENCODE.version}`), mine = path.join(work, 'tools.json'), secret = path.join(work, 'keys.json'), known = path.join(work, 'models.json');
  const custom = () => readJson(mine, []).map(t => ({ id: t.id, name: t.name, cmd: split(t.command), command: t.command, custom: true }));
  const all = () => [...ENGINES, ...custom()];
  const get = id => all().find(e => e.id === id);
  const locate = e => find(e.cmd[0], env) || (e.id === 'opencode' && fs.existsSync(own) ? find(path.join(own, e.cmd[0]), env) : null);
  const keys = () => readJson(secret, {});
  const list = () => all().map(e => ({ id: e.id, name: e.name, found: !!locate(e), custom: !!e.custom, command: e.command, get: e.get, signIn: !!e.login, keys: !!e.keys }));
  const need = id => {
    const e = get(id);
    if (!e) throw new Error('That AI tool is not set up on this computer. Choose another one beside this dev\u2019s name.');
    const file = locate(e);
    if (!file) throw new Error(`${e.name} was not found on this computer. Open AI setup to get it.`);
    return { ...e, file };
  };

  function setKey(id, value) {
    if (!Object.hasOwn(KEYS, id)) throw new Error('Choose where the key is from.');
    const all = keys(), clean = String(value || '').trim();
    if (clean) {
      if (!lock.isEncryptionAvailable()) throw new Error('This computer cannot store the key safely, so it was not saved.');
      all[id] = lock.encryptString(clean).toString('base64');
    } else delete all[id];
    fs.writeFileSync(secret, JSON.stringify(all), { mode: 0o600 });
    forget('opencode');
  }
  // Only OpenCode is given the keys. Claude Code and Codex would quietly start charging a key instead of using your plan.
  const keyEnv = () => Object.fromEntries(Object.entries(keys()).flatMap(([id, v]) => { try { return KEYS[id] ? [[KEYS[id][1], lock.decryptString(Buffer.from(v, 'base64'))]] : []; } catch { return []; } }));
  // OpenCode runs commands without asking unless it is told to ask. The studio then answers by the access you chose.
  const asks = { permissions: ['edit', 'shell', 'external_directory'].map(action => ({ action, resource: '*', effect: 'ask' })) };

  function start(id, dir) {
    const e = need(id);
    return launch(e.file, e.cmd.slice(1), { cwd: dir, env: e.id === 'opencode' ? { ...env, ...keyEnv(), OPENCODE_CONFIG_CONTENT: JSON.stringify(asks) } : env });
  }
  const connect = (id, child, o, hooks) => (get(id).kind === 'codex' ? talk.codex : talk.acp)(child, o, hooks);

  // ---- Models ----
  const forget = id => { const m = readJson(known, {}); delete m[id]; fs.writeFileSync(known, JSON.stringify(m)); };
  const asking = new Map();
  function models(id, fresh) {
    const saved = readJson(known, {})[id];
    if (saved && !fresh && Date.now() - saved.when < 864e5) return saved;
    if (!asking.has(id)) asking.set(id, askModels(id).finally(() => asking.delete(id)));
    return asking.get(id);
  }
  async function askModels(id) {
    const e = need(id), dir = path.join(work, 'tools', 'empty');
    fs.mkdirSync(dir, { recursive: true });
    const child = start(id, dir), none = () => {}, c = connect(id, child, { dir, files: dir, access: 'look', role: '', editable: () => false }, { event: none, delta: none, asked: none, done: none, id: none });
    child.stderr?.resume();
    child.on('error', none);
    let found;
    try {
      if (e.kind === 'codex') {
        await c.init;
        const { data } = await c.wire.call('model/list', {}, 60000);
        found = { models: data.filter(m => !m.hidden).map(m => [m.model, m.displayName, m.description]), efforts: [...new Set(data.filter(m => !m.hidden).flatMap(m => m.supportedReasoningEfforts.map(x => x.reasoningEffort)))] };
      } else {
        await c.setUp();
        const pick = k => (c.options || []).find(o => (o.category || o.id) === k && o.type === 'select'), flat = o => (o?.options || []).flatMap(v => v.options || [v]);
        const m = flat(pick('model')).map(v => [v.value, v.name, v.description || '']);
        found = { models: m.length ? m : (c.models?.availableModels || []).map(v => [v.modelId, v.name, v.description || '']), efforts: flat(pick('thought_level')).map(v => v.value) };
      }
    } finally { kill(child); }
    found.when = Date.now();
    fs.writeFileSync(known, JSON.stringify({ ...readJson(known, {}), [id]: found }));
    return found;
  }

  function addTool(name, command) {
    const label = String(name || '').trim().slice(0, 40), parts = split(command);
    if (!label || !parts.length) throw new Error('Give it a name and the command that starts it.');
    if (!find(parts[0], env)) throw new Error(`“${parts[0]}” was not found on this computer. Install it first, or write its full path.`);
    const id = `my-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tool'}`;
    if (get(id)) throw new Error('There is already a tool with that name.');
    fs.writeFileSync(mine, JSON.stringify([...readJson(mine, []), { id, name: label, command: String(command).trim() }], null, 2));
  }
  const removeTool = id => { fs.writeFileSync(mine, JSON.stringify(readJson(mine, []).filter(t => t.id !== id), null, 2)); forget(id); };

  async function getOpenCode() {
    const b = OPENCODE.files[`${process.platform}-${process.arch}`], name = 'OpenCode';
    if (!b) throw new Error('OpenCode is not available for this kind of computer.');
    const file = path.join(work, 'tools', b[0]), staging = `${own}.part`;
    try {
      await fetchFile({ url: `https://github.com/anomalyco/opencode/releases/download/v${OPENCODE.version}/${b[0]}`, sha256: b[1], file, name, needs: .5e9, progress });
      fs.rmSync(staging, { recursive: true, force: true });
      fs.mkdirSync(staging);
      await unpack(file, staging, name);
      fs.renameSync(staging, own);
    } finally { fs.rmSync(file, { force: true }); fs.rmSync(staging, { recursive: true, force: true }); }
  }
  // What to type in a terminal to sign in, or to carry on with a chat.
  const typed = (id, session) => { const e = need(id), go = session ? e.resume : e.login; if (!go) return ''; const [first, ...rest] = go.split(' '), name = first === e.cmd[0] && !find(first, env) ? `"${e.file}"` : first; return [name, ...rest, ...(session ? [session] : [])].join(' '); };
  const ask = (file, args) => new Promise(done => { const shell = WIN && /\.(cmd|bat)$/i.test(file); execFile(shell ? `"${file}"` : file, args, { env, shell, windowsHide: true, timeout: 20000 }, (e, out, err) => done({ ok: !e, out: out.trim(), text: `${out}${err}` })); });
  const version = async () => { const f = locate(ENGINES[0]), r = f && await ask(f, ['--version']); return r?.ok ? r.out : null; };
  // on: true when it is signed in, false when it is not, null when it could not tell.
  async function state(id) {
    const e = need(id);
    if (id === 'opencode') return { on: true };
    if (id === 'claude') { const r = await ask(e.file, ['auth', 'status']), on = /"loggedIn":\s*(true|false)/.exec(r.text)?.[1]; return { on: on ? on === 'true' : null, why: on ? '' : 'Claude Code did not say whether you are signed in.' }; }
    if (id === 'codex') { const r = await ask(e.file, ['login', 'status']); return /not logged in/i.test(r.text) ? { on: false } : r.ok ? { on: true } : { on: null, why: 'Codex did not say whether you are signed in.' }; }
    // The others have no such question, but they only open a chat for someone who is signed in.
    try { await models(id, true); return { on: true }; } catch (err) { return /auth|sign(ed)?[ -]?in|log(ged)?[ -]?in|credential/i.test(err.message) ? { on: false } : { on: null, why: err.message }; }
  }
  return { list, state, start, connect, models, setKey, savedKeys: () => Object.keys(KEYS).map(id => ({ id, name: KEYS[id][0], saved: !!keys()[id] })), addTool, removeTool, getOpenCode, typed, version, name: id => get(id)?.name || 'The agent' };
}
// Installers often add themselves to PATH only for programs started later, so the usual places are looked at too.
const places = env => WIN ? [path.join(env.LOCALAPPDATA || '', 'agy', 'bin'), path.join(env.LOCALAPPDATA || '', 'Programs', 'OpenAI', 'Codex', 'bin'), path.join(os.homedir(), '.opencode', 'bin')]
  : [path.join(os.homedir(), '.opencode', 'bin'), path.join(os.homedir(), '.npm-global', 'bin')];

module.exports = { createEngines, kill, find, split, places, ENGINES, KEYS };
