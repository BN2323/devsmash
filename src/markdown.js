// Markdown for the chat. Built from text nodes, so replies can't inject markup.
const SHELL = /^(sh|bash|zsh|shell|console|terminal|powershell|ps1|pwsh|cmd|bat)$/i;
const FILE = /^(?!https?:|.*\s[\\/]|.*[\\/]\s)(?:[A-Za-z]:[\\/])?[\w@.()[\]\\/ -]*[\w)\]]\.[A-Za-z]\w{0,9}(?::\d+)?(?:[-:]\d+)?$/;
// A name without a folder counts only with a usual ending, so Math.max stays plain text.
const KNOWN = 'jsx?|tsx?|mjs|cjs|json|html?|s?css|less|vue|svelte|astro|md|mdx|txt|py|java|kt|cs|cpp|cc|c|h|hpp|go|rs|rb|php|swift|dart|lua|luau|sql|prisma|graphql|ya?ml|toml|ini|xml|svg|sh|ps1|bat|csv|gradle';
const BARE = new RegExp(`^(?!(?:node|next|vue|react|express|three|nuxt|chart|d3)\\.js$)[\\w@.-]+\\.(?:${KNOWN})$|^(?:Dockerfile|Makefile|\\.gitignore|\\.env(?:\\.\\w+)?)$`, 'i');
const PLAIN = `(?<![\\w@:/\\\\.-])(?![([][^)\\]\\\\/]*[\\\\/])((?:[A-Za-z]:[\\\\/])?(?:[\\w@.()[\\]-]+[\\\\/])+[\\w@.()[\\]-]+\\.(?:${KNOWN})(?::\\d+)?(?:[-:]\\d+)?)(?![\\w/\\\\])`;
const flash = (b, text) => { const was = b.textContent; b.textContent = text; setTimeout(() => { b.textContent = was; }, 1300); };
const copyButton = (text, label = 'Copy') => { const b = el('button', { type: 'button', className: 'mini', textContent: label }); b.onclick = attempt(async () => { await studio.copy(typeof text === 'function' ? text() : text); flash(b, 'Copied'); }); return b; };

function codeBlock(text, lang) {
  // "$ npm test" is how docs show a command. The sign is not part of it.
  const shell = SHELL.test(lang), clean = shell ? text.replace(/^(\$|>|PS [^>\n]*>)\s+/gm, '') : text;
  const run = el('button', { type: 'button', className: 'mini', textContent: 'Run', title: 'Runs it in the terminal under Code', onclick: attempt(() => Code.run(clean)) });
  return el('div', { className: 'block' }, el('div', { className: 'blockbar' }, el('span', { textContent: lang || 'text' }), ...(shell ? [run] : []), copyButton(clean)), el('pre', {}, el('code', { textContent: text })));
}
function inline(text) {
  const out = [];
  let rest = text;
  const RULE = new RegExp(/(`+)(.+?)\1|\*\*((?:`[^`]*`|[^*]|\*(?!\*))+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>"'`)\]]*[\w/#=&])|(?<![\w*])\*([^*\s](?:[^*]*[^*\s])?)\*(?![\w*])/.source + `|${PLAIN}`);
  for (let m; (m = RULE.exec(rest)); rest = rest.slice(m.index + m[0].length)) {
    if (m.index) out.push(rest.slice(0, m.index));
    if (m[2] !== undefined) out.push(codeSpan(m[2].trim()));
    else if (m[3] !== undefined) out.push(el('b', {}, ...inline(m[3])));
    else if (m[5] !== undefined) out.push(link(m[4], m[5]));
    else if (m[6] !== undefined) out.push(link(m[6], m[6]));
    else if (m[8] !== undefined) out.push(fileRef(m[8]));
    else out.push(el('i', {}, ...inline(m[7])));
  }
  if (rest) out.push(rest);
  return out;
}
const openFile = ref => attempt(() => { const m = /^(.*?)(?::(\d+))?(?:[-:]\d+)?$/.exec(ref); return Code.file(m[1], Number(m[2]) || 1); });
const fileRef = t => el('button', { type: 'button', className: 'ref', textContent: t, title: 'Open in Code', onclick: openFile(t) });
const codeSpan = t => BARE.test(t) || (FILE.test(t) && /[\\/]|:\d/.test(t)) ? fileRef(t) : el('code', { textContent: t });
const link = (text, to) => /^https?:/i.test(to) ? el('button', { type: 'button', className: 'link', textContent: text, title: to, onclick: attempt(() => studio.openLink(to)) })
  : el('button', { type: 'button', className: 'ref', textContent: text, title: 'Open in Code', onclick: openFile(to.replace(/#L?(\d+).*$/, ':$1')) });

const cells = line => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
function markdown(text) {
  const out = el('div', { className: 'said' }), lines = text.replace(/\r/g, '').split('\n');
  let para = null, lists = [];
  const reset = () => { para = null; lists = []; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], fence = /^(\s*)(`{3,}|~{3,})\s*([\w+#.-]*)/.exec(line);
    if (fence) {
      const body = [], close = new RegExp(`^\\s*${fence[2][0]}{${fence[2].length},}\\s*$`);
      while (++i < lines.length && !close.test(lines[i])) body.push(lines[i].startsWith(fence[1]) ? lines[i].slice(fence[1].length) : lines[i]);
      const block = codeBlock(body.join('\n'), fence[3]);
      // A block indented under a step stays inside that step, so the numbering carries on.
      if (fence[1] && lists.length) lists.at(-1).list.lastChild.append(block); else { reset(); out.append(block); }
      para = null;
      continue;
    }
    const li = /^(\s*)([-*+]|\d+[.)])\s+(.*)/.exec(line), h = /^#{1,6}\s+(.*)/.exec(line);
    if (li) {
      const depth = li[1].length, ordered = /\d/.test(li[2]);
      while (lists.length && lists.at(-1).depth > depth) lists.pop();
      let top = lists.at(-1);
      if (!top || depth > top.depth + 1 || top.ordered !== ordered) {
        const list = el(ordered ? 'ol' : 'ul', ordered ? { start: parseInt(li[2], 10) } : {});
        if (top && depth > top.depth + 1) top.list.lastChild.append(list); else { if (top) lists.pop(); out.append(list); }
        lists.push(top = { depth, ordered, list });
      }
      top.list.append(para = el('li', {}, ...inline(li[3])));
    } else if (h) { reset(); out.append(el('h3', {}, ...inline(h[1]))); }
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { reset(); out.append(el('hr')); }
    else if (line.includes('|') && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] || '') && lines[i + 1].includes('-')) {
      reset();
      const rows = [];
      const head = cells(line);
      for (i += 2; i < lines.length && lines[i].includes('|'); i++) rows.push(cells(lines[i]));
      i--;
      out.append(el('div', { className: 'wide' }, el('table', {}, el('tr', {}, ...head.map(c => el('th', {}, ...inline(c)))), ...rows.map(r => el('tr', {}, ...r.map(c => el('td', {}, ...inline(c))))))));
    } else if (!line.trim()) { para = null; }
    else if (para) para.append(' ', ...inline(line.trim()));
    else if (/^\s/.test(line) && lists.length) lists.at(-1).list.lastChild.append(para = el('p', {}, ...inline(line.trim())));
    else { lists = []; out.append(para = el('p', {}, ...inline(line.replace(/^>\s?/, '')))); }
  }
  return out;
}
