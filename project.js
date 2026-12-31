// The project map: the list of files, and the "how it works" diagram a dev draws.
const fs = require('fs');
const path = require('path');
const git = require('./git');

const SKIP = new Set(['.git', 'node_modules', 'dist', 'build', 'out', 'target', 'bin', 'obj', 'Library', '.next', '.nuxt', '.output', '.godot', '.venv', '__pycache__', '.dart_tool', '.expo']);
const MOST = 5000;
const KINDS = ['screen', 'logic', 'server', 'data', 'outside', 'other'];

function walk(dir) {
  const out = [], queue = [''];
  while (queue.length && out.length < MOST) {
    const at = queue.shift();
    let items = [];
    try { items = fs.readdirSync(path.join(dir, at), { withFileTypes: true }); } catch { continue; }
    for (const i of items) {
      const rel = at ? `${at}/${i.name}` : i.name;
      if (i.isDirectory()) { if (!SKIP.has(i.name)) queue.push(rel); } else if (i.isFile()) out.push(rel);
    }
  }
  return out;
}
async function files(dir) {
  const all = await git.isRepo(dir) ? [...new Set(await git.list(dir))].filter(f => !/(^|\/)node_modules\//.test(f) && fs.existsSync(path.join(dir, f))) : walk(dir);
  return { files: all.slice(0, MOST), more: Math.max(0, all.length - MOST) };
}

const PROMPT = `Study this project and describe how it works as a diagram for its owner. Read the README, the entry points and the main folders. Ignore the .claude folder, it only holds agent settings. Do not guess: only include parts you saw in the files.

Reply with one JSON object and nothing else, in this shape:
{"title": "short title", "nodes": [{"id": "short-id", "label": "2 to 4 words", "kind": "${KINDS.join('|')}", "about": "one plain sentence", "files": ["path/from/project/root"]}], "edges": [{"from": "id", "to": "id", "label": "1 to 3 words"}]}

Use 4 to 14 nodes. "screen" is what people see, "logic" is app code, "server" is backend code, "data" is storage, "outside" is a service made by someone else. Edges point from the part that asks to the part that answers.`;

// Accepts a model reply, keeps only what the app can draw.
function readDiagram(reply) {
  let raw;
  try { raw = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)); } catch { throw new Error('The diagram came back unreadable. Try again.'); }
  const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const seen = new Set(), nodes = [];
  for (const n of Array.isArray(raw.nodes) ? raw.nodes : []) {
    const id = text(n?.id, 60);
    if (!id || seen.has(id) || nodes.length >= 40) continue;
    seen.add(id);
    nodes.push({ id, label: text(n.label, 60) || id, kind: KINDS.includes(n.kind) ? n.kind : 'other', about: text(n.about, 300), files: (Array.isArray(n.files) ? n.files : []).slice(0, 12).map(f => text(f, 200)) });
  }
  if (!nodes.length) throw new Error('There was nothing to draw yet. Try again when the project has some code.');
  const edges = (Array.isArray(raw.edges) ? raw.edges : []).map(e => ({ from: text(e?.from, 60), to: text(e?.to, 60), label: text(e?.label, 40) }))
    .filter(e => e.from !== e.to && seen.has(e.from) && seen.has(e.to)).slice(0, 120);
  return { title: text(raw.title, 80), nodes, edges };
}
function mermaid({ nodes, edges }) {
  const id = new Map(nodes.map((n, i) => [n.id, `n${i}`])), clean = s => s.replace(/"/g, '#quot;').replace(/[|<>[\]{}]/g, ' ');
  return ['flowchart LR', ...nodes.map(n => `  ${id.get(n.id)}["${clean(n.label)}"]`),
    ...edges.map(e => `  ${id.get(e.from)} -->${e.label ? `|"${clean(e.label)}"|` : ''} ${id.get(e.to)}`)].join('\n');
}

// Makes the folder for a new project. An empty folder with that name is fine, one with files in it is not.
function newFolder(parent, name) {
  const clean = String(name || '').trim();
  if (!clean) throw new Error('Give the project a name.');
  if (clean.length > 80 || /[<>:"/\\|?*\x00-\x1f]/.test(clean) || /^\.|\.$/.test(clean) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(clean)) throw new Error('That name cannot be used for a folder. Try letters, numbers, spaces and dashes.');
  if (!path.isAbsolute(parent || '') || !fs.existsSync(parent)) throw new Error('Choose where the project should go.');
  const dir = path.join(parent, clean);
  if (fs.existsSync(dir) && (!fs.statSync(dir).isDirectory() || fs.readdirSync(dir).length)) throw new Error(`There is already something called \u201c${clean}\u201d there. Choose another name, or use Open a folder.`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

module.exports = { newFolder, files, readDiagram, mermaid, PROMPT };
