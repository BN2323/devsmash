const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRunner, inside } = require('../runner');
const { createCode, urlPath, build } = require('../code');

const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'studio run ')));
function studio(fields = {}) {
  const dir = temp(), work = temp(), seen = [], waits = [];
  const send = (kind, d, id, info) => { seen.push({ kind, id, info }); waits.forEach(w => w()); };
  const settings = path.join(work, 'settings.json');
  fs.writeFileSync(settings, '{}');
  const r = createRunner({ env: process.env, settings, work, send, onDone() {}, command: `node "${path.join(__dirname, 'fake-claude.js')}"`, findAgent: (_d, id) => ({ id, fields: { name: id, ...fields }, body: 'You build "things".' }) });
  const next = (kind, n = 1) => new Promise((done, fail) => { const t = setTimeout(() => fail(new Error(`no ${kind}`)), 15000), look = () => { const f = seen.filter(e => e.kind === kind); if (f.length >= n) { clearTimeout(t); done(f[n - 1].info); } }; waits.push(look); look(); });
  const said = () => seen.filter(e => e.kind === 'event' && e.info.type === 'assistant').map(e => e.info.message.content[0].text);
  return { dir, work, r, seen, next, said, args: () => seen.find(e => e.info?.subtype === 'init').info.args };
}

