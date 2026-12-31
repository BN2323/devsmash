const { app, safeStorage, BrowserWindow, Menu, ipcMain, dialog, shell, Notification, clipboard, session } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const agentfile = require('./agentfile');
const git = require('./git');
const map = require('./project');
const { createRunner, DRAWING } = require('./runner');
const { createCode } = require('./code');
const { createEngines, places } = require('./engines');
const { createVoice } = require('./voice');
const { createGitHub, repoOf } = require('./github');
const github = createGitHub();
const { KINDS, STACKS, PEOPLE, SMALL, RULES, person, teamFor } = require('./roster');

const WIN = process.platform === 'win32';
const LIBRARY = path.join(__dirname, 'skills');
const SLUG = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
let win, project = null, projects = [];

// The app was called Dev Studio before 2.4. Anyone who used it keeps their projects, editor and chats.
const before = path.join(app.getPath('appData'), 'Dev Studio');
if (fs.existsSync(path.join(before, 'config.json'))) app.setPath('userData', before);
if (WIN) app.setAppUserModelId('app.devsmash.desktop');

// Apps opened from the dock or desktop miss the shell's PATH, so add the usual install spots.
const env = { ...process.env, CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1' };
const PATH_KEY = Object.keys(env).find(k => k.toUpperCase() === 'PATH') || 'PATH';
env[PATH_KEY] = [env[PATH_KEY], path.join(os.homedir(), '.local', 'bin'),
  ...(WIN ? [path.join(env.APPDATA || '', 'npm')] : ['/opt/homebrew/bin', '/usr/local/bin'])].join(path.delimiter);

// Windows looks in the current folder first, which here is the project. A downloaded project must not be able to stand in for an AI tool.
env.NoDefaultCurrentDirectoryInExePath = '1';
env[PATH_KEY] = [env[PATH_KEY], ...places(env)].join(path.delimiter);

const configFile = () => path.join(app.getPath('userData'), 'config.json');
const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } };
const agentsDir = (dir = project) => path.join(dir, '.claude', 'agents');
const skillsDir = () => path.join(project, '.claude', 'skills');
const studioFile = () => path.join(project, '.claude', 'studio.json');
const listDirs = d => { try { return fs.readdirSync(d).filter(n => fs.existsSync(path.join(d, n, 'SKILL.md'))); } catch { return []; } };

const saveConfig = () => fs.writeFileSync(configFile(), JSON.stringify({ project, projects }, null, 2));
function openProject(dir) {
  if (dir && !fs.existsSync(dir)) throw new Error('That folder has moved or been deleted.');
  project = dir;
  if (dir) projects = [dir, ...projects.filter(p => p !== dir)];
  saveConfig();
}

// Looks at the files to guess what kind of project this is, so setup starts on the right answer.
function guess() {
  // Many projects keep the app one folder down, such as client/ and server/.
  let inner = [];
  try { inner = fs.readdirSync(project, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'node_modules').slice(0, 40).map(d => d.name); } catch { /* unreadable folder */ }
  const places = ['', ...inner], has = f => places.some(d => fs.existsSync(path.join(project, d, f)));
  if (has('pubspec.yaml')) return { kind: 'mobile', stack: 'flutter' };
  if (has('project.godot')) return { kind: 'game', stack: 'godot' };
  if (has('ProjectSettings')) return { kind: 'game', stack: 'unity' };
  const pkgs = places.map(d => readJson(path.join(project, d, 'package.json'), null)).filter(Boolean);
  const deps = Object.assign({}, ...pkgs.flatMap(p => [p.dependencies, p.devDependencies]));
  if (deps.electron) return { kind: 'desktop', stack: 'electron' };
  if (has('src-tauri')) return { kind: 'desktop', stack: 'tauri' };
  if (deps.phaser) return { kind: 'game', stack: 'phaser' };
  if (deps.expo || deps['react-native']) return { kind: 'mobile', stack: 'expo' };
  if (deps.nuxt || deps.vue) return { kind: 'web', stack: 'nuxt' };
  if (deps.next || deps.react) return { kind: 'web', stack: 'react' };
  if (has('index.html') && !pkgs.length) return { kind: 'web', stack: 'html' };
  return { kind: 'web', stack: 'none' };
}

