// The project map and Git windows. Uses the small helpers from app.js.
const Panels = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const board = $('#board');
  const button = (textContent, onclick, className = 'quiet') => el('button', { type: 'button', className, textContent, onclick });
  const problem = el('p', { className: 'bad', role: 'alert' });
  // Runs a button's job once at a time and shows what went wrong inside the window.
  const job = (fn, wait) => async e => {
    const b = e?.currentTarget, was = b?.textContent;
    problem.textContent = '';
    if (b) { b.disabled = true; if (wait) b.textContent = wait; }
    try { await fn(); } catch (err) { problem.textContent = err.message; } finally { if (b) { b.disabled = false; if (wait) b.textContent = was; } }
  };
  const full = () => board.classList.toggle('full');
  const tool = (pic, label, onclick) => el('button', { type: 'button', className: 'ghost', ariaLabel: label, title: label, onclick }, icon(pic));
  function open(title, tabs, ...body) {
    board.replaceChildren(el('header', {}, el('h2', { textContent: title }), ...tabs, tool('grow', 'Full screen', full), tool('close', 'Close', () => board.close())), problem, ...body);
    if (!board.open) { problem.textContent = ''; board.showModal(); }
  }
  const loading = title => { if (!board.open) open(title, [], el('div', { className: 'blank' }, el('p', { textContent: 'Looking through the project' }))); };
  // Zoom for the diagrams: buttons, or Ctrl and the mouse wheel.
  function zoomable(canvas) {
    const box = el('div', { className: 'scroll' }, canvas), shown = el('span', { textContent: '100%' });
    let z = 1;
    const set = v => { z = Math.max(.3, Math.min(2.5, v)); canvas.style.zoom = z; shown.textContent = `${Math.round(z * 100)}%`; };
    const fit = () => { set(1); set(Math.min((box.clientWidth - 44) / canvas.offsetWidth, (box.clientHeight - 44) / canvas.offsetHeight)); };
    const tool = (text, label, fn) => { const b = button(text, fn); b.ariaLabel = b.title = label; return b; };
    box.addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); set(z * (e.deltaY < 0 ? 1.12 : .89)); } }, { passive: false });
    return el('div', { className: 'zoomer' }, box, el('div', { className: 'zoom' }, tool('\u2212', 'Zoom out', () => set(z - .15)), shown, tool('+', 'Zoom in', () => set(z + .15)), tool('Fit', 'Fit to the window', fit)));
  }
  const wire = (box, w, h, paths) => {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('width', w); s.setAttribute('height', h); s.setAttribute('aria-hidden', 'true');
    for (const d of paths) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p); }
    box.style.width = `${w}px`; box.style.height = `${h}px`;
    box.prepend(s);
  };
  const at = (node, x, y, w) => { node.style.left = `${x}px`; node.style.top = `${y}px`; node.style.width = `${w}px`; return node; };

  // ---- Project map ----
  const tabs = now => [['Folders', folders], ['How it works', diagram]].map(([name, go]) => {
    const b = button(name, job(go), `tab${now === name ? ' on' : ''}`); b.setAttribute('aria-pressed', now === name); return b;
  });
  const shown = {}; // project -> folders left open

  async function folders() {
    loading('Project map');
    const [{ files, more }, git] = await Promise.all([studio.files(), studio.git().catch(() => ({ repo: false }))]);
    const marks = new Map((git.files || []).map(f => [f.path, f.status]));
    const root = { name: data.name, path: '', dirs: new Map(), files: [], total: 0, changed: 0 };
    for (const f of files) {
      const parts = f.split('/'), name = parts.pop();
      let n = root; const trail = [root];
      for (const p of parts) { if (!n.dirs.has(p)) n.dirs.set(p, { name: p, path: n.path ? `${n.path}/${p}` : p, dirs: new Map(), files: [], total: 0, changed: 0 }); n = n.dirs.get(p); trail.push(n); }
      n.files.push({ name, path: f });
      for (const t of trail) { t.total++; if (marks.has(f)) t.changed++; }
    }
    const opened = shown[data.project] ||= new Set(['']);
    const canvas = el('div', { className: 'canvas' }), scroll = zoomable(canvas);
    const W = 210, X = 256, H = 40;
    const draw = () => {
      let row = 0, right = 0;
      const items = [], paths = [];
      const place = (n, depth) => {
        const kids = [];
        if (opened.has(n.path)) {
          for (const d of [...n.dirs.values()].sort((a, b) => a.name.localeCompare(b.name))) kids.push(place(d, depth + 1));
          const list = n.files.sort((a, b) => marks.has(b.path) - marks.has(a.path) || a.name.localeCompare(b.name));
          for (const f of list.slice(0, 25)) {
            const y = row++ * H, mark = marks.get(f.path);
            items.push(at(el('button', { type: 'button', className: `leaf${mark ? ' changed' : ''}`, title: `Show ${f.path} in its folder`, textContent: f.name + (mark ? ` (${WORD[mark] || 'changed'})` : ''), onclick: job(() => studio.showFile(f.path)) }), (depth + 1) * X, y, W));
            kids.push(y); right = Math.max(right, depth + 1);
          }
          if (list.length > 25) { const y = row++ * H; items.push(at(el('span', { className: 'leaf', textContent: `and ${list.length - 25} more files` }), (depth + 1) * X, y, W)); kids.push(y); }
        }
        const y = kids.length ? (kids[0] + kids.at(-1)) / 2 : row++ * H;
        for (const k of kids) paths.push(`M${depth * X + W} ${y + 16}C${depth * X + W + 24} ${y + 16} ${(depth + 1) * X - 24} ${k + 16} ${(depth + 1) * X} ${k + 16}`);
        const b = el('button', { type: 'button', className: `folder${n.changed ? ' changed' : ''}`, title: n.path || n.name, onclick: () => { opened.has(n.path) ? opened.delete(n.path) : opened.add(n.path); draw(); canvas.querySelector(`[data-path="${CSS.escape(n.path)}"]`)?.focus(); } },
          el('b', { textContent: n.name }), el('small', { textContent: `${n.total}${n.changed ? `, ${n.changed} changed` : ''}` }));
        b.dataset.path = n.path; b.setAttribute('aria-expanded', opened.has(n.path));
        items.push(at(b, depth * X, y, W)); right = Math.max(right, depth);
        return y;
      };
      place(root, 0);
      canvas.replaceChildren(...items);
      wire(canvas, right * X + W + 8, row * H + 8, paths);
    };
    draw();
    open('Project map', tabs('Folders'), el('p', { className: 'hint', textContent: `Click a folder to open or close it. Click a file to find it on your computer.${more ? ` ${more} more files are not shown.` : ''}` }), scroll);
  }

  const KIND = { screen: 'Screen', logic: 'App code', server: 'Server', data: 'Data', outside: 'Outside service', other: 'Other' };
  let drawing = null; // project whose diagram is being drawn
  async function diagram() {
    const d = await studio.diagram(), here = data.project;
    const draw = button(d ? 'Draw it again' : 'Draw the diagram', job(async () => {
      drawing = here;
      const run = studio.drawDiagram();
      await diagram();
      try { await run; } finally { drawing = null; if (board.open && data.project === here && board.querySelector('.drawing')) await diagram(); }
    }), 'main');
    if (drawing) return open('Project map', tabs('How it works'), el('div', { className: 'blank drawing' }, el('p', { textContent: 'Reading the project and drawing. This can take a few minutes. You can close this window.' }), ...(drawing === here ? [button('Stop', job(() => studio.stopDiagram()))] : [])));
    if (!d) return open('Project map', tabs('How it works'), el('div', { className: 'blank' }, el('p', { textContent: 'Claude reads the project and draws its main parts and how they connect. It cannot change your files. This uses some of your Claude usage.' }), draw));
    const about = el('div', { className: 'about', role: 'status', textContent: 'Click a part to see what it does and what it connects to.' });
    const when = `Drawn ${new Date(d.drawn).toLocaleString()}${d.cost ? `, about $${d.cost.toFixed(2)} of usage` : ''}. It does not update by itself.`;
    open('Project map', tabs('How it works'), el('div', { className: 'bar' }, el('p', { className: 'hint', textContent: when }), button('Copy as Mermaid', job(async () => { await studio.copy(await studio.mermaid()); about.textContent = 'Copied. Paste it into a README inside a mermaid code block.'; })), draw), zoomable(chart(d, about)), about);
  }

  // Columns follow the arrows: a part sits to the right of everything that asks it for something.
  function chart(d, about) {
    const depth = new Map(d.nodes.map(n => [n.id, 0])), out = id => d.edges.filter(e => e.from === id);
    const seen = new Set(), trail = new Set(), order = [], forward = [];
    const visit = id => { seen.add(id); trail.add(id); for (const e of out(id)) { if (trail.has(e.to)) continue; forward.push(e); if (!seen.has(e.to)) visit(e.to); } trail.delete(id); order.unshift(id); };
    const asked = new Set(d.edges.map(e => e.to));
    const start = n => n.kind === 'screen' ? 0 : asked.has(n.id) ? 2 : 1; // screens first, so a loop back to one is drawn as a return arrow
    for (const n of [...d.nodes].sort((a, b) => start(a) - start(b))) if (!seen.has(n.id)) visit(n.id);
    for (const id of order) for (const e of forward) if (e.from === id) depth.set(e.to, Math.max(depth.get(e.to), depth.get(id) + 1));
    const cols = [];
    for (const n of d.nodes) (cols[depth.get(n.id)] ||= []).push(n);
    const W = 190, X = 320, H = 62, Y = 104, tall = Math.max(...cols.map(c => c.length)) * Y, pos = new Map();
    cols.forEach((c, x) => c.forEach((n, i) => pos.set(n.id, { x: x * X + 8, y: (tall - c.length * Y) / 2 + i * Y + 30 })));
    const canvas = el('div', { className: 'canvas chart' }), paths = [], items = [];
    for (const e of d.edges) {
      const a = pos.get(e.from), b = pos.get(e.to), ahead = b.x > a.x;
      const x1 = a.x + (ahead ? W : W / 2), y1 = a.y + (ahead ? H / 2 : 0), x2 = b.x + (ahead ? 0 : W / 2), y2 = b.y + (ahead ? H / 2 : 0);
      const c = ahead ? [x1 + 60, y1, x2 - 60, y2] : [x1, y1 - 46, x2, y2 - 46];
      paths.push(`M${x1} ${y1}C${c.join(' ')} ${x2} ${y2}`, ahead ? `M${x2 - 8} ${y2 - 5}L${x2} ${y2}L${x2 - 8} ${y2 + 5}` : `M${x2 - 5} ${y2 - 8}L${x2} ${y2}L${x2 + 5} ${y2 - 8}`);
      if (e.label) { const t = el('span', { className: 'edge', textContent: e.label }); t.edge = e; t.style.left = `${(x1 + x2) / 2}px`; t.style.top = `${(y1 + y2) / 2 - (ahead ? 0 : 34)}px`; items.push(t); }
    }
    const name = id => d.nodes.find(n => n.id === id).label;
    const links = n => d.edges.filter(e => e.from === n.id || e.to === n.id).map(e => `${name(e.from)} \u2192 ${name(e.to)}${e.label ? ` (${e.label})` : ''}`).join(', ');
    // Picking a part brings its own arrows forward. Busy charts show arrow labels only for that part.
    const select = n => {
      const lines = canvas.querySelectorAll('path'), mine = e => e.from === n.id || e.to === n.id;
      d.edges.forEach((e, i) => { for (const l of [lines[i * 2], lines[i * 2 + 1]]) l.classList.toggle('mine', mine(e)); });
      for (const t of items) if (t.edge) t.classList.toggle('mine', mine(t.edge));
      canvas.classList.add('picked'); canvas.querySelectorAll('.part').forEach(b => b.classList.toggle('on', b.part === n.id));
    };
    canvas.classList.toggle('busy', d.edges.length > 10);
    for (const n of d.nodes) {
      const p = pos.get(n.id), b = el('button', { type: 'button', className: `part ${n.kind}`, onclick: () => { select(n); about.replaceChildren(el('b', { textContent: n.label }), ` ${n.about} ${links(n)} `, ...n.files.map(f => button(f, job(() => studio.showFile(f))))); } }, el('b', { textContent: n.label }), el('small', { textContent: KIND[n.kind] }));
      b.title = n.label; b.part = n.id; b.style.height = `${H}px`; items.push(at(b, p.x, p.y, W));
    }
    canvas.append(...items);
    wire(canvas, cols.length * X - (X - W) + 16, tall + 40, paths);
    return canvas;
  }

  // ---- Reviewing one job ----
  const WORD = { A: 'new', M: 'changed', D: 'deleted', T: 'changed' };
  // File list on the left, the selected file's changes on the right.
  function browse(files, from, to) {
    const view = el('div', { className: 'view', tabIndex: 0 });
    const list = el('div', { className: 'files' }, ...files.slice(0, 500).map(f => { const name = el('button', { type: 'button', title: f.path, onclick: job(async () => { list.querySelector('.on')?.classList.remove('on'); name.classList.add('on'); view.replaceChildren(diffView(await studio.gitDiff(from, to, f.path))); view.scrollTop = 0; }) }, f.path, el('small', { className: `mark ${f.status}`, textContent: WORD[f.status] || 'changed' })); return name; }));
    list.querySelector('button')?.click();
    return el('div', { className: 'browse' }, list, view);
  }

  const review = attempt(async e => {
    const r = await studio.changedFiles(e.before, e.after);
    open(e.text, [], ...(e.shared ? [el('p', { className: 'warn', textContent: 'Other devs worked at the same time, so some of these changes may be theirs.' })] : []), browse(r, e.before, e.after));
  });
  const undo = attempt(async (d, e) => {
    if (!await ask('Undo this job?', `${e.count} file${e.count > 1 ? 's go' : ' goes'} back to how ${e.count > 1 ? 'they were' : 'it was'} before it.${e.shared ? ' Other devs worked at the same time, so this may undo their work too.' : ''} You can undo this step as well.`, 'Undo job')) return;
    let r = await studio.undo(e.before, e.after, false);
    if (r.later) {
      if (!await ask('Newer edits will be lost', `These files were edited again after this job, and those edits will be undone too:\n\n${r.later.slice(0, 12).join('\n')}${r.later.length > 12 ? `\nand ${r.later.length - 12} more` : ''}`, 'Undo anyway')) return;
      r = await studio.undo(e.before, e.after, true);
    }
    add(d, 'changes', `Undone, ${r.files.length} file${r.files.length === 1 ? '' : 's'} put back`, { before: r.before, after: r.after, count: r.files.length });
    remember(d.project); badge();
  });

  // A plain guide to who does what, worded for the team in this project.
  function guide() {
    const who = id => devs[id]?.nick, lead = who('builder') || who('producer') || Object.values(devs)[0]?.nick || 'a dev', studioTeam = !who('builder') && !!who('producer');
    const helpers = Object.values(devs).filter(d => d.nick !== lead), check = who('reviewer') || who('qa-tester');
    const steps = [
      ['You', 'Write what you want', `Click ${lead}, type the job and press Send. One clear job at a time works best.`],
      [lead, studioTeam ? 'Plans and hands out the work' : 'Plans and builds it', studioTeam ? 'Splits the job up and gives each part to the right dev.' : 'Reads your project and changes the files itself.'],
      ['Helpers', 'Do side jobs', helpers.length ? `${lead} can call in ${helpers.slice(0, 3).map(d => `${d.nick} (${d.title})`).join(', ')}${helpers.length > 3 ? ' and others' : ''}. They only work when asked.` : 'Add more devs from the empty desk if you need them.'],
      ...(check ? [[check, 'Checks the work', `Looks for bugs and reports them. ${lead} arranges the fixes.`]] : []),
      ['You', 'Review it', 'The chat shows “files changed”. Click Review to see every edit, or Undo to put it all back.'],
      ['You', 'Commit, then push', 'In Changes, Commit saves a version on your computer. Push sends it to GitHub, where a pull request can merge it.'],
    ];
    open('How it works', [], el('div', { className: 'guide' },
      el('p', { textContent: 'Each character is one AI worker with its own instructions and its own memory. They work in your real project folder.' }),
      el('ol', {}, ...steps.map(([by, what, more]) => el('li', { className: by === 'You' ? 'you' : '' }, el('small', { textContent: by }), el('b', { textContent: what }), el('span', { textContent: more })))),
      el('h3', { textContent: 'What the chat shows' }),
      el('ul', {}, ...[['Yellow bubble', 'a job, from you or from another dev'], ['Grey line', 'one small step, such as running a test. Click it to see the command and its output'], ['Normal text', 'the dev explaining something, with the full report at the end']].map(([a, b]) => el('li', {}, el('b', { textContent: a }), `: ${b}`))),
      el('h3', { textContent: 'What devs are allowed to do' }),
      el('ul', {}, ...[['Look only', 'reads and suggests'], ['Ask first', 'the best choice for most work. Edits files freely and shows you risky commands first'], ['Run all', 'never stops to ask, and can run anything on your computer'], ['Edit only', 'changes code but cannot run or test it']].map(([a, b]) => el('li', {}, el('b', { textContent: a }), `: ${b}`)))));
  }

  const { badge } = Changes;
  document.querySelectorAll('[data-open=guide]').forEach(b => { b.onclick = guide; });
  document.querySelectorAll('[data-open=map]').forEach(b => { b.onclick = job(folders); });
  return { review, undo, badge };
})();
