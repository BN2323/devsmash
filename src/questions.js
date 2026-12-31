// Questions from a dev: a choice to make, or a command to allow.
function askCard(d, q) {
  const send = (a, note) => attempt(async () => {
    await studio.answer(d.project, d.id, q.id, typeof a === 'function' ? a() : a);
    d.asks.delete(q.id);
    card.remove();
    log(d, 'did', typeof note === 'function' ? note() : note);
    if (!d.asks.size) mood(d, 'working', 'Carrying on');
  });
  const button = (textContent, onclick, className = 'quiet') => el('button', { type: 'button', className, textContent, onclick });
  const card = el('div', { className: 'askcard' });
  if (q.tool === 'AskUserQuestion') {
    const answers = {}, list = q.input.questions || [], go = button('Answer', send(() => ({ allow: true, answers }), () => `You answered: ${Object.values(answers).join('; ')}`), 'main');
    const check = () => { go.disabled = list.some(x => !answers[x.question]); };
    card.append(...list.map((x, n) => {
      const chosen = new Set(), other = el('input', { type: 'text', placeholder: 'Or type your own answer', ariaLabel: 'Your own answer' });
      const set = () => { answers[x.question] = [...chosen, other.value.trim()].filter(Boolean).join(', '); check(); };
      const set1 = input => { if (!x.multiSelect) { chosen.clear(); other.value = ''; } input.checked ? chosen.add(input.value) : chosen.delete(input.value); set(); };
      const group = el('fieldset', {}, el('legend', { textContent: x.question }), ...x.options.map(o => el('label', {}, el('input', { type: x.multiSelect ? 'checkbox' : 'radio', name: `${q.id}-${n}`, value: o.label, onchange: e => set1(e.target) }), el('span', {}, el('b', { textContent: o.label }), el('small', { textContent: o.description || '' })))), other);
      other.oninput = () => { if (!x.multiSelect && other.value) { chosen.clear(); group.querySelectorAll('input[type=radio]').forEach(i => { i.checked = false; }); } set(); };
      return group;
    }), el('div', { className: 'foot' }, button('Skip', send({ allow: false, note: 'They skipped the question. Use your best judgement.' }, 'You skipped a question')), go));
    check();
    return card;
  }
  const command = q.input.command, what = command || q.input.file_path || q.input.url || q.input.query || JSON.stringify(q.input, null, 2);
  const no = el('input', { type: 'text', placeholder: 'Say what to do instead (optional)', ariaLabel: 'What to do instead' });
  const short = String(what).split('\n')[0].slice(0, 90);
  card.append(el('b', { textContent: command ? `${d.nick} wants to run a command` : `${d.nick} wants to use ${q.tool}` }),
    ...(q.about ? [el('p', { textContent: q.about })] : []), el('pre', {}, el('code', { textContent: String(what).slice(0, 4000) })), no,
    el('div', { className: 'foot' }, Object.assign(button('Stop asking', stopAsking), { title: 'Switches this project to Run all: every command runs without asking. Change it back under the message box.' }), button('No', send(() => ({ allow: false, note: no.value.trim() }), () => `You said no to: ${short}`)),
      ...(q.always ? [button('Allow for this chat', send({ allow: true, always: true }, `Allowed for this chat: ${short}`))] : []), button('Allow', send({ allow: true }, `Allowed: ${short}`), 'main')));
  return card;
}
const log = (d, kind, text) => add(d, kind, text);
