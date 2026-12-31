const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { cleanReport } = require('../src/report');
const { readDiagram, mermaid } = require('../project');
const { parse } = require('../agentfile');
const { KINDS, STACKS, teamFor } = require('../roster');

test('reports lose the notes meant for the model', () => {
  const raw = '  <tools-used-before-summary>Bash</tools-used-before-summary>\n  \n[Subagent hand-back] Model output. The report follows:\n  Fixed it.\n  \n    code\nagentId: abc\n<usage>tokens: 1</usage>';
  assert.equal(cleanReport(raw), 'Fixed it.\n\n  code');
  assert.equal(cleanReport('Plain words.\nagentId: abc (internal)\n<usage>x</usage>'), 'Plain words.');
  assert.equal(cleanReport('Nothing to clean'), 'Nothing to clean');
});
test('diagrams keep only parts and arrows that can be drawn', () => {
  const d = readDiagram('Here it is:\n```json\n{"title":"T","nodes":[{"id":"a","label":"A \\"x\\"","kind":"screen"},{"id":"b","label":"B","kind":"bogus"},{"id":"a"}],"edges":[{"from":"a","to":"b","label":"asks"},{"from":"a","to":"zzz"},{"from":"b","to":"b"}]}\n```');
  assert.deepEqual(d.nodes.map(n => [n.id, n.kind]), [['a', 'screen'], ['b', 'other']]);
  assert.equal(d.edges.length, 1);
  assert.match(mermaid(d), /n0\["A #quot;x#quot;"\]/);
  assert.throws(() => readDiagram('sorry, no'), /unreadable/);
  assert.throws(() => readDiagram('{"nodes":[]}'), /nothing to draw/);
});
test('agent files saved with a byte order mark still load', () => assert.equal(parse('\uFEFF---\nname: a\n---\nhi').fields.name, 'a'));
test('every team has a lead and only uses skills that ship with the app', () => {
  const has = n => fs.existsSync(path.join(__dirname, '..', 'skills', n, 'SKILL.md'));
  for (const [kind, k] of Object.entries(KINDS)) for (const stack of k.stacks) {
    assert.deepEqual(teamFor(kind, stack).map(t => t.id), ['builder', 'researcher', 'reviewer']);
    assert.equal(teamFor(kind, stack, 'full')[0].id, 'producer');
    for (const t of [...teamFor(kind, stack), ...teamFor(kind, stack, 'full')]) for (const s of t.skills) assert.ok(has(s), `${t.id}: ${s}`);
    for (const s of STACKS[stack].install) assert.ok(has(s), s);
  }
});
test('a new project gets its own folder, and never lands on top of files', () => {
  const { newFolder } = require('../project'), fs = require('node:fs'), path = require('node:path'), at = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'new '));
  assert.equal(newFolder(at, ' My shop '), path.join(at, 'My shop'));
  assert.equal(newFolder(at, 'My shop'), path.join(at, 'My shop')); // still empty
  fs.writeFileSync(path.join(at, 'My shop', 'a.txt'), 'x');
  assert.throws(() => newFolder(at, 'My shop'), /already/);
  newFolder(at, 'ហាង');
  for (const bad of ['', '..', '../up', 'a/b', 'a\\b', 'C:x', 'nul', 'end.']) assert.throws(() => newFolder(at, bad), undefined, bad);
  assert.throws(() => newFolder('relative', 'x'), /where/);
});
