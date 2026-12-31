const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const svg = (cls, markup) => el('span', { className: cls, innerHTML: markup }); // only ever given art.js output

const art = { SKIN, HAIR, TOPS, WALLS };
let stage = null; // stays null when the computer has no 3D support, and the flat studio is used
try { stage = Stage3D.createStage($('#stage'), art, { onPick: id => choosePerson(id), onHire: () => edit(null) }); } catch (e) { console.warn('3D is off:', e.message); }
const portrait = look => stage ? `<img alt="" src="${Stage3D.portrait(look, art)}">` : portraitSvg(look);

let data = {}, devs = {}, picked = null;
const worlds = {}; // project path -> its devs, so work keeps going while you look at another project
const handoffs = new Map(); // tool call id -> { dev, by }, both dev objects

const EXAMPLES = {
  builder: ['Look at this project and tell me what to build next', 'Build a first version of: ', 'Find and fix the three worst problems'],
  researcher: ['Explain how this project works', 'Find where this is handled: '], reviewer: ['Check the latest changes for bugs'],
  producer: ['Look at this project and tell me what to build next', 'Build a first version of: ', 'Find and fix the three worst problems'],
  'game-designer': ['Write a one-page design for this game', 'The game is too easy after level 2. Rebalance it'],
  'gameplay-dev': ['Add a double jump', 'Enemies get stuck on walls. Fix it'],
  'frontend-dev': ['Make every page work well on a phone'], 'ui-ux-designer': ['Review the main screen and list what is hard to use'],
  'mobile-dev': ['Add a settings screen'], 'content-writer': ['Rewrite the unclear buttons and error messages'], illustrator: ['Draw a matching icon set'],
  'artist-2d': ['Draw the main character with idle, run and jump frames'], 'sound-designer': ['Add jump, hit and pickup sounds'],
  'backend-dev': ['Check that every request validates its input'], devops: ['Set up one command to run and one to build'], 'qa-tester': ['Try everything and report every bug you find'],
};
const ACCESS = [['auto', 'Smart', 'Runs normal commands by itself. The AI tool\u2019s own safety check stops risky ones or asks you'], ['full', 'Run all', 'Never asks. Runs any command on your computer'], ['ask', 'Ask first', 'Edits files freely, and asks before each command that does more than read'], ['edit', 'Edit only', 'Changes files, but cannot run or test anything'], ['look', 'Look only', 'Reads the project and suggests a plan']];
// A drop-down that shows a short name, with a fuller line for each choice once it is open.
function options(select, list, value) {
  select.replaceChildren(el('button', {}, document.createElement('selectedcontent')), ...list.map(([v, name, about]) => el('option', { value: v }, el('span', {}, name, ...(about ? [el('small', { textContent: about })] : [])))));
  select.value = list.some(l => l[0] === value) ? value : list[0][0];
}

function remember(project = data.project) {
  if (!worlds[project]) return;
  const keep = {};
  for (const d of Object.values(worlds[project])) keep[d.id] = { log: d.log.slice(-150).map(slim), session: d.session, draft: d.draft, past: d.past, useModel: d.useModel, useEffort: d.useEffort, useEngine: d.useEngine, sessions: d.sessions };
  try { localStorage.setItem(`studio:${project}`, JSON.stringify(keep)); } catch { /* history is optional */ }
}
// Tool output is only kept while the app is open, because saved history has limited room.
const slim = ({ out, old, fresh, id, cmd, ...e }) => cmd ? { ...e, cmd: cmd.slice(0, 400) } : e;
function recall() { try { return JSON.parse(localStorage.getItem(`studio:${data.project}`)) || {}; } catch { return {}; } }

function setStudio(next) {
  data = next;
  const saved = data.project ? recall() : {}, old = worlds[data.project] || {};
  for (const d of Object.values(devs)) d.room = null; // off screen until drawn again
  devs = {};
  for (const a of data.team || []) {
    const look = a.look || lookFor(a.id);
    devs[a.id] = { log: [], session: null, state: 'idle', bubble: '', running: false, ...saved[a.id], ...old[a.id], ...a, look, room: null, project: data.project, nick: look.nick || a.id, title: look.title || a.id.replace(/[-_]/g, ' ') };
  }
  // Keep the same object for a dev who is mid-task, because hand-offs point at it.
  for (const id of Object.keys(devs)) if (old[id]) devs[id] = Object.assign(old[id], devs[id]);
  if (data.project) worlds[data.project] = devs;
  const team = Object.keys(devs);
  if (data.project) options($('#access'), ACCESS, localStorage.getItem(`studio-access:${data.project}`) || 'auto');
  if (data.unreadable?.length) tell(`Could not read ${data.unreadable.join(', ')} in .claude/agents. Each file needs a name between --- lines at the top.`);
  if (!devs[picked]) picked = team[0] || null;
  $('#building').hidden = $('#panel').hidden = $('#tools').hidden = !team.length;
  drawSwitcher();
  $('#welcome').hidden = !!team.length;
  team.length ? drawBuilding() : drawWelcome();
  Panels.badge();
  Code.moved(); Changes.moved();
}

