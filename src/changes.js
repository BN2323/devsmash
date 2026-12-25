// The Changes view: Git and GitHub on one page. Files, history and pull requests on the left, details on the right.
const ICONS = {
  branch: 'M6 4v12M6 12c0-4 8-2 8-7M6 4a1.500 1.500 0 1 0 0-.01M6 16a1.500 1.500 0 1 0 0 .01M14 5a1.500 1.500 0 1 0 0-.01', up: 'M10 16V4M5 9l5-5 5 5', down: 'M10 4v12M5 11l5 5 5-5', sync: 'M4 8a6.500 6.500 0 0 1 11.500-2.500L17 7M17 3v4h-4M16 12a6.500 6.500 0 0 1-11.500 2.500L3 13M3 17v-4h4',
  pull: 'M5 6v8M5 6a1.500 1.500 0 1 0 0-.01M5 15a1.500 1.500 0 1 0 0 .01M15 14V8c0-2-1-3-3-3h-2M12 2.500L9.500 5 12 7.500M15 15a1.500 1.500 0 1 0 0 .01', close: 'M5 5l10 10M15 5L5 15', grow: 'M12 4h4v4M8 16H4v-4M16 4l-5 5M4 16l5-5', back: 'M12 5l-5 5 5 5', out: 'M8 5H5v10h10v-3M11 4h5v5M16 4l-7 7', plus: 'M10 4v12M4 10h12', undo: 'M7 5L3.500 8.500 7 12M4 8.500h8a4 4 0 0 1 0 8H9',
};
const icon = name => el('span', { className: 'icon', innerHTML: `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${ICONS[name]}"/></svg>` }); // fixed drawings only

