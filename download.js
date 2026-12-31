// Fetches one fixed file, checks it against a known fingerprint, and unpacks it.
const { execFile } = require('child_process');
const { createHash } = require('crypto');
const { pipeline } = require('stream/promises');
const fs = require('fs');
const path = require('path');

const WIN = process.platform === 'win32';

async function fetchFile({ url, sha256, file, name, needs, progress = () => {} }) {
  const folder = path.dirname(file);
  fs.mkdirSync(folder, { recursive: true });
  const { bavail, bsize } = fs.statfsSync(folder), left = bavail * bsize;
  if (left < needs) throw new Error(`Your disk is almost full. ${name} needs about ${(needs / 1e9).toFixed(1)} GB free here and there is ${(left / 1e9).toFixed(1)} GB. Free some space, then try again.`);
  try {
    let got = 0, total = 0, shown = -1;
    fs.rmSync(file, { force: true });
    // On a weak connection the download can stop. It then carries on from the same place, and gives up after 8 tries that bring nothing new.
    for (let tries = 0; !total || got < total;) {
      const from = got;
      try {
        const quiet = new AbortController();
        let timer = setTimeout(() => quiet.abort(), 45000);
        const res = await fetch(url, { signal: quiet.signal, headers: got ? { Range: `bytes=${got}-` } : {} });
        if (!res.ok) throw new Error(`answer ${res.status}`);
        if (got && res.status !== 206) got = 0; // this server always starts again
        total = got + (Number(res.headers.get('content-length')) || 0);
        try {
          await pipeline(res.body, async function* (chunks) {
            for await (const c of chunks) {
              clearTimeout(timer); timer = setTimeout(() => quiet.abort(), 45000);
              const now = total ? Math.floor((got + c.length) / total * 100) : 0;
              if (now !== shown) progress(shown = now);
              yield c;
            }
          }, fs.createWriteStream(file, { flags: got ? 'a' : 'w' }));
        } finally { clearTimeout(timer); got = fs.existsSync(file) ? fs.statSync(file).size : 0; }
        total ||= got;
        if (got < total) throw new Error('stopped early');
      } catch (e) {
        if (['ENOSPC', 'EACCES', 'EPERM'].includes(e.code)) throw new Error(`${name} could not be saved. Check that your disk has space, then try again.`);
        tries = got > from ? 0 : tries + 1;
        if (tries >= 8) throw new Error(`${name} could not be downloaded. Check your internet connection, then try again.`);
        await new Promise(r => setTimeout(r, Math.min(8000, 500 * 2 ** tries)));
      }
    }
    const hash = createHash('sha256');
    await pipeline(fs.createReadStream(file), hash);
    if (hash.digest('hex') !== sha256) throw new Error('The download was damaged, so it was deleted. Try again.');
    progress(100);
  } catch (e) { fs.rmSync(file, { force: true }); throw e; }
}
// Windows has its own tar, which also opens .zip files.
const unpack = (file, into, name) => new Promise((done, fail) => execFile(WIN ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : /\.zip$/.test(file) && process.platform !== 'darwin' ? 'unzip' : 'tar',
  /\.zip$/.test(file) && process.platform === 'linux' ? [file, '-d', into] : ['-xf', file, '-C', into], { windowsHide: true },
  e => e ? fail(new Error(`${name} could not be unpacked. Check that your disk has space, then try again.`)) : done()));

module.exports = { fetchFile, unpack };
