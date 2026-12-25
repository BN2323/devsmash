// GitHub for the open project. It uses the same sign-in Git already has on this computer.
// The token stays in this process. It is never sent to the page, logged or saved by the app.
const { git } = require('./git');

const repoOf = url => { const m = /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(url || ''); return m ? `${m[1]}/${m[2]}` : null; };
const branchOk = b => typeof b === 'string' && /^[^\s~^:?*[\\-][^\s~^:?*[\\]*$/.test(b) && !b.includes('..');
const number = n => { if (!Number.isInteger(n) || n < 1) throw new Error('That pull request is not valid.'); return n; };
const HOST = 'protocol=https\nhost=github.com\n';

function createGitHub({ base = 'https://api.github.com', find } = {}) {
  let token = null, me = null;

  // Asks Git's own credential store. With ask, it may open the browser to sign in.
  find ||= async (dir, ask) => {
    const out = await git(dir, ['credential', 'fill'], { input: `${HOST}\n`, timeout: ask ? 300000 : 15000, env: ask ? {} : { GCM_INTERACTIVE: 'never', GIT_ASKPASS: '', SSH_ASKPASS: '' } }).catch(() => '');
    return /^password=(.+)$/m.exec(out)?.[1] || null;
  };
  async function api(path, { method = 'GET', body } = {}) {
    if (!token) throw Object.assign(new Error('Sign in to GitHub first.'), { signedOut: true });
    const res = await fetch(base + path, { method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30000),
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'DevSmash', ...(body ? { 'Content-Type': 'application/json' } : {}) } })
      .catch(() => { throw new Error('GitHub could not be reached. Check your internet connection.'); });
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (res.ok) return data;
    if (res.status === 401) { token = me = null; throw Object.assign(new Error('Your GitHub sign-in has expired. Sign in again.'), { signedOut: true }); }
    const why = [...(data?.errors || []).map(e => e.message || [e.field, e.code].filter(Boolean).join(' ')), data?.message].filter(Boolean)[0];
    if (res.status === 403 && /rate limit/i.test(why)) throw new Error('GitHub is asking the app to slow down. Try again in a few minutes.');
    throw new Error(res.status === 404 ? 'GitHub could not find that. Your account may not have access to it.' : why || `GitHub answered with an error (${res.status}).`);
  }

  async function account(dir) {
    if (!token) token = await find(dir, false);
    if (!token) return null;
    try { return me ||= await api('/user').then(u => ({ login: u.login, name: u.name || u.login })); } catch (e) { if (e.signedOut) return null; throw e; }
  }
  async function signIn(dir, pasted) {
    me = null;
    token = pasted?.trim() || await find(dir, true);
    if (!token) throw Object.assign(new Error('The sign-in did not finish.'), { signedOut: true });
    const user = await account(dir);
    if (!user) throw new Error('GitHub did not accept that sign-in.');
    // Lets Git push and pull with the same sign-in.
    if (pasted) await git(dir, ['credential', 'approve'], { input: `${HOST}username=${user.login}\npassword=${token}\n\n` }).catch(() => {});
    return user;
  }

  async function here(dir) {
    const ask = args => git(dir, args).then(s => repoOf(s.trim()), () => null), repo = await ask(['config', '--get', 'remote.origin.url']) || await ask(['remote', 'get-url', 'origin']);
    if (!repo) throw new Error('This project is not connected to a GitHub repository.');
    return repo;
  }
  const pull = p => ({ number: p.number, title: p.title, body: p.body || '', draft: !!p.draft, state: p.merged_at ? 'merged' : p.state, by: p.user?.login || '', branch: p.head.ref, into: p.base.ref, fork: p.head.repo?.full_name !== p.base.repo?.full_name, url: p.html_url, when: p.created_at });
  async function overview(dir) {
    const user = await account(dir);
    if (!user) return { user: null };
    const repo = await here(dir), [r, pulls] = await Promise.all([api(`/repos/${repo}`), api(`/repos/${repo}/pulls?state=open&per_page=100`)]);
    return { user, repo: r.full_name, url: r.html_url, main: r.default_branch, canPush: !!r.permissions?.push, private: r.private, pulls: pulls.map(pull) };
  }
  async function details(dir, n) {
    const at = `/repos/${await here(dir)}/pulls/${number(n)}`, [p, files, talk] = await Promise.all([api(at), api(`${at}/files?per_page=100`), api(`${at.replace('/pulls/', '/issues/')}/comments?per_page=50`)]);
    const runs = await api(`/repos/${p.base.repo.full_name}/commits/${p.head.sha}/check-runs?per_page=100`).catch(() => ({ check_runs: [] }));
    const bad = runs.check_runs.filter(c => ['failure', 'timed_out', 'cancelled', 'action_required'].includes(c.conclusion)), waiting = runs.check_runs.filter(c => c.status !== 'completed');
    return { ...pull(p), sha: p.head.sha, mergeable: p.mergeable, conflicts: p.mergeable_state === 'dirty', added: p.additions, removed: p.deletions,
      checks: { total: runs.check_runs.length, failed: bad.map(c => c.name), waiting: waiting.length },
      files: files.map(f => ({ path: f.filename, status: { added: 'A', removed: 'D' }[f.status] || 'M', patch: f.patch || '' })), comments: talk.map(c => ({ by: c.user?.login || '', body: c.body || '', when: c.created_at })) };
  }
  async function create(dir, { title, body, into, draft }) {
    if (!title?.trim()) throw new Error('Give the pull request a title.');
    if (!branchOk(into)) throw new Error('Choose the branch to merge into.');
    const head = (await git(dir, ['symbolic-ref', '--short', 'HEAD'])).trim();
    if (head === into) throw new Error(`You are on ${into}. Make a new branch for your work first.`);
    return pull(await api(`/repos/${await here(dir)}/pulls`, { method: 'POST', body: { title: title.trim(), body: body || '', head, base: into, draft: !!draft } }));
  }
  const merge = async (dir, n, sha, method = 'merge') => api(`/repos/${await here(dir)}/pulls/${number(n)}/merge`, { method: 'PUT', body: { sha, merge_method: ['merge', 'squash', 'rebase'].includes(method) ? method : 'merge' } });
  const comment = async (dir, n, body) => { if (!body?.trim()) throw new Error('Write a comment first.'); await api(`/repos/${await here(dir)}/issues/${number(n)}/comments`, { method: 'POST', body: { body: body.trim() } }); };
  // A branch from the same repository keeps its name. One from a fork gets a local name of its own.
  async function checkout(dir, n) {
    const p = pull(await api(`/repos/${await here(dir)}/pulls/${number(n)}`));
    if (!branchOk(p.branch)) throw new Error('That branch name cannot be used here.');
    if (p.fork) { const name = `pr-${n}`; await git(dir, ['fetch', 'origin', `+refs/pull/${n}/head:refs/heads/${name}`], { timeout: 180000 }); await git(dir, ['switch', name]); return name; }
    await git(dir, ['fetch', 'origin', `+refs/heads/${p.branch}:refs/remotes/origin/${p.branch}`], { timeout: 180000 });
    await git(dir, ['switch', p.branch]);
    return p.branch;
  }
  async function publish(dir, name, isPrivate) {
    if (!/^[\w.-]{1,100}$/.test(name)) throw new Error('Use letters, numbers, dots and dashes in the name.');
    const r = await api('/user/repos', { method: 'POST', body: { name, private: isPrivate !== false } });
    await git(dir, ['remote', 'add', 'origin', r.clone_url]);
    return r.html_url;
  }
  const repos = async () => (await api('/user/repos?sort=pushed&per_page=100&affiliation=owner,collaborator,organization_member')).map(r => ({ name: r.full_name, about: r.description || '', private: r.private }));
  return { account, signIn, overview, details, create, merge, comment, checkout, publish, repos };
}
module.exports = { createGitHub, repoOf };
