const { contextBridge, ipcRenderer } = require('electron');
const call = name => async (...a) => {
  const r = await ipcRenderer.invoke(name, ...a);
  if (r.error) throw new Error(r.error);
  return r.ok;
};
contextBridge.exposeInMainWorld('studio', {
  load: call('studio'), pick: call('pick'), open: call('open'), forget: call('forget'), hireTeam: call('hireTeam'), saveDev: call('saveDev'), removeDev: call('removeDev'),
  run: call('run'), warm: call('warm'), answer: call('answer'), attach: call('attach'), openLink: call('openLink'), terminal: call('terminal'), stop: call('stop'), openFolder: call('openFolder'), hireOne: call('hireOne'), showFile: call('showFile'), copy: call('copy'),
  files: call('files'), diagram: call('diagram'), drawDiagram: call('drawDiagram'), stopDiagram: call('stopDiagram'), mermaid: call('mermaid'),
  git: call('git'), gitDiff: call('gitDiff'), gitInit: call('gitInit'), gitCommit: call('gitCommit'), gitSwitch: call('gitSwitch'), gitConnect: call('gitConnect'), gitUntrack: call('gitUntrack'), gitPush: call('gitPush'), gitPull: call('gitPull'), undo: call('undo'), changedFiles: call('changedFiles'),
  codeState: call('codeState'), codeOpen: call('codeOpen'), codeTell: call('codeTell'), codeMine: call('codeMine'), codeSuggest: call('codeSuggest'), codeAdd: call('codeAdd'), codeOutside: call('codeOutside'), codeBring: call('codeBring'),
  gitHistory: call('gitHistory'), gitFetch: call('gitFetch'), gitUndoCommit: call('gitUndoCommit'), gitRevert: call('gitRevert'), gitDiscard: call('gitDiscard'), gitMerge: call('gitMerge'),
  newPlace: call('newPlace'), newProject: call('newProject'),
  hub: call('hub'), hubAccount: call('hubAccount'), hubSignIn: call('hubSignIn'), hubPull: call('hubPull'), hubCreate: call('hubCreate'), hubMerge: call('hubMerge'), hubComment: call('hubComment'), hubCheckout: call('hubCheckout'), hubPublish: call('hubPublish'), hubRepos: call('hubRepos'), hubClone: call('hubClone'),
  version: call('version'), tools: call('tools'), toolModels: call('toolModels'), toolKey: call('toolKey'), toolState: call('toolState'), toolAdd: call('toolAdd'), toolRemove: call('toolRemove'), toolGet: call('toolGet'), toolSignIn: call('toolSignIn'),
  voiceState: call('voiceState'), voiceSetUp: call('voiceSetUp'), voiceHear: call('voiceHear'), voiceStart: call('voiceStart'), access: call('access'),
  onToolProgress: fn => { ipcRenderer.removeAllListeners('toolProgress'); ipcRenderer.on('toolProgress', (_e, done) => fn(done)); },
  onVoiceProgress: fn => { ipcRenderer.removeAllListeners('voiceProgress'); ipcRenderer.on('voiceProgress', (_e, done) => fn(done)); },
  onEvent: fn => ipcRenderer.on('event', (_e, dir, id, ev) => fn(dir, id, ev)),
  onDelta: fn => ipcRenderer.on('delta', (_e, dir, id, text) => fn(dir, id, text)),
  onAsked: fn => ipcRenderer.on('asked', (_e, dir, id, q) => fn(dir, id, q)),
  onCodeProgress: fn => ipcRenderer.on('codeProgress', (_e, done) => fn(done)),
  onEnded: fn => ipcRenderer.on('ended', (_e, dir, id, info) => fn(dir, id, info)),
});
