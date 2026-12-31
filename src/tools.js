// Which AI tool each dev runs on, the models it offers, and the window for tools and API keys.
const Tools = (() => {
  let list = [{ id: 'claude', name: 'Claude Code', found: true }], keys = [];
  const known = {}, asking = {}; // tool -> { models, efforts, problem }
  const company = model => String(model || '').split('/')[0];
  const get = id => list.find(t => t.id === id);
  const name = id => get(id)?.name || 'This AI tool';
  const ready = () => list.filter(t => t.found);
  const first = () => (get('claude')?.found ? 'claude' : ready()[0]?.id || 'claude');
  // What a project's devs run on unless a dev has their own choice: { engine, model }. The last choice is offered for the next project.
  const saved = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
  const usual = (project = data.project) => { const u = saved(`studio-tool:${project}`); return get(u.engine)?.found ? u : {}; };
  const base = project => usual(project).engine || first();
  function setUsual(engine, model = '') { for (const k of [`studio-tool:${data.project}`, 'studio-tool']) localStorage.setItem(k, JSON.stringify({ engine, model })); }
  const of = d => d.useEngine || d.look?.engine || base(d.project);
  // A dev can have a usual model for the tool they normally run on.
  const own = d => { const id = of(d); return id === 'claude' ? '' : id === d.look?.engine ? d.look.model || '' : id === usual(d.project).engine ? usual(d.project).model || '' : ''; };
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
  // A saved key is listed by its company's name. Behind it, OpenCode does the work.
  const withKeys = () => keys.filter(k => k.saved);
  const keyOf = d => of(d) === 'opencode' && withKeys().find(k => k.id === company(d.useModel || own(d)));
  const listed = (tools = ready()) => [...tools.map(t => [t.id, t.name, t.id === 'opencode' ? 'Free models' : '']), ...withKeys().map(k => [`key:${k.id}`, k.name.replace(/ \(.*/, ''), 'Your API key'])];
  function picker(d) {
    const now = of(d), shown = listed(ready().some(t => t.id === now) ? ready() : [...ready(), { id: now, name: `${name(now)} (not found)` }]);
    shown.push(['+', 'Set up another AI', 'Sign in, or add an API key']);
    const s = el('select', { id: 'engine', ariaLabel: 'AI tool', title: 'The AI this dev runs on', disabled: d.running, onchange: () => {
      if (s.value === '+') { drawPanel(); return attempt(open)(); }
      if (!s.value.startsWith('key:')) { if (keyOf(d) && s.value === 'opencode') { d.useModel = ''; d.useEngine = 'opencode'; if (company(own(d)) !== 'opencode' && own(d)) d.useModel = known.opencode?.models.find(m => company(m[0]) === 'opencode')?.[0] || ''; remember(); return drawPanel(); } return use(d, s.value); }
      const k = keys.find(k => `key:${k.id}` === s.value), model = localStorage.getItem(`studio-key:${k.id}`);
      if (!model || !get('opencode')?.found) { drawPanel(); return attempt(() => useKey(k, '', d))(); }
      use(d, 'opencode'); d.useModel = model; d.useEffort = ''; remember(); drawPanel();
    } });
    options(s, shown, keyOf(d) ? `key:${keyOf(d).id}` : now);
    return s;
  }

  // ---- Choosing for many devs at once ----
  // Models that only do research, pictures, sound or safety checks cannot build anything.
  const SPECIAL = /deep-research|search|guard|embed|tts|image|audio|realtime|transcribe|robotics|allam|moderation/i;
  const field = (label, node) => el('div', { className: 'field' }, el('b', { textContent: label }), node);
  // A list of models with a search box. only: the companies to show.
  function modelList(id, only, now, blank) {
    const select = el('select', { ariaLabel: 'Model' }), search = el('input', { type: 'search', placeholder: 'Search models', ariaLabel: 'Search models' }), note = el('small', { className: 'hint' });
    let all = [];
    const fill = () => {
      const q = search.value.toLowerCase(), hits = all.filter(m => `${m[0]} ${m[1]}`.toLowerCase().includes(q)), keep = select.value || now;
      const good = hits.find(m => m[0] === keep)?.[0] || (q ? hits[0]?.[0] : hits.find(m => /-flash-latest$/.test(m[0]))?.[0]);
      options(select, [['', hits.length ? blank : 'No model found'], ...hits.slice(0, 200)], good || '');
    };
    search.oninput = fill;
    async function load(tool = id, fresh = false, from = only) {
      const turn = load.turn = (load.turn || 0) + 1;
      all = []; select.disabled = true; search.hidden = true; note.textContent = '';
      options(select, [['', 'Getting the list of models']], '');
      try {
        const r = tool === 'claude' ? { models: [] } : await studio.toolModels(tool, fresh);
        if (tool !== 'claude') known[tool] = r;
        const mine = r.models.filter(m => !SPECIAL.test(m[0]) && (!from || from.includes(company(m[0]))));
        if (turn !== load.turn) return;
        all = mine;
      } catch (e) { if (turn !== load.turn) return; note.textContent = e.message; }
      select.disabled = false; search.hidden = all.length < 15; fill();
    }
    return { part: el('div', { className: 'models' }, search, select, note), load, value: () => select.value, name: () => all.find(m => m[0] === select.value)?.[1] };
  }

  // The choice shown when a new project is set up. now: what to have chosen, such as an AI that was just added.
  function chooser(prefer) {
    const last = saved('studio-tool'), lastKey = last.engine === 'opencode' && withKeys().find(k => k.id === company(last.model));
    const choices = listed(), has = id => choices.some(c => c[0] === id), now = [prefer, lastKey ? `key:${lastKey.id}` : last.engine, first(), choices[0]?.[0]].find(has);
    const pick = modelList('', null, last.model, 'Default model'), box = field('Model', pick.part), note = el('div', { className: 'signin' });
    const chosen = () => $('[name=ai]:checked')?.value || now, isKey = id => !!id?.startsWith('key:'), needs = id => isKey(id) && !get('opencode')?.found;
    async function show(id) {
      note.replaceChildren(); box.hidden = id === 'claude' || needs(id);
      if (needs(id)) return note.replaceChildren(el('span', { textContent: 'One more step before the team can use it.' }), button('Finish setup', () => setUpKey(keys.find(k => `key:${k.id}` === id)), 'main'));
      if (id !== 'claude') pick.load(isKey(id) ? 'opencode' : id, false, isKey(id) ? [id.slice(4)] : id === 'opencode' ? ['opencode'] : null);
      if (isKey(id) || id === 'opencode') return;
      const r = await studio.toolState(id).catch(() => ({ on: null }));
      if (r.on === false && chosen() === id) note.replaceChildren(el('span', { textContent: `You are not signed in to ${name(id)}.` }), button('Sign in', () => setUpTool(get(id)), 'main'));
    }
    const chip = (text, onclick) => button(text, attempt(onclick));
    const missing = list.filter(t => !t.found), unsaved = keys.filter(k => !k.saved);
    const part = el('fieldset', { className: 'engines' }, el('legend', { textContent: 'Which AI should they use?' }),
      ...choices.map(([id, text, about]) => el('label', {}, el('input', { type: 'radio', name: 'ai', value: id, checked: id === now, onchange: () => show(id) }), ` ${text}`, ...(about ? [el('small', { textContent: about })] : []))),
      note, box,
      el('div', { className: 'addai' }, el('b', { textContent: choices.length ? 'Not here yet? Set one up' : 'Set up your first AI' }),
        ...(missing.length ? [el('span', { textContent: 'With an account' }), el('div', {}, ...missing.map(t => chip(t.name, () => setUpTool(t))))] : []),
        el('span', { textContent: 'With an API key' }), el('div', {}, ...unsaved.map(k => chip(k.name.replace(/ \(.*/, ''), () => setUpKey(k))), chip('Something else', open))));
    if (now) show(now); else box.hidden = true;
    return { part, chosen, problem: () => (!now ? 'Set up an AI first.' : needs(chosen()) ? 'Press Finish setup first, or choose another AI.' : isKey(chosen()) && !pick.value() ? 'Choose a model first.' : ''),
      keep: () => { const id = chosen(), key = isKey(id); if (key) localStorage.setItem(`studio-key:${id.slice(4)}`, pick.value()); setUsual(key ? 'opencode' : id, id === 'claude' ? '' : pick.value()); } };
  }

  // ---- Setting up one AI, then going back to the new project ----
  let added = '';
  const takeAdded = () => { const id = added; added = ''; return id; };
  const finish = id => { added = id; $('#editor').close(); };
  const cancel = () => button('Cancel', () => $('#editor').close());
  // Fetches OpenCode, then carries on.
  function fetchScreen(head, back, then) {
    const problem = el('p', { className: 'bad', role: 'status' });
    const b = button('Get OpenCode, 130 MB', async () => {
      b.disabled = true; problem.textContent = ''; b.textContent = 'Starting';
      studio.onToolProgress(n => { b.textContent = n < 100 ? `${n}%` : 'Unpacking'; });
      try { await studio.toolGet(); await load(); delete known.opencode; if (b.isConnected) await then(); if (picked) drawPanel(); } catch (e) { problem.textContent = e.message; b.disabled = false; b.textContent = 'Try again'; }
    }, 'main');
    show($('#editor form'), ...head, el('p', { textContent: 'OpenCode is the free, open-source agent that lets a dev work with an API key or a free model. It is downloaded once.' }), problem, el('div', { className: 'foot' }, back, b));
  }
  async function setUpKey(k) {
    const title = el('h2', { textContent: `Set up ${k.name.replace(/ \(.*/, '')}` }), done = () => finish(`key:${k.id}`);
    const next = () => (get('opencode')?.found ? done() : fetchScreen([title, el('p', { textContent: 'Your key is saved. One more thing is needed.' })], cancel(), done));
    if (k.saved) return next();
    const key = el('input', { type: 'password', placeholder: 'Paste the API key', ariaLabel: 'API key', autocomplete: 'off', spellcheck: false }), problem = el('p', { className: 'bad', role: 'status' });
    const save = async () => {
      problem.textContent = '';
      try { if (!key.value.trim()) throw new Error('Paste the key first.'); await studio.toolKey(k.id, key.value); key.value = ''; delete known.opencode; await load(); await next(); } catch (e) { problem.textContent = e.message; }
    };
    key.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); save(); } };
    show($('#editor form'), title, el('p', { textContent: 'Make an API key on their website, then paste it here. You pay them for what you use. The key is encrypted on this computer.' }), key, problem, el('div', { className: 'foot' }, cancel(), button('Save key', save, 'main')));
    key.focus();
  }
  async function setUpTool(t) {
    const title = el('h2', { textContent: `Set up ${t.name}` });
    if (t.id === 'opencode' && !t.found) return fetchScreen([title], cancel(), () => finish('opencode'));
    const words = el('p'), problem = el('p', { className: 'bad', role: 'status' }), foot = el('div', { className: 'foot' });
    const check = async () => {
      problem.textContent = ''; words.textContent = 'Checking'; foot.replaceChildren(cancel());
      await load();
      const found = get(t.id)?.found, r = found ? await studio.toolState(t.id).catch(e => ({ on: null, why: e.message })) : {};
      if (!words.isConnected) return;
      if (r.on) return finish(t.id);
      const again = button('Check again', async () => { await check(); if (words.isConnected && !get(t.id)?.found) problem.textContent = 'It was not found yet. If you just installed it, close DevSmash and open it again.'; });
      words.textContent = found ? r.why || `Sign in to ${t.name} in the terminal that opens. Then come back and press Check again.` : `Install ${t.name} from its website first. Then come back and press Check again.`;
      foot.replaceChildren(cancel(), again, found ? button('Sign in', attempt(() => studio.toolSignIn(t.id)), 'main') : button('Open its website', attempt(() => studio.openLink(t.get)), 'main'));
    };
    show($('#editor form'), title, words, problem, foot);
    await check();
  }

  // OpenCode's own words for a refused key do not say what to do about it.
  function explain(d, error) {
    if (of(d) !== 'opencode' || !/authentication required|unauthori[sz]ed|(invalid|incorrect|not valid).{0,30}key|key.{0,30}(invalid|incorrect|not valid)/i.test(error || '')) return error;
    const k = keys.find(k => k.id === company(d.useModel || own(d)));
    return k?.saved ? `${k.name} did not accept your API key. Copy it again from their site, then save it in AI setup.` : `This model needs ${k ? `a key from ${k.name}` : 'an API key'}. Add one in AI setup, or choose another model.`;
  }
  const users = k => Object.values(devs).filter(d => of(d) === 'opencode' && company(d.useModel || own(d)) === k.id);
  // Puts a saved key to work: choose a model, then who uses it.
  // only: the dev it was chosen for, when it was picked beside a name.
  async function useKey(k, note = '', only = null) {
    const form = $('#editor form'), problem = el('p', { className: 'bad', role: 'status' }), team = Object.values(devs);
    const head = [el('h2', { textContent: `Use ${k.name}` }), ...(note ? [el('p', { textContent: note })] : [])];
    const back = only ? button('Cancel', () => $('#editor').close()) : button('Back', () => open());
    if (!get('opencode')?.found) return fetchScreen([...head, el('p', { textContent: 'One more thing is needed.' })], back, () => useKey(k, '', only));
    const pick = modelList('opencode', [k.id], team.map(d => d.useModel).find(m => company(m) === k.id), 'Choose a model');
    const ticks = team.map(d => ({ d, box: el('input', { type: 'checkbox', checked: !d.running && (!only || d === only), disabled: d.running }) }));
    const go = button('Use it', () => {
      const model = pick.value(), who = ticks.filter(t => t.box.checked && !t.d.running && !bossOf(t.d)).map(t => t.d);
      problem.textContent = !model ? 'Choose a model first.' : team.length && !who.length ? 'Choose at least one dev.' : '';
      if (problem.textContent) return;
      localStorage.setItem(`studio-key:${k.id}`, model);
      if (who.length === team.length && team.length) setUsual('opencode', model);
      else if (!team.length) localStorage.setItem('studio-tool', JSON.stringify({ engine: 'opencode', model }));
      for (const d of who) { use(d, 'opencode'); d.useModel = model; d.useEffort = ''; }
      remember(); if (picked) drawPanel(); $('#editor').close();
      tell(who.length ? `${who.map(d => d.nick).join(', ')} now use${who.length === 1 ? 's' : ''} ${pick.name()}.` : `New projects will offer ${pick.name()}.`);
    }, 'main');
    show(form, ...head, field('Model', pick.part), ...(team.length ? [el('fieldset', { className: 'who' }, el('legend', { textContent: `Who uses it in ${data.name}?` }), ...ticks.map(t => el('label', { className: 'tick' }, t.box, `${t.d.nick}, ${t.d.title}${t.d.running ? ' (working now)' : ''}`)))] : []),
      el('p', { className: 'hint', textContent: `${k.name} may charge you for what they use. Change a dev back at any time beside their name.` }), problem, el('div', { className: 'foot' }, back, go));
    await pick.load('opencode');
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
    const changed = async text => { delete known.opencode; await open(text); if (picked) drawPanel(); };
    const row = t => {
      const state = el('small', { textContent: t.found ? t.command || 'Ready to use' : 'Not on this computer' });
      const fetchIt = go(async b => { studio.onToolProgress(n => { b.textContent = n < 100 ? `${n}%` : 'Unpacking'; }); await studio.toolGet(); await changed('OpenCode is ready.'); }, 'Starting');
      const tools = el('span', { className: 'does' }), out = el('div', { className: 'toolrow' }, el('span', {}, el('b', { textContent: t.name }), state), tools);
      const remove = t.custom ? [button('Remove', go(async () => { await studio.toolRemove(t.id); await changed(`${t.name} was removed.`); }))] : [];
      if (!t.found) { tools.replaceChildren(...(t.id === 'opencode' ? [button('Get it, 130 MB', fetchIt)] : t.get ? [button('How to get it', go(() => studio.openLink(t.get)))] : []), ...remove); return out; }
      const signIn = (text, look) => button(text, go(async () => { await studio.toolSignIn(t.id); state.textContent = 'Sign in inside the terminal that opened, then press Check again.'; tools.replaceChildren(button('Check again', look2, 'main'), ...remove); }), look);
      const look2 = () => check();
      async function check() {
        state.textContent = 'Checking'; tools.replaceChildren(...remove);
        const r = await studio.toolState(t.id).catch(e => ({ on: null, why: e.message }));
        state.textContent = t.id === 'opencode' ? 'Ready. Works with your API keys and some free models' : r.on ? 'Connected' : r.on === false ? 'Not signed in' : r.why || 'It did not answer.';
        tools.replaceChildren(...(r.on === null ? [button('Check again', look2)] : []), ...(t.signIn && t.id !== 'opencode' ? [r.on ? signIn('Switch account', 'plain') : signIn('Sign in', 'main')] : []), ...remove);
      }
      check();
      return out;
    };
    const from = el('select', { ariaLabel: 'Where the key is from' });
    options(from, keys.map(k => [k.id, k.name]), keys[0]?.id);
    const key = el('input', { type: 'password', placeholder: 'Paste the API key', ariaLabel: 'API key', autocomplete: 'off', spellcheck: false });
    const label = el('input', { type: 'text', placeholder: 'Name', ariaLabel: 'Name', maxLength: 40 }), command = el('input', { type: 'text', placeholder: 'Command, such as goose acp', ariaLabel: 'Command', spellcheck: false });
    const claude = get('claude');
    show(form, el('h2', { textContent: 'AI setup' }), el('p', { textContent: 'Each dev can run on any of these. Choose one beside the dev\u2019s name, or set their usual one under Edit. When a dev hands work to a teammate, the teammate runs on the same tool.' }), problem,
      el('div', { className: 'toolrows' }, ...list.filter(t => t.found).map(row)),
      ...(list.some(t => !t.found) ? [el('details', { className: 'more', open: !claude.found }, el('summary', { textContent: 'More tools you can add' }), el('div', { className: 'toolrows' }, ...list.filter(t => !t.found).map(row)))] : []),
      el('h3', { textContent: 'API keys' }),
      el('p', { className: 'hint', textContent: `Pay for what you use, without a subscription. Keys are encrypted on this computer and used only through OpenCode.` }),
      ...keys.filter(k => k.saved).map(k => el('div', { className: 'toolrow' }, el('span', {}, el('b', { textContent: k.name }), el('small', { textContent: users(k).length ? `Used by ${users(k).map(d => d.nick).join(', ')}` : 'Saved, but no dev in this project uses it yet' })), button('Use it', go(() => useKey(k)), users(k).length ? 'quiet' : 'main'), button('Remove key', go(async () => { await studio.toolKey(k.id, ''); await changed('The key was removed.'); })))),
      el('div', { className: 'adder' }, from, key, button('Save key', go(async () => { if (!key.value.trim()) throw new Error('Paste the key first.'); await studio.toolKey(from.value, key.value); key.value = ''; delete known.opencode; await load(); if (picked) drawPanel(); await useKey(keys.find(k => k.id === from.value), 'The key was saved. Now choose who uses it.'); }))),
      el('h3', { textContent: 'Another tool' }),
      el('p', { className: 'hint', textContent: 'Any agent that speaks ACP (Agent Client Protocol) works. How careful it is before running commands depends on that tool\u2019s own settings.' }),
      el('div', { className: 'adder' }, label, command, button('Add tool', go(async () => { await studio.toolAdd(label.value, command.value); await changed(`${label.value} was added. Press Check to try it.`); }))),
      el('div', { className: 'foot' }, button('Done', () => $('#editor').close(), 'main')));
  }
  return { load, of, own, name, models, modelName, picker, use, ready, first, base, usual, chooser, takeAdded, explain, open: attempt(() => open()), known };
})();
