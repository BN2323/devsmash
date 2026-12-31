const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRunner } = require('../runner');
const { createEngines, find, split } = require('../engines');
const talk = require('../talk');

const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'studio tool ')));
function studio(kind, fields = {}) {
  const dir = temp(), work = temp(), seen = [], waits = [];
  const send = (k, _d, id, info) => { seen.push({ kind: k, id, info }); waits.forEach(w => w()); };
  const engines = { start: (_id, cwd) => spawn(process.execPath, [path.join(__dirname, 'fake-agent.js'), kind], { cwd, detached: process.platform !== 'win32' }), connect: (_id, child, o, h) => talk[kind](child, o, h) };
  const r = createRunner({ env: process.env, settings: '', work, send, onDone() {}, engines, findAgent: (_d, id) => ({ id, fields: { name: id, skills: ['vue'], ...fields }, body: 'You build things.\n\nSkills that suit your role: vue. Load one with the Skill tool only when the task needs it.' }) });
  const next = (k, n = 1) => new Promise((done, fail) => { const t = setTimeout(() => fail(new Error(`no ${k}`)), 15000), look = () => { const f = seen.filter(e => e.kind === k); if (f.length >= n) { clearTimeout(t); done(f[n - 1].info); } }; waits.push(look); look(); });
  const said = () => seen.filter(e => e.info?.type === 'assistant').flatMap(e => e.info.message.content).filter(b => b.type === 'text').map(b => b.text);
  return { dir, r, seen, next, said, go: (prompt, o = {}) => r.run(dir, { id: 'b', engine: kind, access: 'ask', prompt, ...o }) };
}

