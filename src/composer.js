// The message box: pictures and files by paste, drop or button, suggestions for @files and /commands, model and effort.
const Composer = (() => {
  const box = $('#prompt'), tray = $('#attached'), menu = $('#suggest'), panel = $('#panel');
  const MODELS = [['claude-opus-5-6', 'Opus 5.6'], ['claude-fable-5-2', 'Fable 5.2'], ['claude-sonnet-5-6', 'Sonnet 5.6'], ['claude-haiku-5-5', 'Haiku 5.5', 'Fastest, and uses the least']];
  const EFFORT = [['', 'Auto', 'Lets the model decide'], ['low', 'Low', 'Fastest, for small jobs'], ['medium', 'Medium', 'Everyday work'], ['high', 'High', 'Thinks longer'], ['xhigh', 'Extra', 'For hard problems'], ['max', 'Max', 'Slowest, and uses the most']];
  const modelName = (id, tool = 'claude') => tool !== 'claude' ? Tools.modelName(tool, id) : MODELS.find(m => id?.startsWith(m[0]))?.[1] || String(id || '').replace(/^claude-/, '') || 'Claude Code\u2019s choice';
  const dev = () => devs[picked];
  const items = () => (dev() ? dev().tray ||= [] : []);

  const readAs = (blob, how) => new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result); r.onerror = () => fail(new Error('That file could not be read. Folders can\u2019t be attached.')); r[how](blob); });
  // Claude sees pictures at up to about 2000 pixels, so bigger ones are only slower.
  async function shrink(file, max, type, quality) {
    const pic = await createImageBitmap(file), scale = Math.min(1, max / Math.max(pic.width, pic.height));
    const c = el('canvas', { width: Math.max(1, Math.round(pic.width * scale)), height: Math.max(1, Math.round(pic.height * scale)) }), x = c.getContext('2d');
    if (type === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
    x.drawImage(pic, 0, 0, c.width, c.height);
    return { url: c.toDataURL(type, quality), same: scale === 1 };
  }
  async function take(files) {
    const d = dev();
    if (!d) return;
    for (const f of files) {
      const name = f.name || 'picture.png', item = { name, picture: /^image\/(png|jpeg|gif|webp)$/.test(f.type) };
      if (item.picture) {
        const { url, same } = await shrink(f, 2000, 'image/png');
        item.url = same ? await readAs(f, 'readAsDataURL') : url;
        if (item.url.length > 4.5e6) item.url = (await shrink(f, 2000, 'image/jpeg', .85)).url;
        item.thumb = (await shrink(f, 200, 'image/jpeg', .75)).url;
      }
      // The file is kept too, so a dev can put a logo or a PDF into the project.
      item.path = await studio.attach(name, new Uint8Array(await readAs(f, 'readAsArrayBuffer')));
      (d.tray ||= []).push(item);
    }
    draw();
    box.focus();
  }
  const add = attempt(files => take([...files]));

  function draw() {
    const list = items();
    tray.hidden = !list.length;
    tray.replaceChildren(...list.map(i => el('span', { className: i.picture ? 'pic' : 'doc', title: i.name }, i.picture ? el('img', { src: i.thumb, alt: i.name }) : i.name,
      el('button', { type: 'button', ariaLabel: `Remove ${i.name}`, textContent: '\u00d7', onclick: () => { list.splice(list.indexOf(i), 1); draw(); } }))));
    const d = dev();
    if (!d) return;
    const tool = Tools.of(d), has = Tools.models(tool), usual = tool === 'claude' ? d.model : Tools.own(d);
    const own = usual && usual !== 'inherit' ? (tool === 'claude' ? MODELS.find(m => m[0].includes(usual))?.[1] || usual : modelName(usual, tool)) : '';
    const names = has.waiting && d.useModel ? [[d.useModel, d.useModel]] : has.models;
    options($('#model'), [['', own || 'Default model', own ? `${d.nick}\u2019s usual model` : has.problem || (has.waiting ? 'Getting the list of models' : `The model ${Tools.name(tool)} is set to`)], ...names], d.useModel);
    const levels = has.efforts && EFFORT.filter(e => !e[0] || has.efforts.includes(e[0]));
    options($('#effort'), levels || EFFORT, d.useEffort);
    $('#effort').hidden = levels?.length === 1;
  }

  // ---- @files and /commands ----
  let found = [], at = 0, from = 0, files = { for: null, when: 0, list: [] };
  const close = () => { menu.hidden = true; found = []; };
  async function suggest() {
    const before = box.value.slice(0, box.selectionStart), m = /(^|\s)([@/])([^\s@]*)$/.exec(before);
    if (!m || (m[2] === '/' && before.trim() !== `/${m[3]}`)) return close();
    from = before.length - m[3].length - 1;
    const q = m[3].toLowerCase();
    let all;
    if (m[2] === '@') {
      if (files.for !== data.project || Date.now() - files.when > 15000) files = { for: data.project, when: Date.now(), list: (await studio.files().catch(() => ({ files: [] }))).files };
      if (box.value.slice(0, box.selectionStart) !== before) return;
      all = files.list;
    } else all = dev()?.commands || ['compact', ...data.library.map(s => s.name)];
    const score = f => { const s = f.toLowerCase(), n = s.split('/').pop(); return n.startsWith(q) ? 0 : n.includes(q) ? 1 : s.includes(q) ? 2 : 9; };
    found = all.map(f => [score(f), f]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0] || a[1].length - b[1].length).slice(0, 8).map(x => m[2] + x[1]);
    at = 0;
    paintMenu();
  }
  function paintMenu() {
    menu.hidden = !found.length;
    menu.replaceChildren(...found.map((f, i) => el('button', { type: 'button', className: i === at ? 'on' : '', textContent: f, onmousedown: e => { e.preventDefault(); use(f); } })));
  }
  function use(text) {
    const end = box.selectionStart;
    box.setRangeText(`${text} `, from, end, 'end');
    close();
    setPrompt(box.value, true);
  }
  function key(e) {
    if (!found.length || menu.hidden) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { at = (at + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length; paintMenu(); }
    else if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) use(found[at]);
    else if (e.key === 'Escape') close();
    else return false;
    e.preventDefault();
    return true;
  }

  box.addEventListener('paste', e => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); add(f); } });
  box.addEventListener('input', () => { suggest(); });
  box.addEventListener('blur', close);
  $('#attach').onclick = () => $('#picker').click();
  $('#picker').onchange = e => { add(e.target.files); e.target.value = ''; };
  const holds = e => [...(e.dataTransfer?.types || [])].includes('Files');
  addEventListener('dragover', e => { if (holds(e)) { e.preventDefault(); panel.classList.add('drop'); } });
  addEventListener('dragleave', e => { if (!e.relatedTarget) panel.classList.remove('drop'); });
  addEventListener('drop', e => { panel.classList.remove('drop'); if (holds(e)) { e.preventDefault(); add(e.dataTransfer.files); } });
  $('#model').onchange = e => { dev().useModel = e.target.value; remember(); };
  $('#effort').onchange = e => { dev().useEffort = e.target.value; remember(); };

  return { draw, key, close, add, modelName, MODELS, take: () => { const l = items(); if (dev()) dev().tray = []; draw(); return l; }, putBack: (d, l) => { d.tray = l; draw(); } };
})();
