// Claude Code wraps a hand-off report in notes meant for the model. Only the dev's own words belong in the chat.
function cleanReport(text) {
  const mark = 'The report follows:\n', at = text.indexOf('[Subagent hand-back]') >= 0 ? text.indexOf(mark) : -1;
  let body = text;
  if (at >= 0) body = text.slice(at + mark.length).replace(/^(agentId:|<usage>)[\s\S]*$/m, '').replace(/^ {2}/gm, '');
  else body = text.replace(/\n(agentId: \S+|<usage>)[\s\S]*$/, '');
  return body.trim();
}
if (typeof module !== 'undefined') module.exports = { cleanReport };
