// Turns speech into text on this computer with whisper.cpp (MIT). Recordings are never saved, and never leave the computer.
const { spawn } = require('child_process');
const { randomUUID } = require('crypto');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { fetchFile, unpack } = require('./download');

const WIN = process.platform === 'win32';
// Fixed versions, checked against these fingerprints after the download.
const BUILD = 'b5907';
const PROGRAMS = {
  'win32-x64': ['whisper-bin-x64.zip', 'ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b'],
  'win32-arm64': ['whisper-bin-win-cpu-arm64.zip', '4e522946827dcbc517d3cd7ee8d6cfe760e8143076924ac8513622694aa3ccfd'],
  'linux-x64': ['whisper-bin-ubuntu-x64.tar.gz', 'a6199027fe5b4239c84171d2bca4c0ff44ec86a515494d5a39b237b212d429bd'],
  'linux-arm64': ['whisper-bin-ubuntu-arm64.tar.gz', 'da2e86ac058e1db0281167355428665b82c0d92e4506d186a3894bec55ceefef'],
};
const MODELS = {
  base: ['ggml-base-q5_1.bin', '422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898'],
  small: ['ggml-small-q5_1.bin', 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb'],
};
const FROM = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1';

function createVoice({ work, progress = () => {} }) {
  const home = path.join(work, 'voice'), folder = path.join(home, BUILD), program = PROGRAMS[`${process.platform}-${process.arch}`];
  const seek = dir => { for (const f of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) { const p = path.join(dir, f.name); if (f.isDirectory()) { const in_ = seek(p); if (in_) return in_; } else if (f.name === `whisper-server${WIN ? '.exe' : ''}`) return p; } return null; };
  const model = id => path.join(home, (MODELS[id] || MODELS.base)[0]);
  const state = id => ({ possible: !!program, ready: !!program && !!seek(folder) && fs.existsSync(model(id)) });

  let busy = null;
  const setUp = id => (busy ||= get(id).finally(() => { busy = null; }));
  async function get(id) {
    if (!program) throw new Error('Voice typing is not available for this kind of computer yet. Your system\u2019s own dictation works in the message box.');
    const name = 'Voice typing', needs = .4e9;
    if (!seek(folder)) {
      const file = path.join(home, program[0]), staging = `${folder}.part`;
      try {
        await fetchFile({ url: `https://github.com/ggml-org/whisper.cpp/releases/download/${BUILD}/${program[0]}`, sha256: program[1], file, name, needs, progress: n => progress(Math.floor(n / 10)) });
        fs.rmSync(staging, { recursive: true, force: true });
        fs.mkdirSync(staging);
        await unpack(file, staging, name);
        fs.rmSync(folder, { recursive: true, force: true });
        fs.renameSync(staging, folder);
      } finally { fs.rmSync(file, { force: true }); fs.rmSync(staging, { recursive: true, force: true }); }
    }
    if (!fs.existsSync(model(id))) {
      const [file, sha256] = MODELS[id] || MODELS.base, part = `${model(id)}.part`;
      await fetchFile({ url: `${FROM}/${file}`, sha256, file: part, name, needs, progress: n => progress(10 + Math.floor(n * .9)) });
      fs.renameSync(part, model(id));
    }
    progress(100);
  }

  // The recognizer stays loaded while you speak, so words appear as you say them. It closes after 3 quiet minutes.
  let server = null, idle;
  const stop = () => { clearTimeout(idle); server?.child.kill(); server = null; };
  const rest = () => { clearTimeout(idle); idle = setTimeout(stop, 180000); idle.unref?.(); };
  function start(id = 'base') {
    if (!state(id).ready) throw new Error('Set up voice typing first.');
    rest();
    if (server?.id === id && server.child.exitCode === null) return server.ready;
    stop();
    return (server = open(id)).ready;
  }
  function open(id) {
    const exe = seek(folder), s = { id, child: null, ready: null };
    s.ready = (async () => {
      const port = await new Promise((done, fail) => { const t = net.createServer().once('error', fail); t.listen(0, '127.0.0.1', () => { const p = t.address().port; t.close(() => done(p)); }); });
      // The address holds a secret, so web pages cannot use it.
      s.url = `http://127.0.0.1:${port}/${randomUUID()}`;
      s.child = spawn(exe, ['-m', model(id), '--host', '127.0.0.1', '--port', String(port), '--inference-path', new URL(s.url).pathname, '-t', String(Math.max(2, Math.min(8, os.cpus().length - 2))), '-nt'], { cwd: path.dirname(exe), windowsHide: true, stdio: 'ignore' });
      s.child.on('error', () => {});
      for (let i = 0; i < 150; i++) {
        if (s.child.exitCode !== null) break;
        if (await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false)) return;
        await new Promise(r => setTimeout(r, 100));
      }
      if (server === s) stop();
      throw new Error('Voice typing could not start. Try again.');
    })();
    s.ready.catch(() => {});
    return s;
  }

  // sound: a 16 kHz mono .wav file as bytes. seconds: its length. draft: a quick look while you are still speaking.
  async function hear(sound, { language = 'auto', model: id = 'base', seconds = 30, draft = false } = {}) {
    await start(id);
    const body = new FormData();
    body.append('file', new Blob([Buffer.from(sound)]), 'a.wav');
    for (const [k, v] of Object.entries({ response_format: 'json', temperature: '0', language: /^[a-z]{2}$/.test(language) ? language : 'auto',
      // Looking only at the part with sound in it is about three times faster than always looking at 30 seconds.
      audio_ctx: String(Math.min(1500, Math.max(draft ? 512 : 768, Math.ceil(seconds * 50 / 64) * 64 + 128))) })) body.append(k, v);
    const r = await fetch(server.url, { method: 'POST', body, signal: AbortSignal.timeout(120000) }).then(x => x.ok ? x.json() : null, () => null);
    if (typeof r?.text !== 'string') throw new Error('That could not be turned into text. Try again.');
    rest();
    // It writes notes such as [BLANK_AUDIO] or (music) when nobody speaks.
    return r.text.replace(/\[[A-Z_ ]+\]|\((?:music|silence|noise|applause|laughter)[^)]*\)/gi, '').replace(/\s+/g, ' ').trim();
  }
  return { state, setUp, start, hear, stop };
}
module.exports = { createVoice, MODELS };