function drawWelcome() {
  const box = $('#welcome');
  const crowd = el('div', { className: 'lineup', innerHTML: ['bun', 'spiky', 'beanie', 'pigtails', 'curly', 'bald'].map((hair, i) =>
    portrait({ skin: i % 4, hair, hairColor: i % 6, top: i, extra: ['glasses', 'headphones', 'beard', 'none', 'none', 'beard'][i] })).join('') });
  const brand = el('div', { className: 'brand' }, el('img', { src: 'logo.svg', alt: '' }), el('div', {}, 'DevSmash', el('small', { textContent: 'Your team of AI devs' })));
  if (!data.project) return box.replaceChildren(brand, crowd, el('h1', { textContent: data.projects.length ? 'Your projects' : 'What are you building?' }),
    ...(data.projects.length ? [el('div', { className: 'cards' }, ...data.projects.map(projectCard))]
      : [el('p', { textContent: 'Start a new website, app or game, or open one you already have. A team of devs moves in to work on it.' })]),
    el('div', { className: 'buttons' }, el('button', { className: 'main', textContent: 'New project', onclick: newProject }), el('button', { className: 'quiet', textContent: 'Open a folder', onclick: choose }), el('button', { className: 'quiet', textContent: 'Get from GitHub', onclick: Changes.cloneFrom }), el('button', { className: 'quiet', textContent: 'AI setup', onclick: () => Tools.open() })));
  const stacks = el('fieldset', { className: 'engines' }), size = el('fieldset', { className: 'engines team' });
  const chooseKind = id => {
    const kind = data.kinds.find(k => k.id === id), first = kind.stacks.some(s => s.id === data.guess.stack) ? data.guess.stack : kind.stacks[0].id;
    const now = $('[name=size]:checked')?.value || 'small';
    size.replaceChildren(el('legend', { textContent: 'Who works on it?' }), ...[['small', `Small team of ${kind.small} (recommended)`, 'One builder, with a researcher and a reviewer to help. Uses less, and the parts fit together.'], ['full', `Full studio of ${kind.size}`, 'A producer splits work between specialists. Good for big projects with separate parts.']]
      .map(([id, name, about]) => el('label', {}, el('input', { type: 'radio', name: 'size', value: id, checked: id === now }), ` ${name}`, el('small', { textContent: about }))));
    stacks.hidden = kind.stacks.length < 2;
    stacks.replaceChildren(el('legend', { textContent: 'Made with' }), ...kind.stacks.map(s => el('label', {}, el('input', { type: 'radio', name: 'stack', value: s.id, checked: s.id === first }), ` ${s.label}`)));
  };
  const engines = el('fieldset', { className: 'engines' }, el('legend', { textContent: 'What is it?' }),
    ...data.kinds.map(k => el('label', {}, el('input', { type: 'radio', name: 'kind', value: k.id, checked: k.id === data.guess.kind, onchange: () => chooseKind(k.id) }), ` ${k.label}`)));
  chooseKind(data.guess.kind);
  let ai = Tools.chooser();
  // Something may have been added in AI setup meanwhile.
  $('#editor').onclose = () => { if (!ai.part.isConnected) return; const next = Tools.chooser(Tools.takeAdded() || ai.chosen()); ai.part.replaceWith(next.part); ai = next; };
  box.replaceChildren(crowd, el('h1', { textContent: `Set up ${data.name}` }),
    el('p', { textContent: 'The devs and their skills go into this project\u2019s .claude folder. Your own files are not touched. You can add or remove devs later.' }), engines, stacks, size, ai.part,
    el('div', { className: 'row' }, el('button', { className: 'main', textContent: 'Move the team in', onclick: attempt(async () => { if (ai.problem()) throw new Error(ai.problem()); const next = await studio.hireTeam($('[name=kind]:checked').value, $('[name=stack]:checked').value, $('[name=size]:checked').value); ai.keep(); setStudio(next); }) }),
      el('button', { className: 'quiet', textContent: 'All projects', onclick: goHome })));
}

const working = path => Object.values(worlds[path] || {}).filter(d => d.state === 'working').length;
function projectCard(p) {
  const n = working(p.path);
  return el('div', { className: 'card' },
    el('button', { className: 'go', disabled: p.missing, onclick: () => openProject(p.path) }, el('b', { textContent: p.name }), el('small', { textContent: p.missing ? 'Folder not found' : [p.kind, p.path].filter(Boolean).join(', ') })),
    ...(n ? [el('span', { className: 'busy', textContent: `${n} working` })] : []),
    el('button', { className: 'quiet', textContent: 'Remove', title: 'Takes it off this list. Files stay where they are.', onclick: attempt(async () => setStudio(await studio.forget(p.path))) }));
}
function drawSwitcher() {
  $('#projects').replaceChildren(...data.projects.filter(p => !p.missing).map(p => el('option', { value: p.path, textContent: p.name + (p.path !== data.project && working(p.path) ? ' (working)' : ''), selected: p.path === data.project })));
}

function drawBuilding() {
  if (stage) return drawStage();
  $('#sign').textContent = data.name;
  $('#rooms').replaceChildren(...Object.values(devs).map(d => {
    const wide = d.look.room === 'producer';
    d.room = el('button', { type: 'button', onclick: () => choosePerson(d.id) },
      el('span', { className: 'view', innerHTML: roomSvg(d.look, wide) }, d.bubbleEl = el('span', { className: 'bubble' })),
      el('span', { className: 'plate' }, el('span', {}, el('b', { textContent: d.nick }), el('small', { textContent: d.title })), d.statusEl = el('span', { className: 'status' })));
    d.wide = wide;
    paint(d);
    return d.room;
  }), el('button', { type: 'button', className: 'room vacant', onclick: () => edit(null) }, el('b', { textContent: 'Empty desk' }), el('span', { textContent: 'Hire another dev' })));
  drawPanel();
}

function drawStage() {
  const list = Object.values(devs).map(d => {
    d.wide = d.look.room === 'producer';
    d.bubbleEl = el('span', { className: 'bubble' });
    d.room = el('button', { type: 'button', onclick: () => choosePerson(d.id) },
      el('span', { className: 'plate' }, el('span', {}, el('b', { textContent: d.nick }), el('small', { textContent: d.title })), d.statusEl = el('span', { className: 'status' })));
    return { id: d.id, look: d.look, wide: d.wide, label: d.room, bubble: d.bubbleEl };
  });
  const vacant = el('button', { type: 'button', className: 'room vacant', onclick: () => edit(null) }, el('span', { className: 'plate' }, el('span', {}, el('b', { textContent: 'Hire a dev' }))));
  $('#rooms').replaceChildren(...list.flatMap(d => [d.bubble, d.label]), vacant);
  stage.setTeam(list, vacant, data.name);
  Object.values(devs).forEach(paint);
  drawPanel();
}

