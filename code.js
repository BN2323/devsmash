// Shows a full code editor inside the app. It is VSCodium, the open-source (MIT) build of VS Code, so nobody needs VS Code installed.
// Microsoft's own server part may not be shipped with other people's apps, which is why it is not used.
const { spawn, spawnSync, execFile } = require('child_process');
const { randomBytes, createHash } = require('crypto');
const { pipeline } = require('stream/promises');
const { pathToFileURL } = require('url');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');

const WIN = process.platform === 'win32';
const HOST = '127.0.0.1';
const NEEDS = 0.6e9;
// One fixed version, checked against these fingerprints after the download. To update: change both from the VSCodium release page.
const VERSION = '1.143.17232';
const SHA256 = {
  'win32-x64': '391348e8fcecce9a6a14907d9663d5d0a67726abb2a001a71aaabe2616613489',
  'darwin-arm64': '2a33e8d5c39cad9a1f6c81a56c908367a60738f08ff72304ff42b62652c41b01',
  'darwin-x64': '414a4d2ec2abd60d9a2704d0dd205c256e13ece2f162a3889b914e4a92fb2184',
  'linux-x64': '0d1e00fa4e3564617aba798a88395d9a5fb507d771d711e0454bb1065a030f7c',
  'linux-arm64': '5ad0ccbda2010e99dbb8306fbabfcfd91c80a56ad579ad7903f6635b95d0615f',
};
const build = (platform = process.platform, arch = process.arch) => {
  const name = platform === 'win32' ? 'win32-x64' : `${platform}-${arch}`; // Windows on ARM runs the x64 build
  if (!SHA256[name]) throw new Error('The code editor is not available for this kind of computer.');
  return { name, sha256: SHA256[name], url: `https://github.com/VSCodium/vscodium/releases/download/${VERSION}/vscodium-reh-web-${name}-${VERSION}.tar.gz` };
};
const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } };
const MINE = path.join(os.homedir(), '.vscode', 'extensions');
const BIG = /^(redhat\.java|vscjava|dart-code|swiftlang|llvm-|google\.|atlassian|anthropic)/i; // large, so not ticked at first
// Microsoft's own extensions are licensed for its VS Code only.
const SKIP = /^(ms-|visualstudiotoolsforunity|github\.|dev-studio\.)/i;

// Free helpers from the editor's own store (Open VSX), by file ending.
const HELPERS = [
  ['Python', /\.py$/i, ['ms-python.python', 'detachhead.basedpyright']], ['C and C++', /\.(c|cc|cpp|cxx|hpp)$/i, ['llvm-vs-code-extensions.vscode-clangd']],
  ['C#', /\.cs$/i, ['muhammad-sammy.csharp']], ['Java', /\.java$/i, ['redhat.java']], ['Go', /\.go$/i, ['golang.go']], ['Rust', /\.rs$/i, ['rust-lang.rust-analyzer']],
  ['PHP', /\.php$/i, ['bmewburn.vscode-intelephense-client']], ['Ruby', /\.rb$/i, ['Shopify.ruby-lsp']], ['Flutter and Dart', /\.dart$/i, ['Dart-Code.dart-code', 'Dart-Code.flutter']],
  ['Kotlin', /\.kt$/i, ['fwcd.kotlin']], ['Luau', /\.luau$/i, ['JohnnyMorganz.luau-lsp']], ['Vue', /\.vue$/i, ['Vue.volar']], ['Svelte', /\.svelte$/i, ['svelte.svelte-vscode']], ['Prisma', /\.prisma$/i, ['Prisma.prisma']],
];
// What a project would gain from. Unity needs Microsoft's own tools, so it is sent to VS Code instead.
function helpersFor(all, have = []) {
  const files = all.filter(f => !/^\.|(^|\/)(node_modules|vendor|venv|dist|build)\//.test(f)); // the project's own code, not the dev team's
  const got = new Set(have.map(i => i.toLowerCase())), unity = files.includes('ProjectSettings/ProjectVersion.txt');
  const list = HELPERS.map(([name, ending, ids]) => ({ name, count: files.filter(f => ending.test(f)).length, ids: ids.filter(i => !got.has(i.toLowerCase())) }))
    .filter(h => h.count && h.ids.length && !(unity && h.name === 'C#')).sort((a, b) => b.count - a.count).slice(0, 3);
  return { unity, list };
}
// The normal VS Code, if this computer has it.
function findVsCode(env = process.env) {
  const places = WIN ? [env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'Code.exe'), env.ProgramFiles && path.join(env.ProgramFiles, 'Microsoft VS Code', 'Code.exe')]
    : [...(process.platform === 'darwin' ? ['', os.homedir()].map(h => path.join(h || '/', 'Applications', 'Visual Studio Code.app', 'Contents', 'Resources', 'app', 'bin', 'code')) : []), ...(env.PATH || '').split(path.delimiter).filter(Boolean).map(p => path.join(p, 'code'))];
  return places.find(p => p && fs.existsSync(p)) || null;
}

