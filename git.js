// Git for the open project. Arguments never pass through a shell.
// Restore points are private commits under refs/studio. They never touch your branch, index or history.
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const HASH = /^[0-9a-f]{40,64}$/;
const KEEP = 40;
const SAFE = ['--literal-pathspecs', '-c', 'core.fsmonitor=false', '-c', 'core.safecrlf=false'];
const BY_LIST = ['--pathspec-from-file=-', '--pathspec-file-nul'];
const IGNORE = 'node_modules/\n.env\n.env.*\n!.env.example\n.DS_Store\n';
const ME = { GIT_AUTHOR_NAME: 'DevSmash', GIT_AUTHOR_EMAIL: 'studio@localhost', GIT_COMMITTER_NAME: 'DevSmash', GIT_COMMITTER_EMAIL: 'studio@localhost' };

function git(dir, args, { input = '', env = {}, timeout = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile('git', [...SAFE, ...args], { cwd: dir, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env }, timeout, windowsHide: true, maxBuffer: 32 * 1024 * 1024 },
      (e, out, err) => {
        if (!e) return resolve(out);
        const missing = e.code === 'ENOENT' && fs.existsSync(dir);
        reject(Object.assign(new Error(missing ? 'Git was not found. Install it from git-scm.com, then restart this app.' : e.killed ? 'Git took too long.' : (err || out || e.message).trim()), { missing }));
      });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}
const OWN = new Set(['.claude/studio.json', '.claude/studio-diagram.json']); // written by this app, never by a dev
const quiet = (dir, args) => git(dir, args).then(s => s.trim(), () => '');
const check = (...hashes) => { if (!hashes.every(h => HASH.test(h))) throw new Error('That restore point is not valid.'); };
const isRepo = async dir => await quiet(dir, ['rev-parse', '--is-inside-work-tree']) === 'true';
const emptyTree = async dir => (await git(dir, ['mktree'])).trim();

