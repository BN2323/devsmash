const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { fetchFile } = require('../download');

test('a download carries on after the connection drops, and a wrong file is refused', async t => {
  const bytes = crypto.randomBytes(300000), asked = [];
  const server = http.createServer((q, r) => {
    const from = Number(/bytes=(\d+)-/.exec(q.headers.range || '')?.[1] || 0);
    asked.push(from);
    r.writeHead(from ? 206 : 200, { 'content-length': bytes.length - from });
    if (asked.length < 3) { r.write(bytes.subarray(from, from + 100000)); setTimeout(() => r.destroy(), 100); } else r.end(bytes.subarray(from));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'studio get ')), 'a.bin'), url = `http://127.0.0.1:${server.address().port}/`, seen = [];
  await fetchFile({ url, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), file, name: 'It', needs: 1, progress: n => seen.push(n) });
  assert.ok(fs.readFileSync(file).equals(bytes));
  assert.ok(asked.length >= 3 && asked[1] > 0 && asked[2] > asked[1]);
  assert.equal(seen.at(-1), 100);
  await assert.rejects(fetchFile({ url, sha256: 'x', file, name: 'It', needs: 1 }), /damaged/);
  assert.ok(!fs.existsSync(file));
});