// "C:\a b" becomes "/c:/a b", which is how VS Code names folders in its address.
const urlPath = dir => decodeURIComponent(pathToFileURL(dir).pathname).replace(/^\/([A-Z]):/, (_m, d) => `/${d.toLowerCase()}:`);

// Adds one entry to the list VS Code keeps of its installed extensions.
function register(dir, entry) {
  const file = path.join(dir, 'extensions.json'), id = entry.identifier.id.toLowerCase();
  const list = readJson(file, []).filter(e => e.identifier?.id.toLowerCase() !== id);
  fs.writeFileSync(file, JSON.stringify([...list, { ...entry, location: { $mid: 1, path: urlPath(path.join(dir, entry.relativeLocation)), scheme: 'file' } }]));
}

function createCode({ env, work, progress = () => {} }) {
  const home = path.join(work, 'vscode'), data = path.join(home, 'server'), extensions = path.join(data, 'extensions');
  const inbox = path.join(home, 'inbox.json'), now = path.join(home, 'now.json'), token = path.join(home, 'token'), saved = path.join(home, 'port.json');
  let child = null, port = 0, starting = null, errors = '';

  const editor = path.join(home, `editor-${VERSION}`), main = path.join(editor, 'out', 'server-main.js');
  const ready = () => fs.existsSync(main);
  async function install() {
    const b = build(), file = path.join(home, 'download.tar.gz'), staging = `${editor}.part`;
    fs.mkdirSync(home, { recursive: true });
    const { bavail, bsize } = fs.statfsSync(home), left = bavail * bsize;
    if (left < NEEDS) throw new Error(`Your disk is almost full. The code editor needs about 0.6 GB free here and there is ${(left / 1e9).toFixed(1)} GB. Free some space, then try again.`);
    try {
      const res = await fetch(b.url).catch(() => null);
      if (!res?.ok) throw new Error('The code editor could not be downloaded. Check your internet connection, then try again.');
      const total = Number(res.headers.get('content-length')) || 0, hash = createHash('sha256'), out = fs.createWriteStream(file);
      let got = 0, shown = -1;
      try {
        await pipeline(res.body, async function* (chunks) {
          for await (const c of chunks) {
            hash.update(c); got += c.length;
            const now = total ? Math.floor(got / total * 100) : 0;
            if (now !== shown) progress(shown = now);
            yield c;
          }
        }, out);
      } catch { throw new Error('The download stopped part of the way. Check your internet connection, then try again.'); }
      if (hash.digest('hex') !== b.sha256) throw new Error('The download was damaged, so it was deleted. Try again.');
      progress(100);
      fs.rmSync(staging, { recursive: true, force: true });
      fs.mkdirSync(staging);
      await new Promise((done, fail) => execFile(WIN ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar', ['-xzf', file, '-C', staging], { windowsHide: true },
        e => e ? fail(new Error('The code editor could not be unpacked. Check that your disk has space, then try again.')) : done()));
      const inner = fs.existsSync(path.join(staging, 'out')) ? staging : path.join(staging, fs.readdirSync(staging)[0]);
      fs.renameSync(inner, editor);
    } finally { fs.rmSync(file, { force: true }); fs.rmSync(staging, { recursive: true, force: true }); }
    // Editors from older versions of this app are no longer needed.
    for (const n of fs.readdirSync(home)) if (n === 'cli' || (n.startsWith('editor-') && path.join(home, n) !== editor)) fs.rm(path.join(home, n), { recursive: true, force: true }, () => {});
  }
  const free = p => new Promise(done => { const s = net.createServer().once('error', () => done(0)); s.listen(p, HOST, () => { const got = s.address().port; s.close(() => done(got)); }); });
  const ask = url => new Promise(done => {
    const r = http.get(url, res => { let t = ''; res.on('data', c => { t += c; }); res.on('end', () => done({ status: res.statusCode, text: t })); });
    r.on('error', () => done(null));
    r.setTimeout(5000, () => { r.destroy(); done(null); });
  });
  const address = folder => `http://${HOST}:${port}/?tkn=${fs.readFileSync(token, 'utf8')}${folder ? `&folder=${encodeURIComponent(urlPath(folder))}` : ''}`;

  function addBridge() {
    const from = path.join(__dirname, 'bridge'), { version } = readJson(path.join(from, 'package.json'), {}), name = `dev-studio.bridge-${version}`;
    fs.mkdirSync(extensions, { recursive: true });
    fs.cpSync(from, path.join(extensions, name), { recursive: true });
    register(extensions, { identifier: { id: 'dev-studio.bridge' }, version, relativeLocation: name, metadata: { installedTimestamp: Date.now(), pinned: true, source: 'vsix' } });
  }

  // The chat beside the editor is the studio's own, so VS Code's AI panel starts switched off. Your settings win.
  const machine = path.join(data, 'data', 'Machine', 'settings.json');
  function writeSettings(mine) {
    const own = '\n  "chat.disableAIFeatures": true,\n  "workbench.secondarySideBar.defaultVisibility": "hidden",\n  "workbench.startupEditor": "none"';
    const rest = /^\uFEFF?\s*(?:\/\/[^\n]*\s*)*\{([\s\S]*)$/.exec(mine || '')?.[1] || '\n}\n';
    fs.mkdirSync(path.dirname(machine), { recursive: true });
    fs.writeFileSync(machine, `{${own}${/^\s*\}\s*$/.test(rest) ? '' : ','}${rest}`);
  }

  async function begin() {
    if (!ready()) await install();
    addBridge();
    if (!fs.existsSync(machine)) writeSettings();
    if (!fs.existsSync(token)) fs.writeFileSync(token, randomBytes(24).toString('hex'), { mode: 0o600 });
    // The same port each time, because VS Code keeps its layout and settings under its address.
    port = await free(readJson(saved, {}).port || 0) || await free(0);
    fs.writeFileSync(saved, JSON.stringify({ port }));
    errors = '';
    const me = child = spawn(path.join(editor, WIN ? 'node.exe' : 'node'), [main, '--host', HOST, '--port', String(port), '--connection-token-file', token, '--server-data-dir', data, '--extensions-dir', extensions, '--telemetry-level', 'off', '--accept-server-license-terms'],
      { env: { ...env, DEV_STUDIO_INBOX: inbox, DEV_STUDIO_NOW: now }, windowsHide: true, detached: !WIN, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const s of [me.stdout, me.stderr]) s.on('data', c => { errors = (errors + c).slice(-1500); });
    me.on('error', e => { errors = e.message; if (child === me) child = null; });
    me.on('close', () => { if (child === me) child = null; });
    for (const end = Date.now() + 60 * 1000; Date.now() < end;) {
      if (child !== me) throw new Error(`The code editor stopped. ${errors.trim().split('\n').pop()}`);
      const r = await ask(address());
      if (r && (r.status === 302 || (r.status === 200 && /workbench/i.test(r.text)))) return;
      await new Promise(done => setTimeout(done, 250));
    }
    stop();
    throw new Error('The code editor took too long to start. Try again.');
  }
  async function open(folder) {
    if (!child || starting) await (starting ||= begin().finally(() => { starting = null; }));
    return address(folder);
  }
  function stop() {
    const c = child;
    child = null;
    if (!c?.pid || c.exitCode !== null) return;
    if (WIN) spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F']);
    else try { process.kill(-c.pid, 'SIGTERM'); } catch { /* already gone */ }
  }

  function tell(folder, { file, line, command }) {
    if (file) {
      const full = path.resolve(folder, String(file)), rel = path.relative(path.resolve(folder), full);
      if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('That file is outside the project.');
      if (!fs.existsSync(full)) throw new Error('That file is not there any more.');
    }
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(inbox, JSON.stringify({ id: Date.now(), folder, file, line, command }));
  }

  // Extensions from the normal VS Code. They are copied, so nothing done here can harm the originals.
  function mine() {
    const have = new Set(readJson(path.join(extensions, 'extensions.json'), []).map(e => e.identifier?.id.toLowerCase()));
    return readJson(path.join(MINE, 'extensions.json'), []).filter(e => e.identifier?.id && e.relativeLocation && !SKIP.test(e.identifier.id) && fs.existsSync(path.join(MINE, e.relativeLocation)))
      .map(e => ({ id: e.identifier.id, name: names(e), big: BIG.test(e.identifier.id), have: have.has(e.identifier.id.toLowerCase()) })).sort((a, b) => a.name.localeCompare(b.name));
  }
  const names = e => { const n = readJson(path.join(MINE, e.relativeLocation, 'package.json'), {}).displayName; return n && !n.startsWith('%') ? n : e.identifier.id; };
  async function bring(ids, settings) {
    fs.mkdirSync(extensions, { recursive: true });
    for (const e of readJson(path.join(MINE, 'extensions.json'), [])) {
      if (!ids.includes(e.identifier?.id) || path.basename(e.relativeLocation) !== e.relativeLocation) continue;
      await fs.promises.cp(path.join(MINE, e.relativeLocation), path.join(extensions, e.relativeLocation), { recursive: true });
      register(extensions, { identifier: e.identifier, version: e.version, relativeLocation: e.relativeLocation, metadata: e.metadata });
    }
    const from = path.join(WIN ? env.APPDATA || '' : process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support') : path.join(os.homedir(), '.config'), 'Code', 'User', 'settings.json');
    if (settings && fs.existsSync(from)) writeSettings(fs.readFileSync(from, 'utf8'));
    stop(); // read again at the next start
  }
  const suggest = files => helpersFor(files, readJson(path.join(extensions, 'extensions.json'), []).map(e => e.identifier?.id || ''));
  // Installs from the editor's own store, with the editor's own installer.
  async function add(ids) {
    const known = HELPERS.flatMap(h => h[2]), wanted = ids.filter(i => known.includes(i));
    if (!wanted.length) return;
    const disk = await fs.promises.statfs(home);
    if (disk.bavail * disk.bsize < 0.35 * 2 ** 30) throw new Error('Your disk is almost full. Free up about 0.4 GB, then try again.');
    await new Promise((done, fail) => {
      let said = '';
      const p = spawn(path.join(editor, WIN ? 'node.exe' : 'node'), [main, '--server-data-dir', data, '--extensions-dir', extensions, '--accept-server-license-terms', ...wanted.flatMap(i => ['--install-extension', i])], { env, windowsHide: true, timeout: 5 * 60 * 1000 });
      for (const s of [p.stdout, p.stderr]) s.on('data', c => { said = (said + c).slice(-3000); });
      p.on('error', fail);
      p.on('close', status => {
        const have = new Set(readJson(path.join(extensions, 'extensions.json'), []).map(e => e.identifier?.id.toLowerCase())), missing = wanted.filter(i => !have.has(i.toLowerCase()));
        if (!missing.length) return done();
        console.warn('Extensions not added:', status, said);
        fail(new Error(`Could not add ${missing.join(' and ')}. Check your internet connection and try again.`));
      });
    });
    stop(); // read again at the next start
  }
  // Opens the project in the normal VS Code, at the file being looked at here.
  function outside(folder) {
    const app = findVsCode(env), at = readJson(now, {});
    if (!app) throw new Error('VS Code was not found on this computer.');
    const file = at.folder && path.relative(at.folder, folder) === '' && at.file && fs.existsSync(at.file) ? ['--goto', `${at.file}:${at.line || 1}`] : [];
    const p = spawn(app, [folder, ...file], { env, detached: true, stdio: 'ignore' });
    p.on('error', e => console.warn('VS Code did not open:', e.message));
    p.unref();
    return [folder, ...file];
  }
  return { open, stop, tell, mine, bring, suggest, add, outside, hasVsCode: () => !!findVsCode(env), allowed: url => !!port && url.startsWith(`http://${HOST}:${port}/`), ready };
}
module.exports = { createCode, urlPath, build, helpersFor };