test('an ACP tool gets the role once, keeps its chat, and uses the chosen model', async t => {
  const s = studio('acp');
  t.after(() => s.r.stopAll());
  await s.go('hello', { model: 'b' });
  assert.equal((await s.next('ended')).code, 0);
  assert.match(s.said()[0], /set model=b[\s\S]*You build things\.[\s\S]*\.claude\/skills\/vue\/SKILL\.md[\s\S]*hello$/);
  assert.doesNotMatch(s.said()[0], /Skill tool/);
  await s.go('again', { model: 'b', sessionId: 's-1234567' });
  await s.next('ended', 2);
  assert.equal(s.said()[1], 'heard again');
  await s.go('more', { sessionId: 'gone-1234567' });
  await s.next('ended', 3);
  assert.match(s.seen.filter(e => e.info?.type === 'result').at(-1).info.result, /No conversation found/);
});
test('access levels decide what an ACP tool may do', async t => {
  const out = path.join(os.tmpdir(), 'elsewhere.txt');
  const list = [['ask', 'edit', 'a.txt', 'y'], ['auto', 'execute', 'npm test', null], ['auto', 'read', out, null], ['auto', 'edit', 'a.txt', 'y'], ['ask', 'edit', '.git/config', null], ['ask', 'edit', out, null], ['ask', 'execute', 'npm test', null], ['edit', 'edit', 'a.txt', 'y'], ['edit', 'execute', 'npm test', 'n'], ['look', 'edit', 'a.txt', 'n'], ['look', 'read', 'a.txt', 'y'], ['look', 'read', out, 'n'], ['full', 'execute', 'npm test', 'y']];
  const all = list.map(() => studio('acp'));
  t.after(() => all.forEach(s => s.r.stopAll()));
  await Promise.all(list.map(async ([access, kind, file, answer], i) => {
    const s = all[i];
    await s.go(`use~${kind}~${file}`, { access });
    if (!answer) { const q = await s.next('asked'); s.r.answer(s.dir, 'b', q.id, { allow: true, always: true }); }
    await s.next('ended');
    assert.equal(s.said().at(-1), `answer ${answer || 'y'}`, `${access} ${kind} ${file}`); // never "always", which some tools save for every project
  }));
});
test('a read-only dev stays read-only, and an edit shows only the lines that changed', async t => {
  const s = studio('acp', { tools: 'Read, Grep' }), e = studio('acp');
  t.after(() => { s.r.stopAll(); e.r.stopAll(); });
  await Promise.all([s.go('use~edit~a.txt', { access: 'full' }), e.go('edit~x~a.txt')]);
  await Promise.all([s.next('ended'), e.next('ended')]);
  assert.equal(s.said().at(-1), 'answer n');
  const step = e.seen.flatMap(x => x.info?.message?.content || []).find(b => b.type === 'tool_use');
  assert.deepEqual([step.name, step.input.old_string, step.input.new_string], ['Edit', 'two', '2']);
});
test('Codex is started with the right limits, asks, and reads a message mid-job', async t => {
  const [a, b, c, d, w, f] = [1, 2, 3, 4, 5, 6].map(() => studio('codex'));
  t.after(() => [a, b, c, d, w, f].forEach(s => s.r.stopAll()));
  await Promise.all([a.go('hi', { access: 'look' }), b.go('run~npm test'), c.go('run~npm test', { access: 'edit' }), d.go('run~Get-Content a.txt', { access: 'look' }), w.go('wait'), f.go('fail')]);
  const q = await b.next('asked');
  assert.equal(q.input.command, 'npm test');
  b.r.answer(b.dir, 'b', q.id, { allow: true, always: true });
  await w.next('event');
  await new Promise(r => setTimeout(r, 300));
  await w.go('more');
  await Promise.all([a, b, c, d, w, f].map(s => s.next('ended')));
  const start = JSON.parse(a.said()[0].slice(8));
  assert.deepEqual([start.sandbox, start.approvalPolicy, start.config.commit_attribution], ['read-only', 'untrusted', '']);
  assert.match(start.developerInstructions, /You build things/);
  assert.deepEqual([b, c, d, w].map(s => s.said()[0]), ['decision acceptForSession', 'decision decline', 'decision accept', 'steered more']);
  assert.equal(f.seen.find(e => e.info?.type === 'result').info.result, 'You reached your limit.');
});
test('only plain reads inside the project skip the question', () => {
  for (const ok of ['Get-Content index.html', 'ls', 'Get-ChildItem -Recurse src', "Select-String -Pattern 'a b' x.js"]) assert.ok(talk.onlyReads(ok), ok);
  for (const no of ['Get-Content a; rm b', 'cat ../secret', 'cat ~/.ssh/id', 'type C:\\x', 'cat /etc/passwd', 'ls $(rm x)', 'cat a > b', 'cat a | sh', 'node a.js', 'cat a\nrm b', 'cat "\\\\host\\x"', 'Get-Content `x']) assert.ok(!talk.onlyReads(no), no);
});
test('keys are stored encrypted, and only OpenCode is given them', () => {
  const work = temp(), bin = temp(), end = process.platform === 'win32' ? '.cmd' : '';
  for (const n of ['codex', 'opencode']) fs.writeFileSync(path.join(bin, n + end), '', { mode: 0o755 });
  const lock = { isEncryptionAvailable: () => true, encryptString: s => Buffer.from([...s].reverse().join('')), decryptString: b => [...b.toString()].reverse().join('') };
  const e = createEngines({ env: { PATH: bin }, work, lock });
  e.setKey('openai', ' sk-test-123 ');
  assert.ok(!fs.readFileSync(path.join(work, 'keys.json'), 'utf8').includes('sk-test'));
  assert.ok(!JSON.stringify([e.savedKeys(), e.list()]).includes('sk-test'));
  assert.deepEqual(e.savedKeys().filter(k => k.saved).map(k => k.id), ['openai']);
  assert.ok(e.list().find(x => x.id === 'codex').found && !e.list().find(x => x.id === 'claude').found);
  e.setKey('openai', '');
  assert.ok(!e.savedKeys().some(k => k.saved));
  assert.throws(() => e.setKey('__proto__', 'x'), /Choose/);
  assert.throws(() => e.addTool('Mine', 'not-a-real-program --acp'), /not found/);
  e.addTool('Mine', `"${process.execPath}" acp`);
  assert.equal(e.list().at(-1).id, 'my-mine');
  assert.deepEqual(split('"a b" --c d'), ['a b', '--c', 'd']);
  assert.equal(find('./codex', { PATH: bin }), null); // never from the project folder
});
test('the app can tell whether a tool is signed in', async () => {
  const bin = temp(), win = process.platform === 'win32';
  const fake = (name, words, code = 0) => fs.writeFileSync(path.join(bin, name + (win ? '.cmd' : '')), win ? `@echo ${words}\r\n@exit /b ${code}\r\n` : `#!/bin/sh\necho '${words}'\nexit ${code}\n`, { mode: 0o755 });
  const e = createEngines({ env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH || process.env.Path}`, Path: undefined }, work: temp(), lock: {} });
  fake('claude', '{"loggedIn": true}'); fake('codex', 'Not logged in', 1); fake('opencode', '');
  assert.deepEqual((await Promise.all(['claude', 'codex', 'opencode'].map(e.state))).map(r => r.on), [true, false, true]);
  fake('claude', '{"loggedIn": false}', 1); fake('codex', 'Logged in using ChatGPT');
  assert.deepEqual((await Promise.all(['claude', 'codex'].map(e.state))).map(r => r.on), [false, true]);
  fake('claude', 'unknown command', 1);
  assert.equal((await e.state('claude')).on, null);
});