const STATUS = { idle: '', working: 'Working', done: 'Done', error: 'Needs you' };
function paint(d) {
  if (d === devs[picked]) drawButtons(d);
  if (!d.room) return;
  d.room.className = `room ${d.state}${d.wide ? ' wide' : ''}${d.id === picked ? ' picked' : ''}`;
  d.room.setAttribute('aria-pressed', d.id === picked);
  d.statusEl.textContent = STATUS[d.state];
  d.bubbleEl.hidden = !d.bubble;
  d.bubbleEl.textContent = d.bubble;
  stage?.update(d.id, d.state, d.id === picked);
}
function mood(d, state, bubble = '') {
  if (!d) return;
  clearTimeout(d.timer);
  Object.assign(d, { state, bubble });
  if (state === 'done') d.timer = setTimeout(() => mood(d, 'idle'), 12000);
  paint(d);
}
// A handed-off dev works inside the run of whoever briefed them, so stopping them means stopping that run.
const bossOf = d => [...handoffs.values()].find(h => h.dev === d && h.by !== d)?.by;
function drawButtons(d) {
  const boss = d.running ? null : bossOf(d);
  $('#stop').hidden = !d.running && !boss;
  $('#stop').title = boss ? `${d.nick} is working for ${boss.nick}, so this stops both.` : 'Stop';
  $('#send').hidden = !!boss;
  $('#send').title = d.running ? `${d.nick} reads this at the next step.` : 'Send';
}
// The three pages beside the chat.
function setView(name) {
  document.body.classList.toggle('coding', name === 'code');
  document.body.classList.toggle('gitting', name === 'changes');
  for (const [id, v] of [['showStudio', 'studio'], ['showCode', 'code'], ['showChanges', 'changes']]) $(`#${id}`).setAttribute('aria-pressed', name === v);
}
function setPrompt(text) { $('#prompt').value = text; if (devs[picked]) devs[picked].draft = text; fitPrompt(); }
function fitPrompt() { const p = $('#prompt'); p.style.height = 'auto'; p.style.height = `${Math.min(p.scrollHeight + 3, innerHeight * .4)}px`; }
function choosePerson(id) {
  picked = id;
  Object.values(devs).forEach(paint);
  drawPanel();
  $('#prompt').focus();
}

function drawPanel() {
  const d = devs[picked];
  if (!d) return;
  const item = (textContent, onclick, id = '') => el('button', { type: 'button', id, textContent, onclick });
  $('#who').replaceChildren(svg('face', portrait(d.look)), el('div', { className: 'name' }, el('h1', { textContent: d.nick }), el('div', { className: 'under' }, el('p', { textContent: d.title }), ...[Tools.picker(d)].filter(Boolean))),
    item('New chat', () => newChat(d)), el('button', { type: 'button', ariaLabel: 'More for this dev', popoverTargetElement: $('#devMenu'), innerHTML: '<svg viewBox="0 0 20 20" aria-hidden="true"><path class="solid" d="M3 8.500h3v3H3zM8.500 8.500h3v3h-3zM14 8.500h3v3h-3z"/></svg>' }));
  $('#devMenu').replaceChildren(item(`Edit ${d.nick}`, () => edit(d)), item('Old chats', () => pastChats(d)), item(wide() ? 'Make the chat smaller' : 'Make the chat wider', () => sizePanel(wide() ? 0 : Math.round(innerWidth * .68)), 'expand'));
  $('#prompt').placeholder = d.id === 'producer' ? 'What should the team make?' : `Ask ${d.nick} directly`;
  setPrompt(d.draft || '');
  Composer.draw();
  drawButtons(d);
  const log = $('#log');
  if (d.log.length) { log.replaceChildren(); for (const e of d.log) place(log, entry(e, d), e); }
  else log.replaceChildren(el('div', { className: 'empty' }, d.id === 'producer' ? `Tell ${d.nick} what you want, and the work goes to the right devs. Or click anyone to talk to them directly.` : d.id === 'builder' ? `Tell ${d.nick} what you want. ${d.nick} builds it and calls in the others for research and checking.` : d.description,
    ...(EXAMPLES[d.id] || []).map(t => el('button', { type: 'button', textContent: t, onclick: () => { setPrompt(t); $('#prompt').focus(); } }))));
  if (d.live) live(d, d.live);
  if (d.asks?.size) log.append(...[...d.asks.values()].map(q => askCard(d, q)));
  log.scrollTop = log.scrollHeight;
}

// The chat can be dragged wider. 0 means the normal width.
const panelWidth = () => $('#panel').getBoundingClientRect().width || 410;
const wide = () => panelWidth() > 560;
function sizePanel(px, save = true) {
  const w = px && Math.max(340, Math.min(px, innerWidth - 390));
  $('#panel').style.width = w ? `${w}px` : '';
  if (save) localStorage.setItem('studio-panel', w || '');
  if ($('#expand')) $('#expand').textContent = wide() ? 'Make the chat smaller' : 'Make the chat wider';
}
function setUpGrip() {
  const grip = $('#grip');
  grip.onpointerdown = e => { grip.setPointerCapture(e.pointerId); grip.classList.add('on'); document.body.classList.add('dragging'); e.preventDefault(); };
  grip.onpointermove = e => { if (!e.buttons) return drop(); if (grip.classList.contains('on')) sizePanel(innerWidth - e.clientX, false); };
  const drop = grip.onpointerup = grip.onpointercancel = grip.onlostpointercapture = () => { if (!grip.classList.contains('on')) return; grip.classList.remove('on'); document.body.classList.remove('dragging'); sizePanel(panelWidth()); };
  grip.ondblclick = () => sizePanel(0);
  grip.onkeydown = e => { const step = { ArrowLeft: 40, ArrowRight: -40 }[e.key]; if (step) { e.preventDefault(); sizePanel(panelWidth() + step); } };
  const saved = Number(localStorage.getItem('studio-panel'));
  if (saved) sizePanel(saved, false);
  addEventListener('resize', () => { if ($('#panel').style.width) sizePanel(parseFloat($('#panel').style.width), false); });
}

