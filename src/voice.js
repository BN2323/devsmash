// Speaking to devs, and having them read aloud.
const Voice = (() => {
  const LANGUAGES = [['en', 'English'], ['auto', 'Detect the language'], ['zh', 'Chinese'], ['fr', 'French'], ['de', 'German'], ['hi', 'Hindi'], ['id', 'Indonesian'], ['ja', 'Japanese'], ['ko', 'Korean'], ['pt', 'Portuguese'], ['ru', 'Russian'], ['es', 'Spanish'], ['vi', 'Vietnamese']];
  const QUALITY = [['base', 'Quick', 'A 70 MB download'], ['small', 'More accurate', 'A 200 MB download, and slower to finish']];
  const start = { language: 'en', model: 'base', aloud: false, voice: '', speed: '1' };
  let set = start;
  try { set = { ...start, ...JSON.parse(localStorage.getItem('voice')) }; } catch { /* first time */ }
  const keep = (k, v) => { set[k] = v; localStorage.setItem('voice', JSON.stringify(set)); };
  const mic = $('#mic');
  let live = null;

  // ---- Speaking ----
  function wav(samples, rate) {
    const v = new DataView(new ArrayBuffer(44 + samples.length * 2)), text = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
    text(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, samples.length * 2, true);
    samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
    return new Uint8Array(v.buffer);
  }
  const paint = () => {
    const wait = !!live && (live.ending || !live.ready);
    mic.classList.toggle('on', !!live && !wait); mic.classList.toggle('busy', wait); mic.disabled = wait; mic.setAttribute('aria-pressed', !!live);
    mic.ariaLabel = mic.title = live?.ending ? 'Writing the last words' : wait ? 'Getting ready' : live ? 'Stop listening' : 'Speak instead of typing';
  };
  const RATE = 16000, QUIET = .006, join = (...t) => t.filter(Boolean).join(' ');
  // Words appear while you speak. After a short pause that part is read once more, carefully, and then kept.
  async function listen() {
    if (live) return stop();
    const s = await studio.voiceState(set.model);
    if (!s.ready) return open(s.possible ? 'Set up voice typing once, then press the microphone.' : '');
    hush();
    const me = live = { dev: picked, project: data.project, before: $('#prompt').value.trimEnd(), kept: '', draft: '', parts: [], size: 0, spoke: 0, quiet: 0, seen: 0, jobs: Promise.resolve(), checking: false, ending: false };
    paint();
    try {
      const [stream] = await Promise.all([navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }).catch(() => { throw new Error('No microphone could be used. Check that one is connected and that Windows lets apps use it.'); }), studio.voiceStart(set.model)]);
      me.stream = stream;
      me.audio = new AudioContext({ sampleRate: RATE });
      await me.audio.audioWorklet.addModule('mic.js');
      const node = new AudioWorkletNode(me.audio, 'mic', { numberOfOutputs: 0 });
      node.port.onmessage = e => take(me, e.data);
      me.audio.createMediaStreamSource(stream).connect(node);
      me.ready = true; paint();
    } catch (e) { end(me); throw e; }
  }
  function end(me) { me.stream?.getTracks().forEach(t => t.stop()); me.audio?.close(); if (live === me) live = null; paint(); }
  function write(me) {
    const text = join(me.before, me.kept, me.draft);
    // You may have clicked another dev since.
    if (me.project === data.project && me.dev === picked) { setPrompt(text, true); me.shown = $('#prompt').value; } else if (worlds[me.project]?.[me.dev]) worlds[me.project][me.dev].draft = text;
  }
  const whole = parts => { const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; } return all; };
  const read = (samples, draft) => studio.voiceHear(wav(samples, RATE), { language: set.language, model: set.model, seconds: samples.length / RATE, draft });
  function take(me, chunk) {
    if (me.ending) return;
    if (me.shown !== undefined && me.dev === picked && $('#prompt').value !== me.shown) { me.before = $('#prompt').value.trimEnd(); me.kept = me.draft = ''; me.shown = undefined; clear(me); } // you typed, so your text stays as it is
    const loud = Math.sqrt(chunk.reduce((n, x) => n + x * x, 0) / chunk.length) > QUIET;
    me.quiet = loud ? 0 : me.quiet + chunk.length;
    if (loud) me.spoke += chunk.length;
    if (!me.spoke) { me.parts = [...me.parts, chunk].slice(-4); me.size = me.parts.reduce((n, p) => n + p.length, 0); return; } // keeps the moment before the first word
    me.parts.push(chunk); me.size += chunk.length;
    if ((me.quiet > RATE * .8 && me.size > RATE) || me.size > RATE * 25) keepPart(me);
    else if (!me.checking && me.size - me.seen > RATE * .8) {
      me.checking = true; me.seen = me.size;
      const round = me.round = (me.round || 0) + 1;
      read(whole(me.parts), true).then(t => { if (me.round === round) { me.draft = t; write(me); } }, () => {}).finally(() => { me.checking = false; });
    }
  }
  function clear(me) { me.parts = []; me.size = me.spoke = me.quiet = me.seen = 0; me.round = (me.round || 0) + 1; }
  function keepPart(me) {
    const samples = whole(me.parts), enough = me.spoke > RATE * .15;
    clear(me);
    if (!enough) return;
    me.jobs = me.jobs.then(async () => { const text = await read(samples, false); me.kept = join(me.kept, text); me.draft = ''; write(me); }).catch(e => tell(e.message));
  }
  async function stop() {
    const me = live;
    if (!me || me.ending) return me?.done;
    me.ending = true; paint();
    if (me.spoke) keepPart(me);
    me.done = me.jobs.then(() => { end(me); if (me.dev === picked) $('#prompt').focus(); });
    return me.done;
  }
  mic.onclick = attempt(listen);

  // ---- Reading aloud ----
  const voices = () => speechSynthesis.getVoices();
  const plain = text => text.replace(/```[\s\S]*?(```|$)/g, ' The code is on screen. ').replace(/!?\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, 'a link').replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, '').replace(/[`*_#>|]/g, ' ').replace(/[ \t]+/g, ' ').trim();
  function hush() { speechSynthesis.cancel(); }
  function say(text) {
    hush();
    // Long text is cut off by some voices, so it is read a paragraph at a time.
    for (const p of plain(text).split(/\n+/).filter(Boolean)) {
      const u = new SpeechSynthesisUtterance(p);
      u.voice = voices().find(v => v.name === set.voice) || null; u.rate = Number(set.speed) || 1;
      speechSynthesis.speak(u);
    }
  }
  const readButton = text => el('button', { type: 'button', className: 'mini', textContent: 'Read aloud', title: 'Press again to stop', onclick: () => { speechSynthesis.speaking ? hush() : say(text); } });
  const finished = d => { if (set.aloud && d === devs[picked]) { const last = d.log.findLast(e => e.kind === 'said'); if (last) say(last.text); } };

  // ---- Settings ----
  async function open(note = '') {
    const form = $('#editor form'), s = await studio.voiceState(set.model), problem = el('p', { className: 'bad', role: 'alert' });
    const choice = (list, key, after) => { const x = el('select', { onchange: () => { keep(key, x.value); after?.(); } }); options(x, list, set[key]); return x; };
    const field = (label, node, hint) => el('label', {}, label, node, ...(hint ? [el('small', { textContent: hint })] : []));
    const get = el('button', { type: 'button', className: 'main', textContent: 'Set up voice typing', onclick: async () => {
      problem.textContent = ''; get.disabled = true;
      studio.onVoiceProgress(n => { get.textContent = `Getting it, ${n}%`; });
      try { await studio.voiceSetUp(set.model); await open('Voice typing is ready. Press the microphone beside a message to start.'); } catch (e) { problem.textContent = e.message; get.disabled = false; get.textContent = 'Set up voice typing'; }
    } });
    const aloud = el('input', { type: 'checkbox', checked: set.aloud, onchange: () => { keep('aloud', aloud.checked); if (!aloud.checked) hush(); } });
    form.replaceChildren(el('h2', { textContent: 'Voice' }), ...(note ? [el('p', { textContent: note })] : []), problem,
      el('h3', { textContent: 'Speak instead of typing' }),
      ...(s.possible ? [el('p', { className: 'hint', textContent: 'Words appear as you speak. Your voice is turned into text on this computer and is not sent anywhere. You can check the text before you send it.' + (s.ready ? ' It is set up and ready.' : '') }),
        el('div', { className: 'fields' }, field('Language', choice(LANGUAGES, 'language'), 'Khmer is not in the list, because this kind of voice typing still gets most Khmer words wrong.'), field('Quality', choice(QUALITY, 'model', () => open())))]
        : [el('p', { className: 'hint', textContent: 'This is not ready for your kind of computer yet. Your system\u2019s own dictation works in the message box.' })]),
      ...(s.possible && !s.ready ? [el('div', { className: 'row' }, get)] : []),
      el('h3', { textContent: 'Listen to replies' }), el('label', { className: 'tick' }, aloud, 'Read each reply aloud when a dev finishes'),
      el('div', { className: 'fields' }, field('Voice', choice([['', 'Your computer\u2019s usual voice'], ...voices().map(v => [v.name, v.name.replace(/^Microsoft | - .*$/g, ''), v.lang])], 'voice')),
        field('Speed', choice([['0.8', 'Slower'], ['1', 'Normal'], ['1.25', 'Faster'], ['1.5', 'Fastest']], 'speed'))),
      el('div', { className: 'foot' }, el('button', { type: 'button', className: 'quiet', textContent: 'Try the voice', onclick: () => say('Hello. This is how I will read replies to you.') }), el('button', { type: 'button', className: 'main', textContent: 'Done', onclick: () => $('#editor').close() })));
    if (!$('#editor').open) $('#editor').showModal();
  }
  voices(); // the list arrives a moment after it is first asked for
  paint();
  return { open: attempt(() => open()), readButton, finished, hush, stop, on: () => !!live };
})();