const Changes = (() => {
  const page = $('#changes'), NAMES = { A: 'New', M: 'Changed', D: 'Deleted', T: 'Changed' };
  const SECRET = /(^|\/)(\.env(\.(?!example$)[^/]*)?|id_(rsa|ed25519|ecdsa)|credentials(\.json)?|[^/]*\.(pem|key|pfx|p12))$/i;
  const states = {}, on = () => document.body.classList.contains('gitting');
  const st = () => states[data.project] ||= { tab: 'files', picks: new Map(), title: '', body: '', fetched: 0 };
  let g = null, hub = null, turn = 0;
  const button = (label, onclick, className = 'quiet', pic) => el('button', { type: 'button', className, onclick }, ...(pic ? [icon(pic)] : []), label);
  const plural = (n, one) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
  const ago = when => { const m = Math.round((Date.now() - new Date(when)) / 60000); return m < 1 ? 'just now' : m < 60 ? `${plural(m, 'minute')} ago` : m < 1440 ? `${plural(Math.round(m / 60), 'hour')} ago` : `${plural(Math.round(m / 1440), 'day')} ago`; };

  // Runs one action at a time, shows that it is busy, and puts any problem at the top of the page.
  let working = false;
  const act = (fn, wait, keep) => async e => {
    if (working) return;
    const b = e?.currentTarget, was = b && [...b.childNodes];
    working = true; warn('');
    if (b) { b.disabled = true; if (wait) b.replaceChildren(wait); }
    try { const r = await fn(); if (!keep && r !== false) await refresh(); } catch (err) { warn(err.message); } finally { working = false; if (b) { b.disabled = false; if (wait) b.replaceChildren(...was); } }
  };
  const note = el('div', { className: 'gitnote', role: 'alert', hidden: true });
  const warn = text => { note.hidden = !text; note.replaceChildren(text, el('button', { type: 'button', ariaLabel: 'Dismiss', onclick: () => warn('') }, icon('close'))); };

  const bar = el('div', { className: 'gitbar' }), side = el('div', { className: 'gitside' }), view = el('div', { className: 'gitview' });
  const blank = (title, text, ...more) => el('div', { className: 'gitblank' }, el('h2', { textContent: title }), ...(text ? [el('p', { textContent: text })] : []), ...more);

  async function refresh() {
    const here = data.project, mine = ++turn;
    if (!here) return;
    const next = await studio.git();
    if (data.project !== here || mine !== turn) return;
    g = next;
    count(g);
    if (on()) draw();
  }
  const count = s => { const n = s?.files?.length; $('#showChanges').replaceChildren('Changes', ...(n ? [el('small', { textContent: n > 999 ? '999+' : n })] : [])); };
  async function badge() { if (on()) return refresh().catch(() => {}); const here = data.project, s = here ? await studio.git().catch(() => null) : null; if (data.project === here) { g = s; count(s); } }

  async function show() {
    setView('changes');
    if (!page.firstChild) page.replaceChildren(bar, note, el('div', { className: 'gitbody' }, side, view));
    warn('');
    if (g) draw(); // what we knew, at once. The fresh look follows
    else { bar.replaceChildren(); side.replaceChildren(); view.replaceChildren(blank('Looking through the project')); }
    await refresh();
    background();
  }
  // Looks for news online now and then, without ever asking for a sign-in.
  async function background() {
    const here = data.project, s = st();
    if (!g?.repo || !g.remote || Date.now() - s.fetched < 120000) return;
    s.fetched = Date.now();
    await Promise.all([studio.gitFetch().catch(() => {}), loadHub().catch(() => {})]);
    if (on() && data.project === here && !working) await refresh().catch(() => {});
  }
  const github = () => /github\.com/i.test(g?.remote || '');
  async function loadHub() { const here = data.project; hub = github() ? await studio.hub() : null; if (hub) hub.for = here; return hub; }
  const hubNow = () => hub?.for === data.project ? hub : null;

  // ---- Top row: branch, sync, pull request ----
  function draw() {
    if (!g.repo) {
      bar.replaceChildren(); side.replaceChildren(); page.classList.add('empty');
      return view.replaceChildren(g.missing ? blank('Git is not installed', 'Git keeps versions of your project. Install it, then restart this app.', button('Get Git', attempt(() => studio.openLink('https://git-scm.com/downloads')), 'main'))
        : blank('Start keeping versions', 'Turn on Git to see what each dev changed, undo their work and put the project on GitHub. It adds a .git folder, and a .gitignore file if there is none.', button('Turn on Git', act(() => studio.gitInit(), 'Turning on'), 'main')));
    }
    page.classList.remove('empty');
    const h = hubNow(), mine = h?.pulls?.find(p => p.branch === g.branch && !p.fork), cell = (pic, small, big, onclick, cls = '') => el('button', { type: 'button', className: `cell ${cls}`, onclick }, icon(pic), el('span', {}, el('small', { textContent: small }), el('b', { textContent: big })));
    const branch = cell('branch', 'Current branch', g.branch || 'No branch', null);
    branch.popoverTargetElement = $('#branches');
    bar.replaceChildren(branch, sync(cell));
    if (github()) bar.append(h?.user ? mine ? cell('pull', `Pull request #${mine.number}`, mine.title, () => openPull(mine.number)) : g.branch && g.branch !== h.main && (g.log.length) ? cell('pull', 'Pull request', 'Open a new one', compose) : cell('pull', 'Pull requests', plural(h.pulls.length, 'open').replace(/s$/, ''), () => tab('pulls')) : cell('pull', 'GitHub', 'Sign in', act(signIn, null)));
    if (h?.user) bar.append(el('button', { type: 'button', className: 'account', title: `Signed in as ${h.user.login}. Open the repository on GitHub`, onclick: attempt(() => studio.openLink(h.url)) }, h.user.login, icon('out')));
    drawBranches();
    drawSide();
  }
  function sync(cell) {
    const again = fn => act(async () => { await fn(); st().fetched = Date.now(); await loadHub().catch(() => {}); });
    const go = (pic, small, big, fn, cls) => { const b = cell(pic, small, big, null, cls), f = again(fn); b.onclick = e => { b.querySelector('small').textContent = 'Working'; return f(e); }; return b; };
    if (!g.remote) return cell('up', 'Not online yet', 'Publish to GitHub', publish, 'hot');
    if (!g.log.length) return cell('up', 'Nothing to push yet', 'Make a commit first', null);
    if (g.ahead === null) return go('up', 'Only on this computer', 'Publish branch', () => studio.gitPush(), 'hot');
    if (g.behind) return go('down', g.ahead ? `Then ${plural(g.ahead, 'commit')} to push` : 'From GitHub', `Pull ${plural(g.behind, 'commit')}`, () => studio.gitPull(), 'hot');
    if (g.ahead) return go('up', 'To GitHub', `Push ${plural(g.ahead, 'commit')}`, () => studio.gitPush(), 'hot');
    return go('sync', st().fetched ? `Checked ${ago(st().fetched)}` : 'Up to date', 'Check for updates', () => studio.gitFetch());
  }
  const mainBranch = () => hubNow()?.main || ['main', 'master'].find(b => g.branches.includes(b) || g.online.includes(b));
  function drawBranches() {
    const menu = $('#branches'), find = el('input', { type: 'text', placeholder: 'Find or name a branch', ariaLabel: 'Find or name a branch' }), list = el('div', { className: 'branchlist' });
    const go = (name, create) => act(async () => { menu.hidePopover(); await studio.gitSwitch(name, create); st().file = null; });
    const fill = () => {
      const q = find.value.trim(), all = [...new Set([...g.branches, ...g.online])], fit = all.filter(b => b.toLowerCase().includes(q.toLowerCase()));
      list.replaceChildren(...(q && !all.includes(q) ? [button(`Create “${q.replace(/\s+/g, '-')}”`, go(q.replace(/\s+/g, '-'), true), '', 'plus')] : []),
        ...fit.slice(0, 60).map(b => el('button', { type: 'button', className: b === g.branch ? 'on' : '', onclick: b === g.branch ? () => menu.hidePopover() : go(b, false) }, b, ...(g.branches.includes(b) ? [] : [el('small', { textContent: 'online' })]))));
    };
    find.oninput = fill;
    find.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); list.querySelector('button')?.click(); } };
    fill();
    const from = mainBranch();
    menu.replaceChildren(find, list, ...(from && from !== g.branch ? [el('hr'), button(`Bring in the latest ${from}`, act(async () => { menu.hidePopover(); if (g.remote) await studio.gitFetch(); await studio.gitMerge(g.online.includes(from) ? `origin/${from}` : from); }), '', 'down')] : []));
  }

  // ---- Left side ----
  function tab(name) { st().tab = name; warn(''); drawSide(); }
  function drawSide() {
    const s = st(), h = hubNow();
    if (s.tab === 'pulls' && !github()) s.tab = 'files';
    const tabs = [['files', 'Files', g.files.length], ['history', 'History', 0], ...(github() ? [['pulls', 'Pull requests', h?.pulls?.length || 0]] : [])];
    const body = el('div', { className: 'gitlist' });
    side.replaceChildren(el('div', { className: 'gittabs', role: 'tablist' }, ...tabs.map(([id, label, n]) => { const b = el('button', { type: 'button', role: 'tab', onclick: () => tab(id) }, label, ...(n ? [el('small', { textContent: n })] : [])); b.setAttribute('aria-selected', s.tab === id); return b; })), body);
    ({ files: drawFiles, history: drawHistory, pulls: drawPulls })[s.tab](body);
  }
  const row = (selected, onclick, ...kids) => { const b = el('button', { type: 'button', className: `row${selected ? ' on' : ''}`, onclick: e => { b.closest('.gitlist')?.querySelector('.on')?.classList.remove('on'); b.classList.add('on'); return onclick(e); } }, ...kids); return b; };
  const fileName = p => { const i = p.lastIndexOf('/') + 1; return el('span', { className: 'path' }, ...(i ? [el('i', { textContent: p.slice(0, i) })] : []), p.slice(i)); };
  const mark = f => el('em', { className: `mark ${f.status}`, textContent: { A: '+', D: '\u2212' }[f.status] || '\u2022', title: NAMES[f.status] || 'Changed' });

  function drawFiles(body) {
    const s = st(), files = g.files, picked = p => s.picks.get(p) ?? !SECRET.test(p), chosen = () => files.filter(f => picked(f.path)).map(f => f.path);
    if (!files.length) {
      body.append(el('p', { className: 'hint', textContent: 'No changes since your last commit.' }));
      const last = g.log[0], h = hubNow();
      return view.replaceChildren(...notices(), blank('Nothing to commit', 'When you or a dev changes a file, it shows up here.', ...(!g.ahead && h?.user && last && g.branch !== h.main && !h.pulls.some(p => p.branch === g.branch) ? [button('Open a pull request', compose, 'main', 'pull')] : [])));
    }
    const all = el('input', { type: 'checkbox', ariaLabel: 'Include every file' }), label = el('span'), go = el('button', { type: 'button', className: 'main' });
    const count = () => { const n = chosen().length; all.checked = n === files.length; all.indeterminate = n > 0 && n < files.length; label.textContent = `${n} of ${plural(files.length, 'file')}`; go.disabled = !n || !s.title.trim(); };
    const boxes = [];
    all.onchange = () => { for (const f of files) s.picks.set(f.path, all.checked); boxes.forEach(b => { b.checked = all.checked; }); count(); };
    if (!files.some(f => f.path === s.file)) s.file = files[0].path;
    body.append(el('label', { className: 'every' }, all, label), ...files.slice(0, 500).map(f => {
      const box = el('input', { type: 'checkbox', checked: picked(f.path), ariaLabel: `Include ${f.path}`, onchange: e => { s.picks.set(f.path, e.target.checked); count(); } });
      boxes.push(box);
      return el('div', { className: 'pick' }, box, row(f.path === s.file, () => { s.file = f.path; return showFile(f); }, fileName(f.path), mark(f)));
    }), ...(files.length > 500 ? [el('p', { className: 'hint', textContent: `and ${files.length - 500} more` })] : []));
    const title = el('input', { type: 'text', placeholder: 'What changed?', ariaLabel: 'Commit title', maxLength: 200, value: s.title, oninput: e => { s.title = e.target.value; count(); } });
    const more = el('textarea', { rows: 2, placeholder: 'Details (optional)', ariaLabel: 'Commit details', value: s.body, oninput: e => { s.body = e.target.value; } });
    go.append('Commit to ', el('b', { textContent: g.branch || 'this version' }));
    go.onclick = act(async () => { await studio.gitCommit(chosen(), s.title, s.body); s.title = s.body = ''; s.picks.clear(); s.file = null; }, 'Committing');
    title.onkeydown = e => { if (e.key === 'Enter' && !go.disabled) go.click(); };
    count();
    side.append(el('div', { className: 'commit' }, title, more, go));
    showFile(files.find(f => f.path === s.file));
  }
  function notices() {
    const hidden = g.files.filter(f => SECRET.test(f.path)).length, line = (text, label, what) => el('p', { className: 'warn' }, text, ' ', ...(label ? [button(label, act(() => studio.gitUntrack(what), 'Working'))] : []));
    return [...(g.junk ? [line(`Git is tracking ${g.junk.toLocaleString()} library files in node_modules, which makes everything slower.`, 'Stop tracking them', 'libraries')] : []),
      ...(g.tools ? [line('Your dev team\u2019s .claude files are in this repository, so others can see them.', 'Keep them on this computer', 'tools')] : []),
      ...(hidden ? [line(`${plural(hidden, 'file')} may hold passwords or keys, so ${hidden > 1 ? 'they are' : 'it is'} not ticked.`)] : []),
      ...(g.parent ? [line(`This folder is part of a bigger repository at ${g.parent}. Commits go there.`)] : [])];
  }
  async function showFile(f) {
    const here = data.project, body = el('div', { className: 'gitscroll', tabIndex: 0 });
    const discard = act(async () => { if (!await ask('Discard these changes?', f.status === 'A' ? `${f.path} is new, so it goes to your computer\u2019s trash.` : `${f.path} goes back to how it was at your last commit.`, 'Discard')) return false; await studio.gitDiscard([f.path]); st().file = null; });
    view.replaceChildren(...notices(), el('header', { className: 'githead' }, el('div', {}, fileName(f.path), el('small', { textContent: NAMES[f.status] || 'Changed' })), ...(f.status === 'D' ? [] : [button('Open', attempt(() => Code.file(f.path)), 'ghost')]), button('Discard', discard, 'ghost')), body);
    const text = await studio.gitDiff(g.base, g.now, f.path).catch(e => { warn(e.message); return ''; });
    if (data.project === here) body.replaceChildren(diffView(text));
  }

  async function drawHistory(body) {
    const here = data.project, list = await studio.gitHistory(0).catch(e => { warn(e.message); return []; });
    if (data.project !== here || !body.isConnected) return;
    if (!list.length) { body.append(el('p', { className: 'hint', textContent: 'No commits yet.' })); return view.replaceChildren(blank('No commits yet', 'Your first commit shows up here.')); }
    const s = st(), open = list.find(c => c.hash === s.commit) || list[0];
    const make = c => row(c === open, () => { s.commit = c.hash; return showCommit(c, c === list[0]); }, el('span', { className: 'two' }, el('b', { textContent: c.title }), el('small', { textContent: `${c.who}, ${c.when}` })), ...(c.local && g.remote ? [el('span', { className: 'tag', title: 'Not pushed yet', textContent: 'local' })] : []));
    body.append(...list.map(make));
    if (list.length === 50) { const more = button('Show older', async () => { const next = await studio.gitHistory(list.length); list.push(...next); more.before(...next.map(make)); if (next.length < 50) more.remove(); }, 'ghost'); body.append(more); }
    showCommit(open, open === list[0]);
  }
  async function showCommit(c, newest) {
    const files = await studio.changedFiles(c.parent, c.hash).catch(e => { warn(e.message); return []; });
    if (st().tab !== 'history') return;
    const undo = act(async () => { await studio.gitUndoCommit(); st().commit = null; st().tab = 'files'; }), revert = act(async () => { if (!await ask('Revert this commit?', `This adds a new commit that cancels “${c.title}”. The old one stays in the history.`, 'Revert')) return false; await studio.gitRevert(c.hash); st().commit = null; });
    view.replaceChildren(el('header', { className: 'githead' }, el('div', {}, el('h2', { textContent: c.title }), el('small', {}, `${c.who}, ${c.when}, `, el('code', { textContent: c.hash.slice(0, 7) }))), copyButton(c.hash, 'Copy ID'), ...(newest && c.local ? [button('Undo', undo, 'ghost', 'undo')] : c.merge ? [] : [button('Revert', revert, 'ghost', 'undo')])),
      ...(c.body ? [el('p', { className: 'gittext', textContent: c.body })] : []), stack(files, f => studio.gitDiff(c.parent, c.hash, f.path)));
  }
  // Every file of a commit or pull request, one under the other. Each opens when clicked.
  function stack(files, load) {
    const box = el('div', { className: 'gitscroll', tabIndex: 0 });
    files.forEach((f, i) => {
      const d = el('details', { className: 'filediff' }, el('summary', {}, mark(f), fileName(f.path)));
      d.ontoggle = async () => { if (d.open && d.children.length === 1) d.append(diffView(await load(f))); };
      if (i < 5 && files.length < 30) d.open = true;
      box.append(d);
    });
    if (!files.length) box.append(el('p', { className: 'hint', textContent: 'No files changed.' }));
    return box;
  }

  // ---- GitHub ----
  async function signIn() {
    view.replaceChildren(blank('Finish in your browser', 'Sign in to GitHub in the window that opened, then come back here.'));
    try { await studio.hubSignIn(); } catch (e) { pasteToken(e.message); return false; }
    await loadHub();
  }
  function pasteToken(why) {
    const input = el('input', { type: 'password', placeholder: 'Paste the token here', ariaLabel: 'GitHub token', autocomplete: 'off' });
    view.replaceChildren(blank('Sign in to GitHub', `${why} You can also sign in with a token: make one on GitHub, then paste it here. Git on this computer keeps it.`, input,
      el('div', { className: 'buttons' }, button('Sign in', act(async () => { await studio.hubSignIn(input.value); await loadHub(); }, 'Checking'), 'main'), button('Make a token', attempt(() => studio.openLink('https://github.com/settings/tokens/new?scopes=repo&description=Dev%20Studio')), 'quiet', 'out'), button('Try the browser again', act(signIn), 'ghost'))));
  }
  async function drawPulls(body) {
    const signedOut = () => { body.append(el('p', { className: 'hint', textContent: 'Sign in to see pull requests.' })); view.replaceChildren(blank('Connect GitHub', 'See, open, check and merge pull requests here. It uses the sign-in Git already has, or opens your browser.', button('Sign in to GitHub', act(signIn), 'main'))); };
    if (!hubNow()) { body.append(el('p', { className: 'hint', textContent: 'Asking GitHub' })); view.replaceChildren(); try { await loadHub(); } catch (e) { warn(e.message); } if (!body.isConnected) return; body.replaceChildren(); if (hubNow()) return draw(); }
    const h = hubNow();
    if (!h?.user) return signedOut();
    const canOpen = g.branch && g.branch !== h.main && !h.pulls.some(p => p.branch === g.branch && !p.fork);
    if (canOpen) body.append(button('New pull request', compose, 'quiet wide-button', 'plus'));
    body.append(...h.pulls.map(p => row(p.number === st().pull, () => openPull(p.number), el('span', { className: 'two' }, el('b', { textContent: p.title }), el('small', { textContent: `#${p.number} by ${p.by}, ${ago(p.when)}` })), ...(p.draft ? [el('span', { className: 'tag', textContent: 'draft' })] : []))));
    const open = h.pulls.find(p => p.number === st().pull) || h.pulls[0];
    if (st().composing) return;
    if (open) return openPull(open.number, true);
    view.replaceChildren(blank('No open pull requests', canOpen ? `A pull request asks to merge ${g.branch} into ${h.main}, with a place to look it over first.` : `Make a branch for your work first. Then you can open a pull request to merge it into ${h.main}.`, ...(canOpen ? [button('Open a pull request', compose, 'main', 'pull')] : [])));
  }
  async function openPull(n, quiet) {
    const s = st(); s.pull = n; s.composing = false;
    if (s.tab !== 'pulls') { s.tab = 'pulls'; return drawSide(); }
    if (!quiet || !view.querySelector('.pullpage')) view.replaceChildren(blank(`Loading #${n}`));
    let p; try { p = await studio.hubPull(n); } catch (e) { return warn(e.message); }
    if (s.pull !== n || s.tab !== 'pulls' || !on()) return;
    const c = p.checks, state = p.draft ? 'This is a draft.' : p.conflicts ? `This has conflicts with ${p.into}. Check it out, then use “Bring in the latest ${p.into}” from the branch menu.` : c.failed.length ? `Failed checks: ${c.failed.join(', ')}.` : c.waiting ? `${plural(c.waiting, 'check')} still running.` : c.total ? 'All checks passed.' : 'No conflicts, and no automatic checks are set up.';
    const how = el('select', { ariaLabel: 'How to merge' }); options(how, [['merge', 'Keep every commit', 'The usual way'], ['squash', 'Squash into one', 'Tidier history'], ['rebase', 'Rebase', 'Puts the commits on top, with no merge commit']], 'merge');
    const merge = act(async () => {
      if (!await ask(`Merge #${n} into ${p.into}?`, `This changes ${p.into} on GitHub right away.${c.failed.length ? ` These checks failed: ${c.failed.join(', ')}.` : c.waiting ? ' Some checks are still running.' : ''}`, 'Merge')) return false;
      await studio.hubMerge(n, p.sha, how.value); s.pull = null; await Promise.all([loadHub(), studio.gitFetch().catch(() => {})]);
    }, 'Merging');
    const reply = el('textarea', { rows: 2, placeholder: 'Write a comment', ariaLabel: 'Comment' });
    view.replaceChildren(el('header', { className: 'githead pullpage' }, el('div', {}, el('h2', { textContent: p.title }), el('small', { textContent: `#${n} by ${p.by}: ${p.branch} into ${p.into}, +${p.added} \u2212${p.removed}` })),
        ...(g.branch === p.branch && !p.fork ? [] : [button('Check out', act(async () => { await studio.hubCheckout(n); }, 'Getting it'), 'ghost', 'branch')]), button('GitHub', attempt(() => studio.openLink(p.url)), 'ghost', 'out')),
      el('div', { className: `pullstate${p.conflicts || c.failed.length ? ' badly' : ''}` }, el('span', { textContent: state }), ...(p.state === 'open' && !p.draft && !p.conflicts && hubNow()?.canPush ? [how, button('Merge', merge, 'main')] : [])),
      el('div', { className: 'gitscroll pullbody' }, ...(p.body.trim() ? [markdown(p.body)] : []), el('h3', { textContent: plural(p.files.length, 'file') }), ...stack(p.files, async f => f.patch).childNodes,
        el('h3', { textContent: 'Comments' }), ...p.comments.map(m => el('div', { className: 'comment' }, el('small', { textContent: `${m.by}, ${ago(m.when)}` }), markdown(m.body))), reply, button('Comment', act(async () => { await studio.hubComment(n, reply.value); openPull(n); return false; }, 'Sending'))));
  }
  function compose() {
    const h = hubNow(), s = st();
    if (!h?.user) return tab('pulls');
    s.composing = true; if (s.tab !== 'pulls') { s.tab = 'pulls'; drawSide(); }
    const words = g.branch.replace(/^.*\//, '').replace(/[-_]+/g, ' ').trim(), title = el('input', { type: 'text', value: g.ahead === 1 || words.length < 4 ? g.log[0]?.text || '' : words[0].toUpperCase() + words.slice(1), ariaLabel: 'Title', maxLength: 250 });
    const body = el('textarea', { rows: 7, placeholder: 'What does it change, and how can someone try it?', ariaLabel: 'Description' }), into = el('select', { ariaLabel: 'Merge into' }), draft = el('input', { type: 'checkbox' });
    options(into, [h.main, ...g.online.filter(b => b !== h.main && b !== g.branch)].map(b => [b, b]), h.main);
    const push = g.ahead === null || g.ahead > 0;
    view.replaceChildren(el('div', { className: 'gitform' }, el('h2', { textContent: 'New pull request' }), el('p', { className: 'into' }, 'Merge ', el('b', { textContent: g.branch }), ' into ', into),
      ...(g.files.length ? [el('p', { className: 'warn', textContent: `${plural(g.files.length, 'changed file')} not committed yet, so not part of this.` })] : []),
      el('label', {}, 'Title', title), el('label', {}, 'Description', body), el('label', { className: 'also' }, draft, ' Mark as a draft, not ready to merge'),
      el('div', { className: 'buttons' }, button(push ? 'Push and open pull request' : 'Open pull request', act(async () => { if (push) await studio.gitPush(); const p = await studio.hubCreate({ title: title.value, body: body.value, into: into.value, draft: draft.checked }); s.composing = false; s.pull = p.number; await loadHub(); }, 'Opening'), 'main'), button('Cancel', () => { s.composing = false; drawSide(); }, 'ghost'))));
    title.focus();
  }
  const publish = act(async () => {
    const user = await studio.hubAccount();
    if (!user) { view.replaceChildren(blank('Connect GitHub', 'Sign in first. Then your project gets its own page on GitHub.', button('Sign in to GitHub', act(async () => { view.replaceChildren(blank('Finish in your browser', 'Sign in to GitHub in the window that opened.')); try { await studio.hubSignIn(); } catch (e) { pasteToken(e.message); return false; } setTimeout(publish); return false; }), 'main'))); return false; }
    const name = el('input', { type: 'text', value: data.name.replace(/[^\w.-]+/g, '-'), ariaLabel: 'Name', maxLength: 100 }), secret = el('input', { type: 'checkbox', checked: true }), url = el('input', { type: 'text', placeholder: 'https://github.com/you/project.git', ariaLabel: 'Address' });
    view.replaceChildren(el('div', { className: 'gitform' }, el('h2', { textContent: 'Publish to GitHub' }), el('label', {}, `Name, under ${user.login}`, name), el('label', { className: 'also' }, secret, ' Private, so only you can see it'),
      ...(g.log.length ? [] : [el('p', { className: 'warn', textContent: 'Make your first commit before publishing.' })]), el('div', { className: 'buttons' }, el('button', { type: 'button', className: 'main', disabled: !g.log.length, textContent: 'Publish', onclick: act(async () => { await studio.hubPublish(name.value.trim(), secret.checked); await loadHub().catch(() => {}); }, 'Publishing') })),
      el('details', {}, el('summary', { textContent: 'Use a repository that already exists' }), url, button('Connect', act(() => studio.gitConnect(url.value.trim()))))));
    return false;
  });

  // The list on the start page.
  const cloneFrom = attempt(async () => {
    const box = $('#ask'), close = () => box.close(), title = el('h2', { id: 'askText', textContent: 'Get a project from GitHub' }), body = el('div', { className: 'clone' }, el('p', { textContent: 'Asking GitHub' })), problem = el('p', { className: 'bad' });
    box.onclose = null; box.replaceChildren(title, body, problem, el('div', { className: 'foot' }, button('Cancel', close, 'ghost'))); box.showModal();
    const fail = e => { problem.textContent = e.message; };
    const list = async () => {
      const all = await studio.hubRepos(), find = el('input', { type: 'search', placeholder: 'Find a repository', ariaLabel: 'Find a repository' }), rows = el('div', { className: 'picks' });
      const fill = () => rows.replaceChildren(...all.filter(r => r.name.toLowerCase().includes(find.value.toLowerCase())).map(r => el('button', { type: 'button', onclick: async () => { problem.textContent = ''; try { body.inert = true; const next = await studio.hubClone(r.name); if (next) { close(); setStudio(next); } } catch (e) { fail(e); } finally { body.inert = false; } } }, el('span', { textContent: r.name }), el('small', { textContent: r.private ? 'private' : '' }))));
      find.oninput = fill; fill(); body.replaceChildren(find, rows); find.focus();
    };
    try { if (await studio.hubAccount()) await list(); else body.replaceChildren(el('p', { textContent: 'Sign in to see your repositories. It opens in your browser.' }), button('Sign in to GitHub', async e => { e.currentTarget.disabled = true; try { await studio.hubSignIn(); await list(); } catch (err) { fail(err); } }, 'main')); } catch (e) { fail(e); }
  });

  $('#showChanges').onclick = attempt(show);
  addEventListener('focus', () => { if (on() && !working && !page.contains(document.activeElement?.closest('input, textarea'))) refresh().then(background).catch(() => {}); });
  return { show, badge, cloneFrom, moved: attempt(async () => { g = null; if (on()) await show(); }) };
})();

// A diff with line numbers.
function diffView(text) {
  const lines = text.replace(/\n$/, '').split('\n'), first = lines.findIndex(l => l.startsWith('@@'));
  if (first < 0) return el('p', { className: 'hint', textContent: /^Binary|\nBinary/.test(text) ? 'This is not a text file, so there is nothing to show.' : 'No text changes to show.' });
  let a = 0, b = 0;
  return el('div', { className: 'code' }, ...lines.slice(first).map(l => {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)/.exec(l);
    if (h) { a = +h[1]; b = +h[2]; return el('div', { className: 'spot' }, el('i'), el('i'), el('span', { textContent: h[3].trim() || '\u22ef' })); }
    if (l[0] === '\\') return '';
    const plus = l[0] === '+', minus = l[0] === '-';
    return el('div', { className: plus ? 'plus' : minus ? 'minus' : '' }, el('i', { textContent: plus ? '' : a++ }), el('i', { textContent: minus ? '' : b++ }), el('span', { textContent: l.slice(1) || ' ' }));
  }));
}