test('a dev keeps one live session, and a follow-up reuses it', async t => {
  const s = studio({ model: 'opus', skills: ['a'] });
  t.after(() => s.r.stopAll());
  await s.r.run(s.dir, { id: 'builder', prompt: 'one', access: 'ask', effort: 'high' });
  assert.equal((await s.next('ended')).code, 0);
  assert.equal(await s.next('delta'), 'he');
  const args = s.args(), after = f => args[args.indexOf(f) + 1];
  assert.equal(fs.readFileSync(after('--append-system-prompt-file'), 'utf8'), 'You build "things".');
  assert.ok(!args.includes('--agent'));
  assert.deepEqual([after('--model'), after('--effort'), after('--permission-mode')], ['opus', 'high', 'manual']);
  const sessionId = '11111111-1111-4111-8111-111111111111', pid = [...s.r.sessions.values()][0].child.pid;
  await s.r.run(s.dir, { id: 'builder', prompt: 'two', access: 'ask', effort: 'high', sessionId });
  await s.next('ended', 2);
  assert.equal([...s.r.sessions.values()][0].child.pid, pid);
  assert.equal(s.seen.filter(e => e.info?.type === 'result')[1].info.turn_cost_usd, 1);
  // Another model needs a new process, which picks the same chat up again.
  await s.r.run(s.dir, { id: 'builder', prompt: 'three', access: 'ask', model: 'claude-opus-5-6', sessionId });
  await s.next('ended', 3);
  const last = s.seen.filter(e => e.info?.subtype === 'init').at(-1).info.args;
  assert.ok(last.includes('--resume') && last.includes('claude-opus-5-6'));
});
test('a message sent while a dev works is answered before the job ends', async t => {
  const s = studio();
  t.after(() => s.r.stopAll());
  await s.r.run(s.dir, { id: 'b', prompt: 'wait', access: 'full' });
  await s.r.run(s.dir, { id: 'b', prompt: 'more', access: 'full' });
  await s.next('ended');
  assert.equal(s.seen.filter(e => e.info?.type === 'result').length, 2);
  assert.equal(s.seen.filter(e => e.kind === 'ended').length, 1);
});
test('commands wait for a yes, edits inside the project do not', async t => {
  const use = (tool, input) => ({ id: 'b', prompt: `use~${tool}~${JSON.stringify(input)}`, access: 'ask' });
  const s = studio(), e = studio(), o = studio(), n = studio();
  t.after(() => [s, e, o, n].forEach(x => x.r.stopAll()));
  await Promise.all([s.r.run(s.dir, use('Bash', { command: 'npm test' })), e.r.run(e.dir, use('Edit', { file_path: path.join(e.dir, 'a.js') })), o.r.run(o.dir, use('Edit', { file_path: path.join(os.tmpdir(), 'x.js') })), n.r.run(n.dir, use('Bash', { command: 'rm x' }))]);
  const q = await s.next('asked');
  assert.deepEqual([q.tool, q.input.command, q.always], ['Bash', 'npm test', true]);
  s.r.answer(s.dir, 'b', q.id, { allow: true, always: true });
  await s.next('ended');
  const reply = JSON.parse(s.said()[0]);
  assert.equal(reply.behavior, 'allow');
  assert.equal(reply.updatedPermissions[0].destination, 'session'); // never written to the project's settings
  await e.next('ended');
  assert.ok(!e.seen.some(x => x.kind === 'asked'));
  await o.next('asked');
  await n.next('asked');
  n.r.answer(n.dir, 'b', 'r1', { allow: false, note: 'too risky' });
  await n.next('ended');
  assert.match(JSON.parse(n.said()[0]).message, /too risky/);
  assert.throws(() => n.r.answer(n.dir, 'b', 'r1', { allow: true }), /expired/);
});
test('pictures and files reach the dev, and read-only devs stay read-only', async t => {
  const s = studio({ tools: 'Read, Grep' });
  t.after(() => s.r.stopAll());
  const file = s.r.attach('..\\..\\my logo?.png', new Uint8Array([1, 2]));
  assert.ok(inside(path.join(s.work, 'attachments'), file));
  await s.r.run(s.dir, { id: 'b', prompt: 'look', access: 'edit', images: [{ type: 'image/png', data: 'AA==' }], attached: [file, path.join(os.homedir(), 'secret')] });
  await s.next('ended');
  assert.match(s.said()[0], /^heard \[image\]\|look\n\nAttached files:\n- .*my logo_\.png$/);
  const args = s.args();
  assert.equal(args[args.indexOf('--tools') + 1], 'Read,Grep,AskUserQuestion');
  assert.ok(args.includes('--strict-mcp-config'));
});
test('a dev warmed up while you type is the one that answers', async t => {
  const s = studio(), sessionId = '11111111-1111-4111-8111-111111111111', o = { id: 'b', access: 'ask', sessionId };
  t.after(() => s.r.stopAll());
  s.r.warm(s.dir, o);
  const pid = [...s.r.sessions.values()][0].child.pid;
  assert.equal(s.r.running.size, 0);
  await s.r.run(s.dir, { ...o, prompt: 'one' });
  assert.equal((await s.next('ended')).code, 0);
  assert.equal([...s.r.sessions.values()][0].child.pid, pid);
});
test('stopping ends the job once and says so', async t => {
  const s = studio();
  t.after(() => s.r.stopAll());
  await s.r.run(s.dir, { id: 'b', prompt: 'hang', access: 'ask' });
  while (!s.seen.some(e => e.info?.subtype === 'init')) await new Promise(r => setTimeout(r, 30));
  s.r.stop(s.r.runKey(s.dir, 'b'));
  assert.equal((await s.next('ended')).stopped, true);
  assert.equal(s.r.running.size, 0);
});
test('each kind of computer gets its own editor download', () => {
  for (const [p, a, name] of [['win32', 'x64', 'win32-x64'], ['win32', 'arm64', 'win32-x64'], ['darwin', 'arm64', 'darwin-arm64'], ['linux', 'x64', 'linux-x64']]) {
    const b = build(p, a);
    assert.equal(b.name, name);
    assert.match(b.sha256, /^[0-9a-f]{64}$/);
    assert.ok(b.url.includes(`-${name}-`));
  }
  assert.throws(() => build('sunos', 'x64'), /not available/);
});
test('a project gets the extensions its languages need', () => {
  const { helpersFor } = require('../code');
  assert.deepEqual(helpersFor(['a.py', 'b.py', 'x.go', 'readme.md']).list.map(h => h.name), ['Python', 'Go']);
  assert.deepEqual(helpersFor(['a.py'], ['MS-Python.python']).list[0].ids, ['detachhead.basedpyright']);
  assert.deepEqual(helpersFor(['a.js', 'index.html', '.claude/skills/x/run.py']).list, []);
  const unity = helpersFor(['Assets/P.cs', 'ProjectSettings/ProjectVersion.txt']);
  assert.ok(unity.unity && !unity.list.length);
});
test('the editor only opens files that are in the project', () => {
  const work = temp(), dir = temp(), code = createCode({ env: process.env, work });
  fs.writeFileSync(path.join(dir, 'a.js'), '');
  code.tell(dir, { file: 'a.js', line: 3 });
  const m = JSON.parse(fs.readFileSync(path.join(work, 'vscode', 'inbox.json'), 'utf8'));
  assert.deepEqual([m.file, m.line, m.folder], ['a.js', 3, dir]);
  assert.throws(() => code.tell(dir, { file: '../x.js' }), /outside/);
  assert.throws(() => code.tell(dir, { file: 'gone.js' }), /not there/);
  assert.equal(code.allowed('http://127.0.0.1:80/'), false);
  if (process.platform === 'win32') assert.equal(urlPath('C:\\My Work\\a'), '/c:/My Work/a');
});
test('switching to Run all in the middle of a job answers what is waiting, and nothing more is asked', async t => {
  const use = (tool, input) => ({ id: 'b', prompt: `use~${tool}~${JSON.stringify(input)}`, access: 'ask' });
  const s = studio(), q = studio(), f = studio();
  t.after(() => [s, q, f].forEach(x => x.r.stopAll()));
  await Promise.all([s.r.run(s.dir, use('Bash', { command: 'npm test' })), q.r.run(q.dir, use('AskUserQuestion', { questions: [] })), f.r.run(f.dir, { ...use('mcp__x__y', {}), access: 'full' })]);
  await Promise.all([s.next('asked'), q.next('asked')]);
  s.r.setAccess(s.dir, 'full'); q.r.setAccess(q.dir, 'full');
  await Promise.all([s.next('ended'), f.next('ended')]);
  assert.equal((await s.next('asked', 2)).gone, true);
  assert.equal(JSON.parse(s.said()[0]).behavior, 'allow');
  assert.ok(!f.seen.some(e => e.kind === 'asked')); // Run all never asks, whatever the tool is
  assert.equal(q.seen.filter(e => e.kind === 'asked').length, 1); // a real question still waits for you
});