const nodes = new WeakMap(); // log entry -> what is on screen for it
function entry(e, d) {
  let box;
  if (e.kind === 'said') { box = markdown(e.text); box.append(el('div', { className: 'after' }, copyButton(e.text, 'Copy message'), Voice.readButton(e.text))); }
  else if (e.kind === 'did' && (e.cmd || e.file || e.out || e.fresh)) {
    // Closed by default. Opening one shows the command and its output, or the edit.
    box = el('details', { className: `did${e.failed ? ' failed' : ''}` }, el('summary', { textContent: e.text }), ...(e.cmd ? [codeBlock(e.cmd, 'terminal')] : []),
      ...(e.fresh || e.old ? [el('pre', { className: 'diff' }, ...String(e.old || '').split('\n').filter((_l, i, a) => a.length > 1 || a[0]).map(l => el('span', { className: 'minus', textContent: `- ${l}\n` })), ...String(e.fresh || '').split('\n').map(l => el('span', { className: 'plus', textContent: `+ ${l}\n` })))] : []),
      ...(e.out ? [el('pre', {}, el('code', { textContent: e.out }))] : []), ...(e.file ? [el('button', { type: 'button', className: 'mini', textContent: 'Open in Code', onclick: attempt(() => Code.file(e.file)) })] : []));
  } else {
    box = el('div', { className: e.kind, textContent: e.text });
    if (e.pics?.length) box.prepend(el('div', { className: 'pics' }, ...e.pics.map(p => el('img', { src: p, alt: 'Attached picture' }))));
    if (e.kind === 'changes' && e.count) box.append(' ', el('button', { type: 'button', className: 'quiet', textContent: 'Review', onclick: () => Panels.review(e) }), el('button', { type: 'button', className: 'quiet', textContent: 'Undo', onclick: () => Panels.undo(d, e) }));
  }
  nodes.set(e, box);
  return box;
}

// Steps in a row share one line that names the latest. Opening it lists them all.
function place(log, node, e) {
  const before = log.querySelector(':scope > .live, :scope > .askcard'), last = before ? before.previousElementSibling : log.lastElementChild;
  if (e.kind !== 'did') return log.insertBefore(node, before);
  let group = last?.classList.contains('steps') ? last : null;
  if (!group) log.insertBefore(group = el('details', { className: 'steps' }, el('summary')), before);
  group.append(node);
  const n = group.children.length - 1;
  group.firstChild.replaceChildren(el('span', { textContent: e.text }), ...(n > 1 ? [el('small', { textContent: `${n} steps` })] : []));
}
const nearEnd = () => { const log = $('#log'); return log.scrollHeight - log.scrollTop - log.clientHeight < 80; };
const toEnd = () => { const log = $('#log'); log.scrollTop = log.scrollHeight; };
function add(d, kind, text, more) {
  if (!d || !text) return;
  const e = { kind, text, ...more };
  d.log.push(e);
  if (d.log.length > 600) d.log.splice(0, 100);
  if (d !== devs[picked]) return e;
  const log = $('#log'), atEnd = nearEnd();
  log.querySelector('.empty')?.remove();
  place(log, entry(e, d), e);
  if (atEnd || kind === 'me') toEnd();
  return e;
}
// Adds a tool's output to the line that is already on screen.
function output(d, id, text, failed) {
  const e = d?.log.findLast(x => x.id === id);
  if (!e || (!e.cmd && !failed)) return;
  e.out = text.length > 4000 ? `${text.slice(0, 1500)}\n\n[...]\n\n${text.slice(-2400)}` : text; e.failed = failed;
  const was = nodes.get(e);
  if (was?.isConnected) { const open = was.open, now = entry(e, d); now.open = open; was.replaceWith(now); }
}
// Words appear as they are written, then the finished message takes their place.
function live(d, text) {
  d.live = text;
  if (d !== devs[picked]) return;
  cancelAnimationFrame(live.frame);
  live.frame = requestAnimationFrame(() => {
    if (d !== devs[picked]) return;
    const log = $('#log'), atEnd = nearEnd(), was = log.querySelector('.live');
    if (!d.live) return was?.remove();
    const now = markdown(d.live);
    now.classList.add('live');
    was ? was.replaceWith(now) : log.insertBefore(now, log.querySelector('.askcard'));
    if (atEnd) toEnd();
  });
}
function onDelta(project, id, text) {
  const d = worlds[project]?.[id];
  if (!d?.running) return;
  if (!d.live) mood(d, 'working', 'Writing a reply');
  live(d, (d.live || '') + text);
}
function onAsked(project, id, q) {
  const d = worlds[project]?.[id];
  if (!d) return;
  d.asks ||= new Map();
  if (q.gone) { d.asks.delete(q.id); if (d === devs[picked]) drawPanel(); return; }
  d.asks.set(q.id, q);
  mood(d, 'error', 'Needs your answer');
  if (d === devs[picked]) { $('#log').append(askCard(d, q)); toEnd(); }
}

