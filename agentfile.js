// Reads and edits .claude/agents/*.md without disturbing fields this app doesn't know about.
const FM = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

function unquote(v) {
  v = v.trim();
  if (v.startsWith('"')) { try { return JSON.parse(v); } catch { return v.slice(1, -1); } }
  if (v.startsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}

function blocks(front) {
  // Each block is a top-level "key: value" line plus any indented, list or blank lines under it.
  const out = [];
  for (const line of front.split(/\r?\n/)) {
    const m = /^([A-Za-z][\w-]*):(.*)$/.exec(line);
    if (m) out.push({ key: m[1], lines: [line], value: m[2].trim() });
    else if (out.length) out[out.length - 1].lines.push(line);
    else out.push({ key: null, lines: [line], value: '' });
  }
  return out;
}

function parse(text) {
  const m = FM.exec(text);
  if (!m) return null;
  const fields = {};
  for (const b of blocks(m[1])) {
    if (!b.key) continue;
    const rest = b.lines.slice(1).map(l => l.trim()).filter(Boolean);
    if (/^[>|][+-]?$/.test(b.value)) fields[b.key] = rest.join(b.value[0] === '|' ? '\n' : ' ');
    else if (!b.value && rest.length && rest.every(l => l.startsWith('-'))) fields[b.key] = rest.map(l => unquote(l.slice(1)));
    else if (b.value.startsWith('[')) fields[b.key] = b.value.replace(/^\[|\]$/g, '').split(',').map(unquote).filter(Boolean);
    else fields[b.key] = unquote([b.value, ...rest].join(' '));
  }
  return { fields, body: text.slice(m[0].length).trim() };
}

function line(key, value) {
  if (Array.isArray(value)) return [`${key}:`, ...value.map(v => `  - ${v}`)];
  return [`${key}: ${key === 'description' ? JSON.stringify(value) : value}`];
}

// patch: { key: string | string[] | '' }. An empty value removes the field.
function update(text, patch, body) {
  const m = FM.exec(text || '');
  const list = m ? blocks(m[1]) : [];
  for (const [key, value] of Object.entries(patch)) {
    const at = list.findIndex(b => b.key === key);
    const empty = !value || (Array.isArray(value) && !value.length);
    if (empty) { if (at >= 0) list.splice(at, 1); continue; }
    const block = { key, lines: line(key, value) };
    if (at >= 0) list[at] = block; else list.push(block);
  }
  return `---\n${list.flatMap(b => b.lines).join('\n')}\n---\n\n${body.trim()}\n`;
}

module.exports = { parse, update };