function agentFiles(dir = project) {
  let names = [];
  try { names = fs.readdirSync(agentsDir(dir)).filter(n => n.endsWith('.md')); } catch { /* no team yet */ }
  return names.flatMap(n => {
    const file = path.join(agentsDir(dir), n);
    const parsed = agentfile.parse(fs.readFileSync(file, 'utf8'));
    const id = parsed?.fields.name;
    return id && SLUG.test(id) ? [{ id, file, ...parsed }] : [];
  });
}

// Agent files this app cannot read, so they are reported and not silently missing.
function unreadable() {
  let names = [];
  try { names = fs.readdirSync(agentsDir()).filter(n => n.endsWith('.md')); } catch { return []; }
  const good = new Set(agentFiles().map(a => path.basename(a.file)));
  return names.filter(n => !good.has(n));
}

const asList = v => Array.isArray(v) ? v : v ? String(v).split(',').map(s => s.trim()).filter(Boolean) : [];

function projectKind() {
  const saved = readJson(studioFile(), {}), g = guess(), kind = KINDS[saved.kind] ? saved.kind : g.kind;
  return { kind, stack: STACKS[saved.stack] ? saved.stack : KINDS[kind].stacks.includes(g.stack) ? g.stack : 'none' };
}

function studio() {
  const about = projects.map(p => ({ path: p, name: path.basename(p), missing: !fs.existsSync(p), kind: KINDS[readJson(path.join(p, '.claude', 'studio.json'), {}).kind]?.label || '' }));
  const kinds = Object.entries(KINDS).map(([id, k]) => ({ id, label: k.label, size: k.team.length, small: SMALL.length, stacks: k.stacks.map(s => ({ id: s, label: STACKS[s].label })) }));
  if (!project) return { project: null, projects: about, kinds };
  try { updateSkillLines(); } catch (e) { console.warn('Could not update skills:', e.message); }
  const { looks = {} } = readJson(studioFile(), {});
  const order = Object.keys(PEOPLE);
  const rank = id => order.includes(id) ? order.indexOf(id) : 99;
  const team = agentFiles().map(a => ({
    id: a.id, description: a.fields.description || '', model: a.fields.model || '',
    tools: asList(a.fields.tools).join(', '), skills: asList(a.fields.skills), prompt: a.body, look: looks[a.id] || null,
  })).sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));
  const installed = listDirs(skillsDir());
  const describe = (dir, n) => agentfile.parse(fs.readFileSync(path.join(dir, n, 'SKILL.md'), 'utf8'))?.fields.description || '';
  const library = [...new Set([...listDirs(LIBRARY), ...installed])].sort()
    .map(n => ({ name: n, about: describe(installed.includes(n) ? skillsDir() : LIBRARY, n) }));
  const { kind, stack } = projectKind(), have = new Set(team.map(t => t.id));
  const roles = [...new Set([...SMALL, ...(KINDS[kind] || KINDS.other).team])].filter(id => !have.has(id));
  const templates = roles.map(id => ({ id, nick: PEOPLE[id].nick, title: PEOPLE[id].title, about: PEOPLE[id].description }));
  return { project, name: path.basename(project), team, library, projects: about, kinds, guess: guess(), templates, unreadable: unreadable() };
}

function installSkills(names) {
  for (const n of names) {
    const from = path.join(LIBRARY, n), to = path.join(skillsDir(), n);
    if (SLUG.test(n) && fs.existsSync(from) && !fs.existsSync(to)) fs.cpSync(from, to, { recursive: true });
  }
}

function saveLook(id, look) {
  const data = readJson(studioFile(), {});
  data.looks = { ...data.looks, [id]: look };
  if (!look) delete data.looks[id];
  fs.writeFileSync(studioFile(), JSON.stringify(data, null, 2) + '\n');
}