const file = p => String(p || '').split(/[\\/]/).pop() || 'a file';
function describe(name, input = {}) {
  switch (name) {
    case 'Read': return `Reading ${file(input.file_path)}`;
    case 'Write': return `Writing ${file(input.file_path)}`;
    case 'Edit': case 'NotebookEdit': return `Editing ${file(input.file_path || input.notebook_path)}`;
    case 'Bash': case 'PowerShell': return input.description || `Running ${String(input.command || '').slice(0, 60)}`;
    case 'Glob': case 'Grep': return `Searching for ${input.pattern || 'files'}`;
    case 'Skill': return `Using the ${input.skill || ''} skill`;
    case 'WebSearch': return `Looking up ${input.query || ''}`;
    case 'WebFetch': return 'Reading a web page';
    case 'Step': return input.label;
    default: return /^(Todo|Task)/.test(name) ? 'Planning the work' : `Using ${name}`;
  }
}
// What a step can show when it is opened.
function details(b) {
  const i = b.input || {}, cap = t => String(t).slice(0, 4000);
  if (b.name === 'Bash' || b.name === 'PowerShell') return { id: b.id, cmd: String(i.command || '') };
  if (b.name === 'Edit') return { id: b.id, file: i.file_path, old: cap(i.old_string || ''), fresh: cap(i.new_string || '') };
  if (b.name === 'Write') return { id: b.id, file: i.file_path, fresh: cap(i.content || '') };
  return b.name === 'Read' ? { id: b.id, file: i.file_path } : { id: b.id };
}
const textOf = c => typeof c === 'string' ? c : (c || []).filter(b => b.type === 'text' && !/^\s*(agentId:|<usage>)/.test(b.text)).map(b => b.text).join('\n\n');

function endHandoff(id, ok, report) {
  const h = handoffs.get(id);
  if (!h) return;
  handoffs.delete(id);
  const d = h.dev;
  if (!d) return;
  if (d.room) stage?.throwPlane(d.id, h.by.id);
  report = cleanReport(report || '');
  // The dev's last words usually arrived already, as they were said.
  if (!ok || d.log.findLast(e => e.kind === 'said' || e.kind === 'me')?.text.trim() !== report) add(d, ok ? 'said' : 'bad', report);
  else paint(d);
  // The same dev may still be on another job.
  if (d.running || [...handoffs.values()].some(x => x.dev === h.dev)) return;
  mood(d, ok ? 'done' : 'error', ok ? 'All done!' : 'Hit a problem');
}

function onEvent(project, runner, ev) {
  const team = worlds[project] || {}, lead = team[runner];
  if (!lead) return;
  const from = ev.parent_tool_use_id ? handoffs.get(ev.parent_tool_use_id) : null;
  const d = from ? from.dev : ev.parent_tool_use_id ? null : lead; // null: a helper that has no desk here
  if (ev.type === 'system' && ev.subtype === 'init') { lead.session = ev.session_id; lead.commands = ev.slash_commands; lead.ran = ev.model; remember(project); }
  if (ev.type === 'system' && ev.subtype === 'task_notification' && ev.tool_use_id) endHandoff(ev.tool_use_id, ev.status === 'completed', ev.summary);
  if (ev.type === 'assistant' && !ev.parent_tool_use_id) {
    if (ev.message.content.some(b => b.type === 'text')) live(lead, '');
    const u = ev.message.usage;
    if (u) lead.used = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0);
  }
  if (ev.type === 'assistant') for (const b of ev.message.content) {
    if (b.type === 'text' && ev.message.model !== '<synthetic>') { add(d, 'said', b.text); if (d) mood(d, 'working', 'Talking it through'); }
    if (b.type !== 'tool_use') continue;
    if (b.name === 'Agent' || b.name === 'Task') {
      const to = team[b.input.subagent_type], what = b.input.description || 'a task';
      handoffs.set(b.id, { dev: to, by: lead });
      add(d, 'did', `Handed “${what}” to ${to?.nick || b.input.subagent_type || 'a helper'}`);
      mood(d, 'working', to ? `Briefing ${to.nick}` : 'Briefing a helper');
      if (to) { if (to.room) stage?.throwPlane(runner, to.id); add(to, 'me', `From ${lead.nick}: ${b.input.prompt || what}`); mood(to, 'working', what); }
    } else if (d) { if (b.name === 'AskUserQuestion' || b.name === 'ExitPlanMode') continue; const t = describe(b.name, b.input); add(d, 'did', t, details(b)); mood(d, 'working', t); }
  }
  if (ev.type === 'user' && Array.isArray(ev.message.content)) for (const b of ev.message.content) {
    if (b.type !== 'tool_result') continue;
    if (handoffs.has(b.tool_use_id)) {
      const report = textOf(b.content), background = ev.tool_use_result?.status === 'async_launched' || /^Async agent launched/.test(report);
      if (!background) endHandoff(b.tool_use_id, !b.is_error, report);
    } else if (b.is_error && /permission|haven't granted|requires approval/i.test(textOf(b.content))) add(d, 'did', 'Blocked: not allowed at the current access level');
    else output(d, b.tool_use_id, textOf(b.content), !!b.is_error);
  }
  if (ev.type === 'result') {
    lead.result = ev;
    if (ev.is_error) add(lead, 'bad', Tools.explain(lead, ev.result || (ev.errors || []).join('\n')) || 'The run stopped early.');
    else {
      const s = Math.round((ev.duration_ms || 0) / 1000), time = s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
      const cost = ev.turn_cost_usd ?? ev.total_cost_usd, room = Math.max(0, ...Object.values(ev.modelUsage || {}).map(m => m.contextWindow || 0));
      add(lead, 'end', [`Done in ${time}`, Composer.modelName(lead.ran, Tools.of(lead)), cost ? `$${cost.toFixed(2)}` : ''].filter(Boolean).join(', ') + (room && lead.used > room * .6 ? `. This chat\u2019s memory is ${Math.min(100, Math.round(lead.used / room * 100))}% full. A new chat is faster and uses less.` : ''));
    }
  }
}

