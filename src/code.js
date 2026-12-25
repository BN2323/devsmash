// The Code view: a full editor with a terminal and extensions, shown beside the chat.
const Code = (() => {
  const box = $('#code');
  let view = null, shown = '', busy = null;
  const on = () => document.body.classList.contains('coding');
  const say = (text, ...more) => { view?.remove(); view = null; shown = ''; box.replaceChildren(el('div', { className: 'blank' }, el('p', { textContent: text }), ...more)); };
  const main = (textContent, onclick) => el('button', { type: 'button', className: 'main', textContent, onclick });

  const hide = () => setView('studio');
  async function show() {
    setView('code');
    return start();
  }
  // The first time, the editor is fetched. The bar follows the download.
  const bar = el('progress', { max: 100 }), stage = el('p', { className: 'hint' });
  studio.onCodeProgress(done => { if (done < 100) { bar.value = done; stage.textContent = `${done}% downloaded`; } else { bar.removeAttribute('value'); stage.textContent = 'Unpacking'; } });
  async function start() {
    const here = data.project;
    if (view && shown === here) return;
    if (busy) return busy;
    busy = studio.codeState().then(s => {
      if (s.ready) say('Opening the code editor');
      else { bar.removeAttribute('value'); stage.textContent = 'Starting the download'; say('Getting the code editor ready. This happens once, and is about 100 MB. You can go back to the studio and keep working.', bar, stage); }
      return studio.codeOpen();
    });
    try {
      const url = await busy;
      if (data.project !== here) { busy = null; return start(); }
      view = el('webview', { className: 'vscode' });
      view.setAttribute('partition', 'persist:vscode');
      view.setAttribute('allowpopups', '');
      view.setAttribute('src', url);
      shown = here;
      box.replaceChildren(tip, view);
      suggest().catch(e => console.warn(e.message));
    } catch (e) { say(e.message, main('Try again', attempt(start))); }
    finally { busy = null; }
  }
  // One line above the editor, only when the project would gain from an extension.
  const tip = el('div', { className: 'codetip', hidden: true });
  const later = (key, set) => { const k = `tip:${data.project}:${key}`; if (set) localStorage.setItem(k, '1'); return !!localStorage.getItem(k); };
  async function suggest() {
    const here = data.project, s = await studio.codeState();
    $('#outside').hidden = !s.vscode;
    tip.hidden = true;
    if (!s.ready) return;
    const { unity, list } = await studio.codeSuggest(), left = list.filter(h => !later(h.name));
    if (data.project !== here) return;
    const close = keys => el('button', { type: 'button', className: 'ghost', textContent: 'Not now', onclick: () => { keys.forEach(k => later(k, true)); tip.hidden = true; } });
    if (unity && !later('unity')) { tip.replaceChildren(el('span', { textContent: 'This is a Unity project. Its suggestions and debugging only work in the normal VS Code. You can still look at files and run commands here.' }), close(['unity'])); tip.hidden = false; return; }
    if (!left.length) return;
    const names = left.map(h => h.name).join(' and '), text = el('span', { textContent: `This project uses ${names}. Add the free extension${left.flatMap(h => h.ids).length > 1 ? 's' : ''} for suggestions and error checking?`, title: left.flatMap(h => h.ids).join(', ') });
    const go = main('Add', async () => {
      go.disabled = true; go.textContent = 'Adding'; text.textContent = 'This can take a minute or two. You can keep working.';
      try { await studio.codeAdd(left.flatMap(h => h.ids)); tip.hidden = true; if (data.project === here) { view?.remove(); view = null; shown = ''; if (on()) await start(); } }
      catch (e) { text.textContent = e.message; go.disabled = false; go.textContent = 'Try again'; }
    });
    tip.replaceChildren(text, go, close(left.map(h => h.name))); tip.hidden = false;
  }
  const agreed = () => !!view || !!busy;
  // Opening a file or running a command brings the editor up first. The request waits until it is ready.
  async function request(what) {
    if (!on() || !agreed()) await show();
    if (!view) { if (busy) await busy; if (!view) return undefined; }
    await studio.codeTell(what);
  }

  async function extensions() {
    const list = await studio.codeMine(), left = list.filter(e => !e.have), form = $('#ask');
    const picks = new Set(left.filter(e => !e.big).map(e => e.id)), settings = el('input', { type: 'checkbox', checked: true }), problem = el('span', { className: 'bad' });
    const go = main('Copy them here', async () => {
      go.disabled = true; go.textContent = 'Copying'; problem.textContent = '';
      try { await studio.codeBring([...picks], settings.checked); form.close(); view?.remove(); view = null; shown = ''; if (on()) await start(); }
      catch (e) { problem.textContent = e.message; go.disabled = false; go.textContent = 'Copy them here'; }
    });
    form.onclose = null;
    form.replaceChildren(el('h2', { id: 'askText', textContent: 'Use your VS Code extensions' }),
      el('p', { textContent: left.length ? 'These come from your normal VS Code, which stays as it is. Microsoft\u2019s own extensions only work there. For anything else, use the Extensions button inside the editor.' : list.length ? 'All of your extensions are here already.' : 'No extensions were found in your normal VS Code. Use the Extensions button inside the editor to add some.' }),
      ...(left.length ? [el('div', { className: 'picks' }, ...left.map(e => el('label', {}, el('input', { type: 'checkbox', checked: picks.has(e.id), onchange: v => { v.target.checked ? picks.add(e.id) : picks.delete(e.id); } }), el('span', { textContent: e.name }), el('small', { textContent: e.big ? 'large' : '' }))))] : []),
      el('label', { className: 'also' }, settings, ' Copy my VS Code settings too'),
      el('div', { className: 'foot' }, problem, el('button', { type: 'button', className: 'quiet', textContent: 'Cancel', onclick: () => form.close() }), go));
    form.showModal();
  }
  $('#showCode').onclick = attempt(show);
  $('#showStudio').onclick = hide;
  $('#outside').onclick = attempt(() => studio.codeOutside());
  $('#extensions').onclick = attempt(extensions);
  return { file: (file, line) => request({ file, line }), run: command => request({ command }), moved: attempt(async () => { if (!data.project || !data.team?.length) return hide(); if (on()) await show(); }) };
})();
