// Which AI tool each dev runs on, the models it offers, and the window for tools and API keys.
const Tools = (() => {
  let list = [{ id: 'claude', name: 'Claude Code', found: true }], keys = [];
  const known = {}, asking = {}; // tool -> { models, efforts, problem }
  const get = id => list.find(t => t.id === id);
  const name = id => get(id)?.name || 'This AI tool';
  const ready = () => list.filter(t => t.found);
  const first = () => (get('claude')?.found ? 'claude' : ready()[0]?.id || 'claude');
  const of = d => d.useEngine || d.look?.engine || first();
  // A dev can have a usual model for the tool they normally run on.
  const own = d => (of(d) !== 'claude' && of(d) === d.look?.engine ? d.look.model || '' : '');
  async function load() { ({ list, keys } = await studio.tools()); }

  function models(id) {
    if (id === 'claude') return { models: Composer.MODELS };
    if (!known[id] && !asking[id] && get(id)?.found) asking[id] = studio.toolModels(id).then(r => { known[id] = r; }, e => { known[id] = { models: [], efforts: [], problem: e.message }; }).finally(() => { delete asking[id]; Composer.draw(); });
    return known[id] || { models: [], efforts: [], waiting: true };
  }
  const modelName = (id, model) => known[id]?.models.find(m => m[0] === model)?.[1] || model || name(id);

  // Each tool keeps its own chat, because one cannot read another's.
  function use(d, id) {
    if (d.running || bossOf(d)) { tell('Stop this dev first.'); return drawPanel(); }
    const was = of(d);
    if (id === was) return;
    d.sessions = { ...d.sessions, [was]: d.session };
    d.useEngine = id; d.session = d.sessions[id] || null; d.useModel = d.useEffort = ''; d.commands = undefined; d.used = 0;
    if (d.log.length) add(d, 'end', `Now using ${name(id)}. ${d.session ? 'It remembers only its own part of this chat.' : `It has not seen the messages above, so tell ${d.nick} what matters.`}`);
    remember(); drawPanel();
  }
  function picker(d) {
    const now = of(d), shown = ready().some(t => t.id === now) ? ready() : [...ready(), { id: now, name: `${name(now)} (not found)` }];
    if (shown.length < 2) return null;
    const s = el('select', { id: 'engine', ariaLabel: 'AI tool', title: 'The AI this dev runs on', disabled: d.running, onchange: () => use(d, s.value) });
    options(s, shown.map(t => [t.id, t.name]), now);
    return s;
  }

  // ---- The window ----
  const button = (textContent, onclick, className = 'quiet') => el('button', { type: 'button', className, textContent, onclick });
  function show(form, ...parts) { form.replaceChildren(...parts); if (!$('#editor').open) $('#editor').showModal(); }
  async function open(note = '') {
    await load();
    const form = $('#editor form'), problem = el('p', { className: note ? 'hint' : 'bad', role: 'status', textContent: note });
    const go = (fn, wait) => async e => {
      const b = e.currentTarget, was = b.textContent;
      problem.textContent = ''; problem.className = 'bad'; b.disabled = true; if (wait) b.textContent = wait;
      try { await fn(b); } catch (err) { problem.textContent = err.message; } finally { b.disabled = false; b.textContent = was; }
    };
    const changed = async text => { delete known.opencode; await open(text); drawPanel(); };
    const row = t => {
      const state = el('small', { textContent: t.found ? t.command || 'Ready to use' : 'Not on this computer' });
      const fetchIt = go(async b => { studio.onToolProgress(n => { b.textContent = n < 100 ? `${n}%` : 'Unpacking'; }); await studio.toolGet(); await changed('OpenCode is ready.'); }, 'Starting');
      return el('div', { className: 'toolrow' }, el('span', {}, el('b', { textContent: t.name }), state), ...(t.found ? [
        button('Check', go(async () => { if (t.id === 'claude') { const v = await studio.version(); if (!v) throw new Error('Claude Code did not answer. Press Sign in to open it.'); state.textContent = `Works. Version ${v}`; return; } const r = await studio.toolModels(t.id, true); known[t.id] = r; state.textContent = `Works. ${r.models.length} model${r.models.length === 1 ? '' : 's'} to choose from`; Composer.draw(); }, 'Checking')),
        ...(t.signIn ? [button('Sign in', go(() => studio.toolSignIn(t.id)))] : [])] : t.id === 'opencode' ? [button('Get it, 130 MB', fetchIt)] : t.get ? [button('How to get it', go(() => studio.openLink(t.get)))] : []),
        ...(t.custom ? [button('Remove', go(async () => { await studio.toolRemove(t.id); await changed(`${t.name} was removed.`); }))] : []));
    };
    const from = el('select', { ariaLabel: 'Where the key is from' });
    options(from, keys.map(k => [k.id, k.name]), keys[0]?.id);
    const key = el('input', { type: 'password', placeholder: 'Paste the API key', ariaLabel: 'API key', autocomplete: 'off', spellcheck: false });
    const label = el('input', { type: 'text', placeholder: 'Name', ariaLabel: 'Name', maxLength: 40 }), command = el('input', { type: 'text', placeholder: 'Command, such as goose acp', ariaLabel: 'Command', spellcheck: false });
    const claude = get('claude');
    show(form, el('h2', { textContent: 'AI tools' }), el('p', { textContent: 'Each dev can run on any of these. Choose one beside the dev\u2019s name, or set their usual one under Edit.' }), problem,
      el('div', { className: 'toolrows' }, ...list.filter(t => t.found).map(row)),
      ...(list.some(t => !t.found) ? [el('details', { className: 'more', open: !claude.found }, el('summary', { textContent: 'More tools you can add' }), el('div', { className: 'toolrows' }, ...list.filter(t => !t.found).map(row)))] : []),
      el('h3', { textContent: 'API keys' }),
      el('p', { className: 'hint', textContent: `Pay for what you use, without a subscription. Keys are encrypted on this computer and used only through OpenCode.${get('opencode')?.found ? '' : ' Get OpenCode above first.'}` }),
      ...keys.filter(k => k.saved).map(k => el('div', { className: 'toolrow' }, el('span', {}, el('b', { textContent: k.name }), el('small', { textContent: 'Key saved' })), button('Remove key', go(async () => { await studio.toolKey(k.id, ''); await changed('The key was removed.'); })))),
      el('div', { className: 'adder' }, from, key, button('Save key', go(async () => { if (!key.value.trim()) throw new Error('Paste the key first.'); await studio.toolKey(from.value, key.value); key.value = ''; await changed('The key was saved. Choose OpenCode beside a dev\u2019s name to use it.'); }))),
      el('h3', { textContent: 'Another tool' }),
      el('p', { className: 'hint', textContent: 'Any agent that speaks ACP (Agent Client Protocol) works. How careful it is before running commands depends on that tool\u2019s own settings.' }),
      el('div', { className: 'adder' }, label, command, button('Add tool', go(async () => { await studio.toolAdd(label.value, command.value); await changed(`${label.value} was added. Press Check to try it.`); }))),
      el('div', { className: 'foot' }, button('Done', () => $('#editor').close(), 'main')));
  }
  return { load, of, own, name, models, modelName, picker, use, ready, first, open: attempt(() => open()), known };
})();