function onEnded(project, id, { code, stopped, error, changes }) {
  for (const [key, h] of handoffs) if (h.by.id === id && h.by.project === project) {
    handoffs.delete(key);
    if (h.dev && !h.dev.running) mood(h.dev, 'idle');
  }
  const d = worlds[project]?.[id];
  if (!d) return;
  d.running = false;
  if (d.live) { const text = d.live; live(d, ''); if (!d.result) add(d, 'said', text); }
  d.asks?.clear();
  if (d === devs[picked]) document.querySelectorAll('.askcard').forEach(c => c.remove());
  const failed = d.result ? d.result.is_error : code !== 0;
  if (stopped) { add(d, 'end', 'Stopped. Changes made so far are still in the folder.'); mood(d, 'idle'); }
  else if (failed) {
    if (!d.result) add(d, 'bad', Tools.explain(d, error) || `${Tools.name(Tools.of(d))} stopped without a reply.`);
    if (/No conversation found/i.test(error + JSON.stringify(d.result?.errors || ''))) { d.session = null; add(d, 'end', 'The old chat is gone. Send again to start a new one.'); }
    mood(d, 'error', 'Hit a problem');
  } else { mood(d, 'done', 'All done!'); Voice.finished(d); }
  if (changes?.count) add(d, 'changes', `${changes.count} file${changes.count > 1 ? 's' : ''} changed`, changes);
  remember(project);
  if (project === data.project) Panels.badge();
}

async function sendPrompt() {
  const d = devs[picked], text = $('#prompt').value.trim();
  if (Voice.on()) return Voice.stop().then(sendPrompt); // the last words are still on their way
  if (!d || (!d.running && bossOf(d)) || (!text && !d.tray?.length)) return;
  const items = Composer.take(), pics = items.filter(i => i.picture), first = !d.running;
  setPrompt('');
  const sent = add(d, 'me', [text, ...items.filter(i => !i.picture).map(i => `Attached: ${i.name}`)].filter(Boolean).join('\n') || 'Look at this', { pics: pics.map(i => i.thumb) });
  if (first) { d.running = true; d.result = null; mood(d, 'working', 'Reading your message'); }
  try {
    await studio.run({ id: d.id, prompt: text, access: $('#access').value, sessionId: d.session, engine: Tools.of(d), model: d.useModel || Tools.own(d), effort: d.useEffort,
      images: pics.map(i => ({ type: i.url.slice(5, i.url.indexOf(';')), data: i.url.slice(i.url.indexOf(',') + 1) })), attached: items.map(i => i.path) });
  } catch (e) {
    // Nothing was sent, so the message goes back into the box.
    d.log = d.log.filter(x => x !== sent); d.draft = text; d.tray = items;
    if (first) onEnded(d.project, d.id, { code: 1, error: e.message }); else tell(e.message);
    if (d === devs[picked]) drawPanel();
  }
}

// ---- Past chats ----
function shelve(d) { if (d.session && d.log.length) d.past = [{ session: d.session, engine: Tools.of(d), when: Date.now(), title: (d.log.find(e => e.kind === 'me')?.text || 'Chat').slice(0, 90), log: d.log.slice(-60).map(slim) }, ...(d.past || []).filter(p => p.session !== d.session)].slice(0, 8); }
function newChat(d) {
  if (d.running || bossOf(d)) return tell('Stop this dev first.');
  shelve(d); d.log = []; d.session = null; d.sessions = {}; live(d, '');
  if (d.state !== 'working') mood(d, 'idle');
  remember(); drawPanel(); $('#prompt').focus();
}
function pastChats(d) {
  const box = $('#ask'), close = () => box.close();
  box.onclose = null;
  box.replaceChildren(el('h2', { id: 'askText', textContent: `Chats with ${d.nick}` }), ...(d.past?.length ? [el('div', { className: 'picks' }, ...d.past.map(p => el('button', { type: 'button', onclick: () => {
    if (d.running || bossOf(d)) { close(); return tell('Stop this dev first.'); }
    shelve(d); d.past = d.past.filter(x => x.session !== p.session); const tool = p.engine || 'claude'; if (tool !== Tools.of(d)) { d.useEngine = tool; d.useModel = d.useEffort = ''; } d.sessions = {}; d.session = p.session; d.log = p.log; close(); remember(); drawPanel();
  } }, el('span', { textContent: p.title }), el('small', { textContent: new Date(p.when).toLocaleString() }))))] : [el('p', { textContent: 'Older chats appear here after you press New chat.' })]),
  el('div', { className: 'foot' }, el('button', { type: 'button', className: 'quiet', textContent: 'Continue this chat in a terminal', disabled: !d.session || d.running, onclick: attempt(async () => { await studio.terminal(d.session, Tools.of(d)); close(); }) }), el('button', { type: 'button', className: 'main', textContent: 'Close', onclick: close })));
  box.showModal();
}

