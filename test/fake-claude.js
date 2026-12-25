// Stands in for Claude Code in the tests. It speaks the same line protocol, and the message says what to do.
const out = o => process.stdout.write(`${JSON.stringify(o)}\n`);
const result = () => out({ type: 'result', result: 'ok', total_cost_usd: (result.n = (result.n || 0) + 1) });
let ready = false, held = null;
require('readline').createInterface({ input: process.stdin }).on('line', line => {
  const m = JSON.parse(line);
  if (m.type === 'control_response') { out({ type: 'assistant', message: { content: [{ type: 'text', text: JSON.stringify(m.response.response) }] } }); return result(); }
  if (!ready) { ready = true; out({ type: 'system', subtype: 'init', session_id: '11111111-1111-4111-8111-111111111111', args: process.argv.slice(2), cwd: process.cwd() }); }
  const text = m.message.content.map(c => c.text || `[${c.type}]`).join('|'), ack = () => out({ type: 'user', isReplay: true, uuid: m.uuid, message: m.message });
  if (text.startsWith('wait')) { ack(); held = result; return; }
  if (held) { const go = held; held = null; go(); setTimeout(() => { ack(); result(); }, 80); return; }
  ack();
  const [word, tool, input] = text.split('~');
  if (word === 'use') return out({ type: 'control_request', request_id: 'r1', request: { subtype: 'can_use_tool', tool_name: tool, input: JSON.parse(input), permission_suggestions: [{ type: 'addRules', destination: 'localSettings' }] } });
  if (word === 'hang') return;
  out({ type: 'stream_event', event: { delta: { type: 'text_delta', text: 'he' } } });
  out({ type: 'assistant', message: { content: [{ type: 'text', text: `heard ${text}` }] } });
  result();
});
