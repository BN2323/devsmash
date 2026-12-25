const test = require('node:test');
const assert = require('node:assert');
const { parse, update } = require('../agentfile');

const SRC = `---
name: dev
description: >
  Builds things.
  Use often.
tools: Read, Edit
hooks:
  PreToolUse:
    - matcher: Bash
skills:
  - a
  - "b"
---

Body text
`;
test('reads folded text and lists', () => {
  const { fields, body } = parse(SRC);
  assert.equal(fields.description, 'Builds things. Use often.');
  assert.deepEqual(fields.skills, ['a', 'b']);
  assert.equal(body, 'Body text');
});
test('editing keeps unknown fields and round-trips awkward text', () => {
  const next = update(SRC, { description: 'Say "hi": now', tools: '', skills: ['c'] }, 'New');
  assert.match(next, /PreToolUse:\n {4}- matcher: Bash/);
  const { fields, body } = parse(next);
  assert.equal(fields.description, 'Say "hi": now');
  assert.equal(fields.tools, undefined);
  assert.deepEqual(fields.skills, ['c']);
  assert.equal(body, 'New');
});