function edit(d) {
  const isNew = !d, form = $('#editor form');
  let look = isNew ? randomLook() : { ...d.look };
  const field = (label, node, hint, full) => el('label', { className: full ? 'full' : '' }, label, node, ...(hint ? [el('small', { textContent: hint })] : []));
  const nick = el('input', { type: 'text', value: isNew ? '' : d.nick, required: true, maxLength: 30 });
  const title = el('input', { type: 'text', value: isNew ? '' : d.title, required: true, maxLength: 40, placeholder: 'Narrative writer' });
  const about = el('input', { type: 'text', value: isNew ? '' : d.description, required: true, placeholder: 'Use for story, dialogue and quest text.' });
  const prompt = el('textarea', { rows: 8, value: isNew ? '' : d.prompt, required: true, placeholder: 'You are the narrative writer. You own…' });
  const model = el('select', {}, ...[...new Set(['', ...Composer.MODELS.map(m => m[0]), 'opus', 'fable', 'sonnet', 'haiku', isNew ? '' : d.model])].map(m => el('option', { value: m, textContent: !m ? 'Same as Claude Code' : /^[a-z]+$/.test(m) && m !== 'inherit' ? `Newest ${m[0].toUpperCase()}${m.slice(1)}` : Composer.modelName(m) })));
  model.value = isNew ? '' : d.model;
  // Claude Code reads its model from the dev's file. The other tools have their own names for theirs.
  const engine = el('select'), other = el('select'), choices = field('Model', model), otherChoices = field('Model', other), home = look.engine || Tools.base();
  const showModels = async () => {
    const id = engine.value; choices.hidden = id !== 'claude'; otherChoices.hidden = id === 'claude';
    if (id === 'claude') return;
    const fill = list => options(other, [['', `Same as ${Tools.name(id)}`], ...list], (look.engine || Tools.base()) === id ? look.model || (look.engine ? '' : Tools.usual().model) : '');
    fill(Tools.models(id).models);
    if (Tools.models(id).waiting) { const r = await studio.toolModels(id).catch(() => null); if (r && engine.value === id) fill(r.models); }
  };
  options(engine, [...Tools.ready(), ...(Tools.ready().some(t => t.id === home) ? [] : [{ id: home, name: Tools.name(home) }])].map(t => [t.id, t.name]), home);
  engine.onchange = showModels; showModels();
  const tools = el('input', { type: 'text', value: isNew ? '' : d.tools, placeholder: 'All tools' });
  const chosen = new Set(isNew ? [] : d.skills), list = el('div', { id: 'skillList' }), search = el('input', { type: 'search', placeholder: 'Search skills', ariaLabel: 'Search skills' });
  const count = el('span', { className: 'hint' });
  const showSkills = () => {
    const q = search.value.toLowerCase();
    count.textContent = ` ${chosen.size} chosen. Two or three is plenty, each one uses up reading space.`;
    list.replaceChildren(...data.library.filter(s => (s.name + s.about).toLowerCase().includes(q)).sort((a, b) => chosen.has(b.name) - chosen.has(a.name) || (q ? b.name.includes(q) - a.name.includes(q) : 0)).map(s =>
      el('label', {}, el('input', { type: 'checkbox', checked: chosen.has(s.name), onchange: e => { e.target.checked ? chosen.add(s.name) : chosen.delete(s.name); count.textContent = ` ${chosen.size} chosen`; } }), s.name, el('small', { textContent: s.about }))));
  };
  search.oninput = showSkills; showSkills();
  const face = svg('face', portrait(look)), problem = el('span', { className: 'bad' });
  const save = async () => {
    if (!form.reportValidity()) return;
    const id = isNew ? title.value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) : d.id;
    try {
      const next = await studio.saveDev({ isNew, id, description: about.value, prompt: prompt.value, model: model.value, tools: tools.value, skills: [...chosen], look: { ...look, engine: engine.value === Tools.base() && (engine.value === 'claude' || other.value === (Tools.usual().model || '')) ? undefined : engine.value, model: engine.value === 'claude' ? undefined : other.value || undefined, nick: nick.value.trim(), title: title.value.trim() } });
      if (isNew) picked = id;
      $('#editor').close(); if (!isNew && !d.running && engine.value !== Tools.of(d)) Tools.use(d, engine.value);
      setStudio(next);
    } catch (e) { problem.textContent = e.message; }
  };
  const remove = async () => {
    if (!await ask(`Let ${d.nick} go?`, 'Their agent file moves to your computer\u2019s trash.', 'Let go')) return;
    try { const next = await studio.removeDev(d.id); $('#editor').close(); setStudio(next); } catch (e) { problem.textContent = e.message; }
  };
  const hire = id => attempt(async () => { const next = await studio.hireOne(id); $('#editor').close(); if (id !== 'everyone') picked = id; setStudio(next); });
  const ready = isNew && data.templates.length ? [el('div', { className: 'ready' }, el('b', { textContent: 'Ready-made devs' }), el('div', {}, ...data.templates.map(t => el('button', { type: 'button', title: t.about, onclick: hire(t.id) }, `${t.nick}, ${t.title}`)),
    ...(data.templates.length > 2 ? [el('button', { type: 'button', className: 'quiet', textContent: 'Add the full studio', onclick: hire('everyone') })] : [])), el('b', { textContent: 'Or make your own' }))] : [];
  form.replaceChildren(
    el('div', { className: 'top' }, face, el('div', {}, el('h2', { textContent: isNew ? 'Hire a dev' : `Edit ${d.nick}` }),
      el('button', { type: 'button', className: 'quiet', style: 'margin-top:8px', textContent: 'Try another look', onclick: () => { look = { ...randomLook(), room: look.room }; face.innerHTML = portrait(look); } }))),
    ...ready, el('div', { className: 'fields' }, field('Name', nick), field('Role', title), field('When to use them', about, 'The other devs read this to decide who gets a task.', true),
      field('Instructions', prompt, '', true), field('Runs on', engine, 'Used when you talk to them. A task from another dev runs on that dev\u2019s tool.'), choices, otherChoices, field('Tools', tools, 'Leave empty for all. Read, Glob, Grep makes them read-only.'),
      el('div', { className: 'full' }, el('b', { textContent: 'Skills' }), count, el('div', {}, search), list)),
    el('div', { className: 'foot' }, problem, ...(isNew ? [] : [el('button', { type: 'button', className: 'quiet', textContent: 'Let go', onclick: remove })]),
      el('button', { type: 'button', className: 'quiet', textContent: 'Cancel', onclick: () => $('#editor').close() }),
      el('button', { type: 'button', className: 'main', textContent: isNew ? 'Hire' : 'Save', onclick: save })));
  $('#editor').showModal();
}

$('#shut').onclick = () => $('#editor').close();