// Writes the current files as a git tree, using a throwaway copy of the index.
async function tree(dir, at) {
  const index = path.resolve(dir, at || (await git(dir, ['rev-parse', '--git-path', 'index'])).trim());
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devsmash-'));
  try {
    const env = { GIT_INDEX_FILE: path.join(tmp, 'index') };
    if (fs.existsSync(index)) fs.copyFileSync(index, env.GIT_INDEX_FILE);
    await git(dir, ['add', '-A', '--', '.'], { env });
    return (await git(dir, ['write-tree'], { env })).trim();
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

async function snapshot(dir, label, parent) {
  const [inside, index] = (await quiet(dir, ['rev-parse', '--is-inside-work-tree', '--git-path', 'index'])).split(/\r?\n/);
  if (inside !== 'true') return null;
  const commit = (await git(dir, ['commit-tree', await tree(dir, index), ...(parent ? ['-p', parent] : []), '-m', label], { env: ME })).trim();
  await git(dir, ['update-ref', `refs/studio/${Date.now()}-${commit.slice(0, 8)}`, commit]);
  const old = (await git(dir, ['for-each-ref', '--sort=-refname', '--format=%(refname)', 'refs/studio'])).split('\n').filter(Boolean).slice(KEEP);
  for (const ref of old) await quiet(dir, ['update-ref', '-d', ref]);
  return commit;
}

async function changed(dir, from, to) {
  const parts = (await git(dir, ['diff', '--no-ext-diff', '--no-renames', '--relative', '--name-status', '-z', from, to])).split('\0');
  const out = [];
  for (let i = 0; i + 1 < parts.length; i += 2) out.push({ status: parts[i][0], path: parts[i + 1] });
  return out;
}
async function diff(dir, from, to, file) {
  check(from, to);
  const text = await git(dir, ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--relative', '--no-color', from, to, '--', file]);
  return text.length > 200000 ? `${text.slice(0, 200000)}\n[The rest is too long to show]` : text;
}

const byDevs = async (...a) => (await changed(...a)).filter(f => !OWN.has(f.path));

// Compares the folder with the restore point taken before a dev started.
async function finish(dir, before) {
  const after = await snapshot(dir, 'After a dev', before);
  return { before, after, files: await byDevs(dir, before, after) };
}

// Puts back only the files changed between two restore points. Newer edits to those files need force.
async function undo(dir, before, after, force, trash) {
  check(before, after);
  const files = await byDevs(dir, before, after);
  const now = await snapshot(dir, 'Before undo');
  const newer = new Set((await changed(dir, after, now)).map(f => f.path));
  const later = files.filter(f => newer.has(f.path)).map(f => f.path);
  if (later.length && !force) return { later };
  const back = files.filter(f => f.status !== 'A').map(f => f.path);
  if (back.length) await git(dir, ['restore', `--source=${before}`, '--worktree', ...BY_LIST], { input: back.join('\0') });
  for (const f of files) if (f.status === 'A' && fs.existsSync(path.join(dir, f.path))) await trash(path.join(dir, f.path));
  return finish(dir, now);
}

async function status(dir) {
  let at;
  try { at = await git(dir, ['rev-parse', '--is-inside-work-tree', '--git-path', 'index', '--show-toplevel', '--show-prefix']); } catch (e) { return { repo: false, missing: !!e.missing }; }
  const [inside, index, root, prefix] = at.split(/\r?\n/);
  if (inside !== 'true') return { repo: false };
  const trees = Promise.all([quiet(dir, ['rev-parse', '-q', '--verify', 'HEAD^{tree}']).then(b => b || emptyTree(dir)), tree(dir, index)]);
  const [[base, now], branch, branches, remote, counts, log, files, tracked, online] = await Promise.all([trees,
    quiet(dir, ['symbolic-ref', '--short', '-q', 'HEAD']), quiet(dir, ['for-each-ref', '--format=%(refname:short)', 'refs/heads']),
    quiet(dir, ['config', '--get', 'remote.origin.url']), quiet(dir, ['rev-list', '--left-right', '--count', '@{u}...HEAD']),
    quiet(dir, ['log', '-n', '20', '--format=%h%x00%s%x00%an%x00%ar']),
    trees.then(([a, b]) => changed(dir, a, b)), git(dir, ['ls-files', '-z']), quiet(dir, ['for-each-ref', '--format=%(refname:lstrip=3)', 'refs/remotes/origin'])]);
  const [behind, ahead] = counts ? counts.split(/\s+/).map(Number) : [null, null];
  return { repo: true, base, now, branch, branches: branches.split('\n').filter(Boolean), online: online.split('\n').filter(b => b && b !== 'HEAD'), remote: remote.replace(/\/\/[^@/]+@/, '//'), ahead, behind, files, junk: tracked.split('\0').filter(f => JUNK.test(f)).length, tools: tracked.split('\0').filter(f => TOOLS.test(f)).length,
    parent: prefix ? root : '', log: log.split('\n').filter(Boolean).map(l => { const [hash, text, who, when] = l.split('\0'); return { hash, text, who, when }; }) };
}

async function init(dir) {
  if (await isRepo(dir)) return;
  await git(dir, ['init']);
  const ignore = path.join(dir, '.gitignore');
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, IGNORE);
  await keepLocal(dir);
}
async function commit(dir, files, message, body = '') {
  if (!files.length) throw new Error('Choose at least one file.');
  if (!message.trim()) throw new Error('Write a short message first.');
  const input = files.join('\0');
  await git(dir, ['add', '-A', ...BY_LIST], { input });
  await git(dir, ['commit', '-m', message.trim(), ...(body.trim() ? ['-m', body.trim()] : []), ...BY_LIST], { input, timeout: 120000 });
}
async function switchTo(dir, name, create) {
  if (name.startsWith('-') || !await quiet(dir, ['check-ref-format', '--branch', name])) throw new Error('That branch name will not work. Try something like new-login.');
  await git(dir, ['switch', ...(create ? ['-c'] : []), name]);
}
async function connect(dir, url) {
  if (!/^(https:\/\/|ssh:\/\/|git@)[^\s]+$/.test(url)) throw new Error('Paste the address of an online repository, starting with https:// or git@.');
  await git(dir, ['remote', 'add', 'origin', url]);
}
// Libraries committed by mistake make Git slow and hide real changes. Files stay on the computer.
const JUNK = /(^|\/)node_modules\//;
const TOOLS = /(^|\/)\.claude\//;
// Dev files stay on this computer. info/exclude is private to it, so not even .gitignore mentions them.
async function keepLocal(dir) {
  if (!await isRepo(dir) || (await git(dir, ['ls-files', '-z', '--', '.claude']))) return; // someone chose to share them
  await exclude(dir);
}
async function exclude(dir) {
  const file = path.resolve(dir, (await git(dir, ['rev-parse', '--git-path', 'info/exclude'])).trim());
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (/^\.claude\/\s*$/m.test(old)) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${old}${old && !old.endsWith('\n') ? '\n' : ''}.claude/\n`);
}

async function untrack(dir, what = 'libraries') {
  const tools = what === 'tools', match = tools ? TOOLS : JUNK;
  if (await quiet(dir, ['diff', '--cached', '--name-only'])) throw new Error('Some changes are already staged. Commit them first.');
  const junk = (await git(dir, ['ls-files', '-z'])).split('\0').filter(f => match.test(f));
  if (!junk.length) return;
  if (tools) await exclude(dir);
  const ignore = path.join(dir, '.gitignore'), old = fs.existsSync(ignore) ? fs.readFileSync(ignore, 'utf8') : '';
  if (!tools && !/^node_modules\/?\s*$/m.test(old)) fs.writeFileSync(ignore, `${old}${old && !old.endsWith('\n') ? '\n' : ''}node_modules/\n`);
  // Not "git rm": it checks every path against every file, which takes minutes with a real node_modules.
  await git(dir, ['update-index', '--force-remove', '-z', '--stdin'], { input: junk.join('\0') + '\0', timeout: 120000 });
  if (!tools) await git(dir, ['add', '--', '.gitignore']);
  await git(dir, ['commit', '-q', '-m', tools ? 'Remove local tool settings' : 'Stop tracking node_modules'], { timeout: 120000 });
}
// Things you can do from History and the branch menu.
async function history(dir, skip = 0) {
  const text = await quiet(dir, ['log', '-n', '50', `--skip=${Math.max(0, Number(skip) || 0)}`, '--format=%H%x00%P%x00%s%x00%b%x00%an%x00%ar%x1e']);
  const local = new Set((await quiet(dir, ['rev-list', 'HEAD', '--not', '--remotes', '-n', '500'])).split('\n')), none = await emptyTree(dir);
  return text.split('\x1e').map(l => l.trim()).filter(Boolean).map(l => { const [hash, parents, title, body, who, when] = l.split('\0'); return { hash, parent: parents.split(' ')[0] || none, merge: parents.includes(' '), title, body: body.trim(), who, when, local: local.has(hash) }; });
}
// Only a commit that is still just on this computer can be taken back. Its changes stay in the files.
async function undoCommit(dir) {
  const [last] = await history(dir);
  if (!last) throw new Error('There is no commit to undo.');
  if (!last.local) throw new Error('That commit is already online. Use Revert, which adds a commit that cancels it.');
  if (!await quiet(dir, ['rev-parse', '-q', '--verify', 'HEAD^'])) throw new Error('The first commit cannot be undone.');
  await git(dir, ['reset', '-q', 'HEAD^']);
}
async function revert(dir, hash) {
  check(hash);
  try { await git(dir, ['revert', '--no-edit', hash]); } catch (e) { await quiet(dir, ['revert', '--abort']); throw new Error(/conflict|would be overwritten|local changes/i.test(e.message) ? 'Newer changes touch the same lines, so this commit cannot be reverted by itself.' : e.message); }
}
// Puts files back to the last commit. A restore point is made first, and new files go to the trash.
async function discard(dir, files, trash) {
  if (!files.length) return;
  const now = await snapshot(dir, 'Before discarding'), base = await quiet(dir, ['rev-parse', '-q', '--verify', 'HEAD^{tree}']) || await emptyTree(dir);
  const want = new Set(files), list = (await changed(dir, base, now)).filter(f => want.has(f.path));
  const back = list.filter(f => f.status !== 'A').map(f => f.path), fresh = list.filter(f => f.status === 'A').map(f => f.path);
  if (back.length) await git(dir, ['restore', '--source=HEAD', '--staged', '--worktree', ...BY_LIST], { input: back.join('\0') });
  for (const f of fresh) { await quiet(dir, ['rm', '-q', '--cached', '--ignore-unmatch', '--', f]); if (fs.existsSync(path.join(dir, f))) await trash(path.join(dir, f)); }
}
// Brings in other work. If the same lines were changed on both sides, everything goes back to how it was.
async function join(dir, args, from) {
  try { await git(dir, args, { timeout: 180000 }); } catch (e) {
    const both = (await quiet(dir, ['diff', '--name-only', '--diff-filter=U'])).split('\n').filter(Boolean);
    if (!both.length) throw new Error(/would be overwritten/i.test(e.message) ? 'Commit or discard your changes first, because the same files are about to change.' : e.message);
    await quiet(dir, ['merge', '--abort']);
    throw new Error(`You and ${from} changed the same lines in ${both.slice(0, 5).join(', ')}${both.length > 5 ? ` and ${both.length - 5} more` : ''}. Nothing was changed. Ask a dev to merge ${from} and settle it.`);
  }
}
async function merge(dir, name) {
  if (name.startsWith('-') || !await quiet(dir, ['rev-parse', '-q', '--verify', `${name}^{commit}`])) throw new Error('That branch was not found.');
  await join(dir, ['merge', '--no-edit', name], name);
}
const fetchAll = dir => git(dir, ['fetch', '--prune', 'origin'], { timeout: 120000, env: { GCM_INTERACTIVE: 'never' } });
async function clone(url, into) {
  if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\.git$/.test(url)) throw new Error('That repository address is not valid.');
  if (fs.existsSync(into)) throw new Error(`There is already a folder called ${path.basename(into)} there.`);
  await git(path.dirname(into), ['clone', url, into], { timeout: 900000 });
}
const push = dir => git(dir, ['push', '-u', 'origin', 'HEAD'], { timeout: 180000 });
const pull = dir => join(dir, ['pull', '--no-rebase', '--no-edit'], 'GitHub');
const list = async dir => (await git(dir, ['ls-files', '-co', '--exclude-standard', '-z'])).split('\0').filter(Boolean);

const changedFiles = (dir, from, to) => { check(from, to); return byDevs(dir, from, to); };

module.exports = { git, history, undoCommit, revert, discard, merge, fetch: fetchAll, clone, changedFiles, isRepo, snapshot, finish, undo, diff, status, init, commit, switchTo, untrack, keepLocal, connect, push, pull, list };