// The skills field preloads for hand-offs. This line covers a dev you talk to directly.
const skillLine = skills => skills.length ? `\n\nSkills that suit your role: ${skills.join(', ')}. Load one with the Skill tool only when the task needs it.` : '';
const stripSkillLine = body => body.replace(/\n*(Before starting, load these skills if they are not already in your context|Skills that suit your role): .*$/m, '').trim();
// Teams made by older versions loaded every skill for every job. This rewrites only that one line.
function updateSkillLines() {
  for (const a of agentFiles()) {
    const text = fs.readFileSync(a.file, 'utf8'), next = text.replace(/^Before starting, load these skills if they are not already in your context: (.*)\.\s*$/m, (_m, list) => `${skillLine([list]).trim()}\n`);
    if (next !== text) fs.writeFileSync(a.file, next);
  }
}

function hireTeam(kind, stackId, size) {
  if (!KINDS[kind] || !STACKS[stackId]) throw new Error('Choose what you are building first.');
  hire(teamFor(kind, stackId, size), stackId);
  fs.writeFileSync(studioFile(), JSON.stringify({ ...readJson(studioFile(), {}), kind, stack: stackId }, null, 2) + '\n');
}
function hireOne(id) {
  const { kind, stack } = projectKind();
  if (id === 'everyone') return hireTeam(kind, stack, 'full');
  if (!Object.hasOwn(PEOPLE, id)) throw new Error('There is no ready-made dev with that name.');
  hire([person(id, kind, stack)], stack);
}
function hire(team, stackId) {
  const stack = STACKS[stackId];
  fs.mkdirSync(agentsDir(), { recursive: true });
  const existing = agentFiles().map(a => a.id);
  for (const t of team) {
    if (existing.includes(t.id)) continue;
    const body = [t.prompt, stack.note, RULES.trim()].filter(Boolean).join('\n\n') + skillLine(t.skills);
    fs.writeFileSync(path.join(agentsDir(), `${t.id}.md`),
      agentfile.update('', { name: t.id, description: t.description, tools: t.tools, model: t.model, skills: t.skills }, body), { flag: 'wx' });
    saveLook(t.id, { ...t.look, room: t.room, nick: t.nick, title: t.title });
  }
  const family = stack.prefix ? listDirs(LIBRARY).filter(n => n.startsWith(stack.prefix)) : [];
  installSkills([...new Set([...team.flatMap(t => t.skills), ...stack.install, ...family])]);
}

function saveDev(d) {
  if (!SLUG.test(d.id)) throw new Error('That name needs at least one English letter or number.');
  fs.mkdirSync(agentsDir(), { recursive: true });
  const old = agentFiles().find(a => a.id === d.id);
  if (d.isNew && old) throw new Error(`There is already a dev called ${d.id}. Pick another role name.`);
  const file = old ? old.file : path.join(agentsDir(), `${d.id}.md`);
  const skills = d.skills.filter(s => SLUG.test(s));
  const oneLine = s => String(s || '').replace(/[\r\n]+/g, ' ').trim();
  const patch = { name: d.id, description: oneLine(d.description), model: oneLine(d.model), tools: oneLine(d.tools), skills };
  installSkills(skills);
  fs.writeFileSync(file, agentfile.update(old ? fs.readFileSync(file, 'utf8') : '', patch, stripSkillLine(d.prompt) + skillLine(skills)));
  saveLook(d.id, d.look);
  runner.refresh(project, d.id);
}

const send = (...a) => win && !win.isDestroyed() && win.webContents.send(...a);

const engines = createEngines({ env, work: app.getPath('userData'), lock: safeStorage, progress: done => send('toolProgress', done) });
const voice = createVoice({ work: app.getPath('userData'), progress: done => send('voiceProgress', done) });
const runner = createRunner({
  engines,
  env, work: app.getPath('userData'), send,
  settings: path.join(__dirname, 'claude-settings.json'), // turns off Claude's name in commits and pull requests
  findAgent: (dir, id) => agentFiles(dir).find(a => a.id === id),
  onDone: (dir, id, what) => {
    if (win && !win.isDestroyed() && !win.isFocused() && Notification.isSupported())
      new Notification({ title: path.basename(dir), body: `${readJson(path.join(dir, '.claude', 'studio.json'), {}).looks?.[id]?.nick || id} ${what}` }).show();
  },
});
const { running, runKey, stop } = runner;
const code = createCode({ env: process.env, work: app.getPath('userData'), progress: done => send('codeProgress', done) });

