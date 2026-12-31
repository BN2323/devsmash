// Stands in for other AI tools in the tests. "acp" speaks the Agent Client Protocol, "codex" speaks Codex's app protocol.
const codex = process.argv[2] === 'codex', out = o => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...o })}\n`);
let n = 100, turn = 0;
const waits = new Map(), ask = (method, params) => new Promise(done => { waits.set(++n, done); out({ id: n, method, params }); });
const update = u => out({ method: 'session/update', params: { sessionId: 's-1234567', update: u } }), text = t => ({ type: 'text', text: t });
const note = (method, p) => out({ method, params: { threadId: 't-1234567', turnId: 'x', ...p } });
process.stdout.write('a plain first line\n');
require('readline').createInterface({ input: process.stdin }).on('line', async line => {
  const m = JSON.parse(line), p = m.params || {}, ok = result => out({ id: m.id, result });
  if (!m.method) return waits.get(m.id)?.(m.result);
  if (m.method === 'initialize') return ok({ agentCapabilities: { sessionCapabilities: { resume: {} }, promptCapabilities: {} } });
  if (!codex) {
    if (m.method === 'session/new') return ok({ sessionId: 's-1234567', configOptions: [{ id: 'model', category: 'model', type: 'select', currentValue: 'a', options: [{ value: 'a', name: 'A' }, { value: 'b', name: 'B' }] }] });
    if (m.method === 'session/resume') return p.sessionId === 's-1234567' ? ok({}) : out({ id: m.id, error: { code: -32002, message: 'Session not found' } });
    if (m.method === 'session/set_config_option') { update({ sessionUpdate: 'agent_message_chunk', content: text(`set ${p.configId}=${p.value}. `) }); return ok({ configOptions: [] }); }
    if (m.method !== 'session/prompt') return;
    const said = p.prompt.map(x => x.text).join('|'), [word, kind, file] = said.split('\n').at(-1).split('|').at(-1).split('~');
    if (word === 'use') {
      const r = await ask('session/request_permission', { sessionId: 's-1234567', toolCall: { toolCallId: 'c1', kind, title: 'A step', status: 'pending', rawInput: { CommandLine: file }, locations: kind === 'execute' ? [] : [{ path: file }] }, options: [{ optionId: 'al', kind: 'allow_always' }, { optionId: 'y', kind: 'allow_once' }, { optionId: 'n', kind: 'reject_once' }] });
      update({ sessionUpdate: 'agent_message_chunk', content: text(`answer ${r.outcome.optionId}`) });
    } else if (word === 'edit') update({ sessionUpdate: 'tool_call', toolCallId: 'c2', kind: 'edit', title: 'Edit', status: 'completed', content: [{ type: 'diff', path: file, oldText: 'one\ntwo\nthree', newText: 'one\n2\nthree' }] });
    else update({ sessionUpdate: 'agent_message_chunk', content: text(`heard ${said}`) });
    return ok({ stopReason: 'end_turn' });
  }
  if (m.method === 'thread/start' || m.method === 'thread/resume') { process.env.SEEN = JSON.stringify(p); return ok({ thread: { id: 't-1234567' }, model: 'gpt' }); }
  if (m.method === 'turn/steer') { note('item/completed', { item: { type: 'agentMessage', id: 'm9', text: `steered ${p.input[0].text}` } }); ok({ turnId: 'x' }); return note('turn/completed', { turn: { id: 'x', status: 'completed' } }); }
  if (m.method !== 'turn/start') return;
  ok({ turn: { id: `x${++turn}` } });
  const [word, command] = p.input[0].text.split('~');
  if (word === 'wait') return;
  if (word === 'fail') return note('turn/completed', { turn: { id: 'x', status: 'failed', error: { message: 'You reached your limit.' } } });
  if (word === 'run') { const r = await ask('item/commandExecution/requestApproval', { threadId: 't-1234567', itemId: 'i1', kind: 'command', command, commandActions: [{ type: 'unknown', command }] }); note('item/completed', { item: { type: 'agentMessage', id: 'm1', text: `decision ${r.decision}` } }); }
  else note('item/completed', { item: { type: 'agentMessage', id: 'm1', text: `started ${process.env.SEEN}` } });
  note('turn/completed', { turn: { id: 'x', status: 'completed' } });
});
