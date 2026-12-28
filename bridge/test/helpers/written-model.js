// The Messages API on 127.0.0.1 as far as Claude Code needs it, so that the real program can be tried with no login and no cost. The model does what
// it is told: `play(text, request)` gets what the person said last and gives the steps of the turn, in order. A step is one call [tool, input], several
// at once [[tool, input], ...], or the text of the answer, which ends the turn. A step may be a promise.
import { createServer } from 'node:http';

export const madeUp = (url) => ({ ANTHROPIC_BASE_URL: url, ANTHROPIC_AUTH_TOKEN: 'made-up', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1', NO_PROXY: '127.0.0.1,localhost' });

const texts = (m) => (typeof m.content === 'string' ? [m.content] : m.content.filter((p) => p.type === 'text').map((p) => p.text)).filter((t) => !/^\s*<system-reminder>/.test(t));
const isWords = (m) => m.role === 'user' && !(Array.isArray(m.content) && m.content.some((p) => p.type === 'tool_result')) && texts(m).length > 0;

export async function writtenModel(play) {
  const it = { requests: [], turns: [], tokens: 1 }; // `turns`: the first request of each turn, without the small ones Claude Code makes for itself
  let n = 0;
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const json = (code, body) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    if (!req.url.split('?')[0].endsWith('/messages')) return json(404, { type: 'error', error: { type: 'not_found_error', message: 'no' } });
    const q = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    it.requests.push(q);
    const at = q.messages.findLastIndex(isWords);
    const done = q.messages.slice(at + 1).filter((m) => m.role === 'assistant').length;
    const ours = at >= 0 && q.tools?.length > 0;
    if (ours && !done) it.turns.push(q);
    const steps = ours ? ((await play(texts(q.messages[at]).join('\n'), q)) ?? []) : [];
    const step = (await steps[done]) ?? 'done';
    if (step.refuse) return json(step.refuse, { type: 'error', error: { type: step.type ?? 'api_error', message: step.message ?? 'no' } });
    const calls = typeof step === 'string' ? null : Array.isArray(step[0]) ? step : [step];
    const blocks = calls ? calls.map(([name, input]) => ({ type: 'tool_use', id: `toolu_${String(++n).padStart(20, '0')}`, name, input })) : [{ type: 'text', text: step }];
    const usage = { input_tokens: it.tokens, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
    const message = { id: `msg_${++n}`, type: 'message', role: 'assistant', model: q.model, content: blocks, stop_reason: calls ? 'tool_use' : 'end_turn', stop_sequence: null, usage };
    if (!q.stream) return json(200, message);
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const event = (type, more = {}) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...more })}\n\n`);
    event('message_start', { message: { ...message, content: [], stop_reason: null } });
    blocks.forEach((b, index) => {
      event('content_block_start', { index, content_block: b.type === 'text' ? { type: 'text', text: '' } : { ...b, input: {} } });
      event('content_block_delta', { index, delta: b.type === 'text' ? { type: 'text_delta', text: b.text } : { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } });
      event('content_block_stop', { index });
    });
    event('message_delta', { delta: { stop_reason: message.stop_reason, stop_sequence: null }, usage: { output_tokens: 1 } });
    event('message_stop');
    res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return Object.assign(it, { url: `http://127.0.0.1:${server.address().port}`, close: () => (server.closeAllConnections(), server.close()) });
}
