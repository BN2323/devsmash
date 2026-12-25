const { describe, test } = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const git = require('../git');

function make(t, sub = '') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-test-')), dir = path.join(root, sub);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(dir, { recursive: true });
  const raw = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' });
  raw('init', '-q'); raw('config', 'user.name', 'T'); raw('config', 'user.email', 't@example.com'); raw('config', 'core.autocrlf', 'false');
  return { dir, raw, put: (f, s) => fs.writeFileSync(path.join(dir, f), s), get: f => fs.readFileSync(path.join(dir, f), 'utf8'), has: f => fs.existsSync(path.join(dir, f)), trash: async f => fs.rmSync(f) };
}
const names = files => files.map(f => f.status + f.path).sort();

describe('git', { concurrency: 4 }, () => {
test('a folder without git gives no restore point', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(await git.snapshot(dir, 'x'), null);
  assert.equal((await git.status(dir)).repo, false);
  await git.init(dir);
  assert.match(fs.readFileSync(path.join(dir, '.gitignore'), 'utf8'), /^\.env$/m);
  assert.equal((await git.status(dir)).repo, true);
});

for (const sub of ['', 'apps/my site']) test(`undo restores a job and leaves the branch and index alone (${sub || 'repo root'})`, async t => {
  const p = make(t, sub);
  p.put('keep.txt', 'one\n'); p.put('gone.txt', 'bye\n'); p.put('mine.txt', 'a\n');
  await git.commit(p.dir, ['keep.txt', 'gone.txt', 'mine.txt'], 'first');
  p.put('mine.txt', 'my own unsaved edit\n');
  const head = p.raw('rev-parse', 'HEAD'), staged = p.raw('diff', '--cached');
  const before = await git.snapshot(p.dir, 'b');
  p.put('keep.txt', 'two\n'); p.put('new file [1].txt', 'hi\n'); fs.rmSync(path.join(p.dir, 'gone.txt'));
  const done = await git.finish(p.dir, before);
  assert.deepEqual(names(done.files), ['Anew file [1].txt', 'Dgone.txt', 'Mkeep.txt']);
  assert.match(await git.diff(p.dir, done.before, done.after, 'new file [1].txt'), /\+hi/);
  const back = await git.undo(p.dir, done.before, done.after, false, p.trash);
  assert.equal(p.get('keep.txt'), 'one\n'); assert.equal(p.get('gone.txt'), 'bye\n'); assert.equal(p.has('new file [1].txt'), false);
  assert.equal(p.get('mine.txt'), 'my own unsaved edit\n');
  assert.equal(p.raw('rev-parse', 'HEAD'), head); assert.equal(p.raw('diff', '--cached'), staged);
  await git.undo(p.dir, back.before, back.after, false, p.trash); // an undo can itself be undone
  assert.equal(p.get('keep.txt'), 'two\n'); assert.equal(p.get('new file [1].txt'), 'hi\n'); assert.equal(p.has('gone.txt'), false);
});

test('undo asks before losing newer edits', async t => {
  const p = make(t);
  p.put('a.txt', '1\n');
  const before = await git.snapshot(p.dir, 'b');
  p.put('a.txt', '2\n');
  fs.mkdirSync(path.join(p.dir, '.claude')); p.put('.claude/studio-diagram.json', '{}'); // the app's own file is not a dev's change
  const done = await git.finish(p.dir, before);
  assert.deepEqual(names(done.files), ['Ma.txt']);
  p.put('a.txt', '3\n');
  assert.deepEqual(await git.undo(p.dir, done.before, done.after, false, p.trash), { later: ['a.txt'] });
  assert.equal(p.get('a.txt'), '3\n');
  await git.undo(p.dir, done.before, done.after, true, p.trash);
  assert.equal(p.get('a.txt'), '1\n');
});

test('commits only the ticked files, including deletions, and hides passwords in addresses', async t => {
  const p = make(t);
  p.put('a.txt', '1'); p.put('b.txt', '1');
  assert.deepEqual(names((await git.status(p.dir)).files), ['Aa.txt', 'Ab.txt']);
  await git.commit(p.dir, ['a.txt'], 'add a');
  fs.rmSync(path.join(p.dir, 'a.txt'));
  await git.commit(p.dir, ['a.txt'], 'drop a');
  p.raw('remote', 'add', 'origin', 'https://me:secret@example.com/x.git');
  const s = await git.status(p.dir);
  assert.deepEqual(names(s.files), ['Ab.txt']);
  assert.deepEqual(s.log.map(l => l.text), ['drop a', 'add a']);
  assert.equal(s.remote, 'https://example.com/x.git');
  await git.switchTo(p.dir, 'new-login', true);
  assert.equal((await git.status(p.dir)).branch, 'new-login');
  await assert.rejects(git.switchTo(p.dir, '--force', true), /will not work/);
});
test('stops tracking libraries without deleting them', async t => {
  const p = make(t);
  p.put('.gitignore', 'node_module/\n.env'); fs.mkdirSync(path.join(p.dir, 'client/node_modules/x'), { recursive: true });
  p.put('client/node_modules/x/i.js', '1'); p.put('a.txt', '1'); p.raw('add', '-A'); p.raw('commit', '-qm', 'all');
  p.put('a.txt', '2');
  assert.equal((await git.status(p.dir)).junk, 1);
  await git.untrack(p.dir);
  const s = await git.status(p.dir);
  assert.equal(s.junk, 0); assert.deepEqual(names(s.files), ['Ma.txt']);
  assert.ok(p.has('client/node_modules/x/i.js')); assert.equal(p.get('.gitignore'), 'node_module/\n.env\nnode_modules/\n');
});
test('keeps dev files out of the repository without a trace', async t => {
  const p = make(t, 'site');
  fs.mkdirSync(path.join(p.dir, '.claude')); p.put('.claude/x.md', '1'); p.put('a.txt', '1');
  await git.keepLocal(p.dir);
  assert.deepEqual(names((await git.status(p.dir)).files), ['Aa.txt']);
  assert.equal(p.has('.gitignore'), false);
  p.raw('add', '-f', '-A', '.'); p.raw('add', '-f', 'site/.claude/x.md'); p.raw('commit', '-qm', 'all');
  assert.equal((await git.status(p.dir)).tools, 1);
  await git.untrack(p.dir, 'tools');
  const s = await git.status(p.dir);
  assert.equal(s.tools, 0); assert.deepEqual(s.files, []); assert.ok(p.has('.claude/x.md'));
});
});