// Draws the "how it works" diagram with a read-only run that has no command or edit tools.
const diagramFile = dir => path.join(dir, '.claude', 'studio-diagram.json');
function drawDiagram() {
  const dir = project, key = runKey(dir, DRAWING);
  if (!engines.list()[0].found) throw new Error('Drawing the diagram needs Claude Code, which was not found on this computer.');
  if (running.has(key)) throw new Error('The diagram is already being drawn.');
  const child = runner.start(['-p', '--model', 'sonnet', '--tools', 'Read,Glob,Grep', '--strict-mcp-config', '--no-session-persistence', '--output-format', 'json'], dir);
  const job = { child };
  running.set(key, job);
  return new Promise((resolve, reject) => {
    let out = '', errors = '';
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', c => { out += c; });
    child.stderr.on('data', c => { errors = (errors + c).slice(-2000); });
    child.on('error', reject);
    child.on('close', () => {
      if (job.stopped) return reject(new Error('Stopped drawing.'));
      try {
        let r; try { r = JSON.parse(out); } catch { throw new Error(errors.trim() || 'Claude Code stopped without a reply.'); }
        if (Array.isArray(r)) r = r.findLast(x => x.type === 'result');
        if (!r || r.is_error) throw new Error(r?.result || 'The diagram could not be drawn.');
        const diagram = { ...map.readDiagram(r.result || ''), drawn: new Date().toISOString(), cost: r.total_cost_usd || 0 };
        fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
        fs.writeFileSync(diagramFile(dir), JSON.stringify(diagram, null, 2) + '\n');
        resolve(diagram);
      } catch (e) { reject(e); }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(map.PROMPT);
  }).finally(() => running.delete(key));
}
const busy = dir => [...running.keys()].some(k => k.startsWith(`${dir}\0`) && !k.endsWith(DRAWING));
const whenFree = fn => (...a) => { if (busy(project)) throw new Error('Wait for the devs to finish, or stop them first.'); return fn(...a); };

const handle = (name, fn) => ipcMain.handle(name, async (_e, ...a) => {
  try { return { ok: await fn(...a) }; } catch (e) { return { error: e.message }; }
});

handle('studio', studio);
handle('pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose a project folder, or make a new one', properties: ['openDirectory', 'createDirectory'] });
  if (!r.canceled) openProject(r.filePaths[0]);
  return studio();
});
const newPlace = () => { const near = projects.map(p => path.dirname(p)).find(p => fs.existsSync(p)); return near || app.getPath('documents'); };
handle('newPlace', async from => {
  if (!from) return newPlace();
  const r = await dialog.showOpenDialog(win, { title: 'Where should the project go?', defaultPath: from, buttonLabel: 'Choose', properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? from : r.filePaths[0];
});
handle('newProject', async (parent, name, useGit) => {
  const dir = map.newFolder(parent, name);
  let note = '';
  if (useGit) await git.init(dir).catch(e => { note = `The project was made, but Git could not be started: ${e.message}`; });
  openProject(dir);
  return { studio: await studio(), note };
});
handle('open', dir => {
  if (dir && !projects.includes(dir)) throw new Error('That project is not in your list.');
  openProject(dir || null);
  return studio();
});
handle('forget', dir => {
  if ([...running.keys()].some(k => k.startsWith(`${dir}\0`))) throw new Error('Stop the devs in that project first.');
  projects = projects.filter(p => p !== dir);
  if (project === dir) project = null;
  saveConfig();
  return studio();
});
const settled = async dir => { try { await git.keepLocal(dir); } catch (e) { console.warn('Could not keep dev files local:', e.message); } return studio(); };
handle('hireTeam', (kind, stack, size) => { hireTeam(kind, stack, size); return settled(project); });
handle('hireOne', id => { hireOne(id); return settled(project); });
handle('saveDev', d => { saveDev(d); return settled(project); });
handle('removeDev', async id => {
  if (running.has(runKey(project, id))) throw new Error('Stop this dev before letting them go.');
  const a = agentFiles().find(x => x.id === id);
  if (a) { await shell.trashItem(a.file); saveLook(id, null); }
  return studio();
});
handle('run', o => runner.run(project, o));
handle('warm', o => runner.warm(project, o));
handle('answer', (dir, dev, id, a) => runner.answer(dir, dev, id, a));
handle('access', access => runner.setAccess(project, access));
handle('attach', (name, data) => runner.attach(name, data));
handle('openLink', url => { if (!/^https?:$/.test(new URL(url).protocol)) throw new Error('Only web links can be opened.'); return shell.openExternal(url); });
function terminal(go) {
  const child = WIN ? spawn(`start "DevSmash" cmd /k ${go.startsWith('"') ? `"${go}"` : go}`, { cwd: home(), env, shell: true, detached: true, stdio: 'ignore' })
    : process.platform === 'darwin' ? spawn('open', ['-a', 'Terminal', home()], { detached: true, stdio: 'ignore' })
    : spawn('x-terminal-emulator', go ? ['-e', 'sh', '-c', go] : [], { cwd: home(), env, detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
}
handle('terminal', (session, engine) => terminal(/^[\w-]{8,80}$/.test(session || '') ? engines.typed(engine || 'claude', session) : ''));
handle('toolSignIn', id => terminal(engines.typed(id)));
handle('tools', () => ({ list: engines.list(), keys: engines.savedKeys() }));
handle('toolModels', (id, fresh) => engines.models(id, fresh));
handle('toolState', id => engines.state(id));
handle('toolKey', (id, value) => engines.setKey(id, value));
handle('toolAdd', (name, command) => engines.addTool(name, command));
handle('toolRemove', id => { if (running.size) throw new Error('Wait for the devs to finish first.'); engines.removeTool(id); });
handle('toolGet', () => engines.getOpenCode());
handle('voiceState', model => voice.state(model));
handle('voiceSetUp', model => voice.setUp(model));
handle('voiceStart', model => voice.start(model));
handle('voiceHear', (sound, how) => voice.hear(sound, how));
handle('codeState', () => ({ ready: code.ready(), vscode: code.hasVsCode() }));
handle('codeSuggest', async () => code.suggest((await map.files(project)).files));
handle('codeAdd', ids => code.add(ids));
handle('codeOutside', () => { code.outside(project); });
handle('codeOpen', () => code.open(project));
handle('codeTell', async what => code.tell(project, what.file ? { ...what, file: await findFile(project, String(what.file)) } : what));
// Devs often write only the end of a path, such as Login.js. If one project file fits, that is the one.
async function findFile(dir, name) {
  if (fs.existsSync(path.resolve(dir, name))) return name;
  const end = name.replace(/\\/g, '/').replace(/^(\.?\/)+/, '').toLowerCase(), fit = (await map.files(dir).catch(() => ({ files: [] }))).files.filter(f => `/${f.toLowerCase()}`.endsWith(`/${end}`));
  if (fit.length > 1) throw new Error(`There are ${fit.length} files with that name: ${fit.slice(0, 5).join(', ')}${fit.length > 5 ? ' and more' : ''}. Open the right one from the file list in Code.`);
  return fit[0] || name;
}
handle('codeMine', () => code.mine());
handle('codeBring', (ids, settings) => code.bring(ids, settings));
handle('stop', id => stop(runKey(project, id)));
handle('openFolder', () => shell.openPath(project));
handle('showFile', file => {
  const full = path.resolve(project, file);
  if (!full.startsWith(path.resolve(project) + path.sep)) throw new Error('That file is outside the project.');
  if (!fs.existsSync(full)) throw new Error('That file is not there any more.');
  shell.showItemInFolder(full);
});
handle('copy', text => clipboard.writeText(String(text)));
handle('files', () => map.files(project));
handle('diagram', () => readJson(diagramFile(project), null));
handle('drawDiagram', drawDiagram);
handle('stopDiagram', () => stop(runKey(project, DRAWING)));
handle('mermaid', () => map.mermaid(readJson(diagramFile(project), { nodes: [], edges: [] })));
handle('git', () => git.status(project));
handle('gitDiff', (from, to, file) => git.diff(project, from, to, file));
handle('changedFiles', (from, to) => git.changedFiles(project, from, to));
handle('gitInit', () => git.init(project));
handle('gitCommit', (files, message, body) => git.commit(project, files, message, body));
handle('gitHistory', skip => git.history(project, skip));
handle('gitFetch', () => git.fetch(project));
handle('gitUndoCommit', whenFree(() => git.undoCommit(project)));
handle('gitRevert', whenFree(hash => git.revert(project, hash)));
handle('gitDiscard', whenFree(files => git.discard(project, files, f => shell.trashItem(f))));
handle('gitMerge', whenFree(name => git.merge(project, name)));
const home = () => project || app.getPath('home');
handle('hub', () => github.overview(project));
handle('hubAccount', () => github.account(home()));
handle('hubSignIn', token => github.signIn(home(), token));
handle('hubPull', n => github.details(project, n));
handle('hubCreate', o => github.create(project, o));
handle('hubMerge', (n, sha, method) => github.merge(project, n, sha, method));
handle('hubComment', (n, body) => github.comment(project, n, body));
handle('hubCheckout', whenFree(n => github.checkout(project, n)));
handle('hubPublish', async (name, isPrivate) => { await github.publish(project, name, isPrivate); await git.push(project); });
handle('hubRepos', () => github.repos());
handle('hubClone', async name => {
  const url = `https://github.com/${name}.git`;
  if (repoOf(url) !== name) throw new Error('That repository name is not valid.');
  const r = await dialog.showOpenDialog(win, { title: `Where should ${name.split('/')[1]} go?`, buttonLabel: 'Clone here', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled) return null;
  const into = path.join(r.filePaths[0], name.split('/')[1]);
  await git.clone(url, into);
  openProject(into);
  return studio();
});
handle('gitSwitch', whenFree((name, create) => git.switchTo(project, name, create)));
handle('gitUntrack', whenFree(what => git.untrack(project, what)));
handle('gitConnect', url => git.connect(project, url));
handle('gitPush', () => git.push(project));
handle('gitPull', whenFree(() => git.pull(project)));
handle('undo', whenFree((before, after, force) => git.undo(project, before, after, force, f => shell.trashItem(f))));
handle('version', () => engines.version());

// Two copies would overwrite each other's project list.
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  // The standard menu's shortcuts would close or reload the app while you type in the editor.
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }]) : null);
  runner.tidy();
  const saved = readJson(configFile(), {});
  projects = Array.isArray(saved.projects) ? saved.projects.filter(p => typeof p === 'string') : [];
  if (saved.project && fs.existsSync(saved.project)) project = saved.project;
  win = new BrowserWindow({
    width: 1440, height: 880, minWidth: 900, minHeight: 600, title: 'DevSmash', icon: path.join(__dirname, 'src', 'icon.png'), backgroundColor: '#15233b', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, webviewTag: true },
  });
  // The only page allowed inside the window is our own VS Code, with no access to the app itself.
  win.webContents.on('will-attach-webview', (e, prefs, params) => {
    delete prefs.preload;
    Object.assign(prefs, { nodeIntegration: false, contextIsolation: true, sandbox: true });
    if (!code.allowed(params.src) || params.partition !== 'persist:vscode') e.preventDefault();
  });
  win.webContents.on('did-attach-webview', (_e, page) => {
    page.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    page.on('will-navigate', e => { if (!code.allowed(e.url)) e.preventDefault(); });
  });
  const fine = p => /^clipboard-(read|sanitized-write)$/.test(p), guest = session.fromPartition('persist:vscode');
  guest.setPermissionRequestHandler((_w, p, done) => done(fine(p)));
  guest.setPermissionCheckHandler((_w, p) => fine(p));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('close', e => {
    if (!running.size) return;
    const pick = dialog.showMessageBoxSync(win, { type: 'warning', message: 'Devs are still working.', detail: 'Closing stops them. Changes made so far stay in the folder.', buttons: ['Stop them and close', 'Keep working'], defaultId: 1, cancelId: 1 });
    if (pick === 1) e.preventDefault();
  });
  win.loadFile('src/index.html');
});
app.on('before-quit', () => { runner.stopAll(); voice.stop(); code.stop(); });
app.on('window-all-closed', () => app.quit());