// Yes-or-no question in the app's own style. Resolves to true only for the yes button.
function ask(title, text, yes) {
  const box = $('#ask');
  return new Promise(done => {
    box.returnValue = '';
    box.onclose = () => done(box.returnValue === 'yes');
    box.replaceChildren(el('h2', { id: 'askText', textContent: title }), el('p', { textContent: text }), el('div', { className: 'foot' },
      el('button', { type: 'button', className: 'quiet', textContent: 'Cancel', onclick: () => box.close() }), el('button', { type: 'button', className: 'main', textContent: yes, onclick: () => box.close('yes') })));
    box.showModal();
  });
}
function tell(text) { $('#notice').textContent = text; $('#notice').hidden = !text; clearTimeout(tell.t); tell.t = setTimeout(() => { $('#notice').hidden = true; }, 7000); }
const attempt = fn => async (...a) => { try { await fn(...a); } catch (e) { tell(e.message); } };
const choose = attempt(async () => { remember(); setStudio(await studio.pick()); });
// Asks for a name and a place, makes the folder, then goes on to the setup screen.
const newProject = attempt(async () => {
  let place = await studio.newPlace();
  const form = $('#editor form'), name = el('input', { type: 'text', placeholder: 'My shop', maxLength: 80, spellcheck: false }), where = el('small', { className: 'path' }), problem = el('span', { className: 'bad', role: 'status' });
  const useGit = el('input', { type: 'checkbox', checked: true });
  const draw = () => { where.textContent = `${place}${place.includes('\\') ? '\\' : '/'}${name.value.trim() || '\u2026'}`; };
  const make = async e => {
    const b = form.querySelector('.foot .main'); problem.textContent = ''; b.disabled = true;
    try { remember(); const r = await studio.newProject(place, name.value, useGit.checked); $('#editor').close(); setStudio(r.studio); if (r.note) tell(r.note); } catch (err) { problem.textContent = err.message; name.focus(); } finally { b.disabled = false; }
  };
  name.oninput = draw; name.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); make(); } };
  $('#editor').onclose = null;
  form.replaceChildren(el('h2', { textContent: 'New project' }), el('label', { className: 'newname' }, 'Name', name),
    el('div', { className: 'toolrow' }, el('span', {}, el('b', { textContent: 'Folder' }), where), el('button', { type: 'button', className: 'quiet', textContent: 'Change', onclick: attempt(async () => { place = await studio.newPlace(place); draw(); }) })),
    el('label', { className: 'tick' }, useGit, 'Keep a history of changes with Git (recommended)'),
    el('div', { className: 'foot' }, problem, el('button', { type: 'button', className: 'quiet', textContent: 'Cancel', onclick: () => $('#editor').close() }), el('button', { type: 'button', className: 'main', textContent: 'Next', onclick: make })));
  draw(); $('#editor').showModal(); name.focus();
});
const openProject = attempt(async path => { remember(); setStudio(await studio.open(path)); });
const goHome = () => openProject(null);

setUpGrip();
studio.onEvent(onEvent);
studio.onEnded(onEnded);
studio.onDelta(onDelta);
studio.onAsked(onAsked);
$('#composer').onsubmit = e => { e.preventDefault(); sendPrompt(); };
$('#prompt').onkeydown = e => { if (Composer.key(e)) return; if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendPrompt(); } };
$('#prompt').oninput = e => { if (devs[picked]) devs[picked].draft = e.target.value; fitPrompt(); warmUp(); };
// Gets the dev ready at the first letters, so the answer starts sooner.
let warmed = '';
function warmUp() {
  const d = devs[picked];
  if (!d || d.running || bossOf(d) || !$('#prompt').value.trim()) return;
  const o = { id: d.id, access: $('#access').value, sessionId: d.session, engine: Tools.of(d), model: d.useModel || Tools.own(d), effort: d.useEffort }, key = JSON.stringify([data.project, o, Math.floor(Date.now() / 180000)]);
  if (key !== warmed) { warmed = key; studio.warm(o).catch(() => {}); }
}
$('#stop').onclick = attempt(() => { const d = devs[picked]; return studio.stop(d.running ? d.id : (bossOf(d) || d).id); });
$('#sign').onclick = attempt(() => studio.openFolder());
$('#projects').onchange = e => openProject(e.target.value);
$('#projects').onfocus = drawSwitcher;
$('#access').onchange = attempt(async () => {
  if (!data.project) return;
  const access = $('#access').value;
  localStorage.setItem(`studio-access:${data.project}`, access);
  await studio.access(access);
  if (access !== 'full' && Object.values(devs).some(d => d.running)) tell('Devs who are working now change over with your next message.');
});
function stopAsking() { $('#access').value = 'full'; $('#access').onchange(); }
addEventListener('beforeunload', () => Object.keys(worlds).forEach(p => remember(p)));
if (stage) document.body.classList.add('three');
$('#folder').onclick = $('#sign').onclick; $('#home').onclick = goHome;
document.querySelectorAll('.menu').forEach(m => m.addEventListener('click', e => { if (e.target.closest('button')) m.hidePopover(); }));
$('#openTools').onclick = $('#aiSetup').onclick = () => Tools.open(); $('#openVoice').onclick = () => Voice.open();
$('#reset').onclick = () => stage?.reset();
attempt(async () => {
  if (document.readyState === 'loading') await new Promise(done => addEventListener('DOMContentLoaded', done, { once: true })); // the files after this one
  await Promise.all([document.fonts.load('800 110px Grandstander'), document.fonts.load('400 15px Atkinson')]); // the 3D sign is painted with it
  await Tools.load().catch(e => console.warn('No tool list:', e.message));
  setStudio(await studio.load());
  if (!Tools.ready().length) { tell('No AI tool was found on this computer. Install Claude Code, Codex or Antigravity, sign in once, then restart this app.'); clearTimeout(tell.t); }
})();
