const { describe, test } = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const git = require('../git');
const { createGitHub, repoOf } = require('../github');

function make(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-hub-')), dir = path.join(root, 'work'), other = path.join(root, 'other'), hub = path.join(root, 'hub.git');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const at = d => (...a) => execFileSync('git', a, { cwd: d, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  at(root)('init', '-q', '--bare', '-b', 'main', hub);
  const set = d => { for (const [k, v] of [['user.name', 'T'], ['user.email', 't@example.com'], ['core.autocrlf', 'false']]) at(d)('config', k, v); };
  fs.mkdirSync(dir); at(dir)('init', '-q', '-b', 'main'); set(dir);
  const put = (f, s, d = dir) => fs.writeFileSync(path.join(d, f), s), get = f => fs.readFileSync(path.join(dir, f), 'utf8');
  return { root, dir, other, hub, raw: at(dir), at, set, put, get, trash: async f => fs.rmSync(f) };
}
describe('git tools', { concurrency: 4 }, () => {
  test('history, undoing a commit and reverting', async t => {
    const p = make(t);
    p.put('a.txt', '1\n'); await git.commit(p.dir, ['a.txt'], 'first', 'why');
    p.raw('remote', 'add', 'origin', p.hub); await git.push(p.dir);
    p.put('a.txt', '2\n'); await git.commit(p.dir, ['a.txt'], 'second');
    const h = await git.history(p.dir);
    assert.deepEqual(h.map(c => [c.title, c.body, c.local]), [['second', '', true], ['first', 'why', false]]);
    assert.deepEqual((await git.changedFiles(p.dir, h[1].parent, h[1].hash)).map(f => f.path), ['a.txt']);
    await git.undoCommit(p.dir);
    assert.equal(p.get('a.txt'), '2\n');
    await assert.rejects(git.undoCommit(p.dir), /already online/);
    await git.commit(p.dir, ['a.txt'], 'again');
    await git.revert(p.dir, (await git.history(p.dir))[0].hash);
    assert.equal(p.get('a.txt'), '1\n');
  });
  test('discarding puts back only the chosen files', async t => {
    const p = make(t);
    p.put('a.txt', '1\n'); p.put('b.txt', '1\n'); await git.commit(p.dir, ['a.txt', 'b.txt'], 'first');
    p.put('a.txt', '2\n'); p.put('b.txt', '2\n'); p.put('new.txt', 'x');
    await git.discard(p.dir, ['a.txt', 'new.txt'], p.trash);
    assert.deepEqual([p.get('a.txt'), p.get('b.txt'), fs.existsSync(path.join(p.dir, 'new.txt'))], ['1\n', '2\n', false]);
  });
  test('pull joins separate work, and backs out cleanly when the same lines changed', async t => {
    const p = make(t);
    p.put('a.txt', '1\n'); p.put('b.txt', '1\n'); await git.commit(p.dir, ['a.txt', 'b.txt'], 'first');
    p.raw('remote', 'add', 'origin', p.hub); await git.push(p.dir);
    p.at(p.root)('clone', '-q', p.hub, p.other); p.set(p.other);
    const theirs = async (f, s) => { p.put(f, s, p.other); await git.commit(p.other, [f], 'theirs'); await git.push(p.other); };
    await theirs('b.txt', 'theirs\n');
    p.put('a.txt', 'mine\n'); await git.commit(p.dir, ['a.txt'], 'mine');
    await git.fetch(p.dir);
    const s = await git.status(p.dir);
    assert.deepEqual([s.ahead, s.behind, s.online], [1, 1, ['main']]);
    await git.pull(p.dir);
    assert.deepEqual([p.get('a.txt'), p.get('b.txt')], ['mine\n', 'theirs\n']);
    await theirs('a.txt', 'other\n');
    const head = p.raw('rev-parse', 'HEAD');
    await assert.rejects(git.pull(p.dir), /same lines in a\.txt/);
    assert.equal(p.raw('rev-parse', 'HEAD'), head); assert.equal(p.raw('status', '--porcelain'), '');
  });
});
test('GitHub addresses are recognised', () => {
  assert.equal(repoOf('https://github.com/me/my.app.git'), 'me/my.app');
  assert.equal(repoOf('git@github.com:me/app.git'), 'me/app');
  assert.equal(repoOf('https://github.com.evil.io/me/app.git'), null);
  assert.equal(repoOf('https://gitlab.com/me/app'), null);
});
test('pull requests are listed, opened, merged and checked out', async t => {
  const p = make(t), calls = [];
  p.put('a.txt', '1\n'); await git.commit(p.dir, ['a.txt'], 'first');
  p.raw('remote', 'add', 'origin', 'https://github.com/me/app.git');
  p.raw('config', `url.${p.hub}.insteadOf`, 'https://github.com/me/app.git'); // Git goes to the local stand-in
  p.raw('push', '-q', 'origin', 'main:feature');
  const pr = (n, branch, fork) => ({ number: n, title: `PR ${n}`, state: 'open', user: { login: 'me' }, head: { ref: branch, sha: 'abc', repo: { full_name: fork ? 'you/app' : 'me/app' } }, base: { ref: 'main', repo: { full_name: 'me/app' } }, html_url: 'https://github.com/x', created_at: '2026-01-01' });
  const server = http.createServer((q, s) => { let b = ''; q.on('data', c => { b += c; }); q.on('end', () => {
    calls.push([q.method, q.url, b && JSON.parse(b), q.headers.authorization]);
    const say = (o, code = 200) => { s.writeHead(code, { 'content-type': 'application/json' }); s.end(JSON.stringify(o)); };
    if (q.headers.authorization !== 'Bearer good') return say({ message: 'Bad credentials' }, 401);
    if (q.url === '/user') return say({ login: 'me' });
    if (q.url === '/repos/me/app') return say({ full_name: 'me/app', default_branch: 'main', permissions: { push: true } });
    if (q.method === 'POST' && q.url.endsWith('/pulls')) return JSON.parse(b).title === 'dup' ? say({ message: 'Validation Failed', errors: [{ message: 'A pull request already exists' }] }, 422) : say(pr(9, JSON.parse(b).head));
    if (q.url.endsWith('/merge')) return say({ merged: true });
    if (q.url.includes('/files')) return say([{ filename: 'a.txt', status: 'added', patch: '@@ -0,0 +1 @@\n+1' }]);
    if (q.url.includes('/comments')) return say([]);
    if (q.url.includes('/check-runs')) return say({ check_runs: [{ name: 'test', status: 'completed', conclusion: 'failure' }, { name: 'lint', status: 'in_progress' }] });
    if (/\/pulls\/\d+$/.test(q.url)) return say(pr(7, 'feature'));
    say([pr(7, 'feature'), pr(8, 'main', true)]);
  }); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  let token = null;
  const hub = createGitHub({ base: `http://127.0.0.1:${server.address().port}`, find: async () => token });
  assert.deepEqual(await hub.overview(p.dir), { user: null });
  token = 'stale';
  assert.equal(await hub.account(p.dir), null); // an old sign-in counts as signed out
  token = 'good';
  const o = await hub.overview(p.dir);
  assert.deepEqual([o.user.login, o.main, o.pulls.map(x => [x.number, x.fork])], ['me', 'main', [[7, false], [8, true]]]);
  assert.ok(!JSON.stringify(o).includes('good'));
  const d = await hub.details(p.dir, 7);
  assert.deepEqual([d.checks, d.files[0].status], [{ total: 2, failed: ['test'], waiting: 1 }, 'A']);
  await assert.rejects(hub.create(p.dir, { title: 'x', into: 'main' }), /You are on main/);
  p.raw('switch', '-q', '-c', 'work');
  assert.equal((await hub.create(p.dir, { title: ' New ', body: 'b', into: 'main' })).number, 9);
  assert.deepEqual(calls.at(-1)[2], { title: 'New', body: 'b', head: 'work', base: 'main', draft: false });
  await assert.rejects(hub.create(p.dir, { title: 'dup', into: 'main' }), /already exists/);
  await hub.merge(p.dir, 7, 'abc', 'squash');
  assert.deepEqual(calls.at(-1).slice(0, 3), ['PUT', '/repos/me/app/pulls/7/merge', { sha: 'abc', merge_method: 'squash' }]);
  await assert.rejects(hub.details(p.dir, '7/../../x'), /not valid/);
  assert.equal(await hub.checkout(p.dir, 7), 'feature');
  assert.equal(p.raw('symbolic-ref', '--short', 'HEAD').trim(), 'feature');
});
