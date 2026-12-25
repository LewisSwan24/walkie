// `walkie mcp`: the wrist for any program that speaks MCP over stdin and stdout, such as Claude Code in a terminal or a desktop app. It can say
// something there, ask a question there and see whether the watch is on; it cannot give Claude a task, answer a request for permission or
// read what was said. Each line in is one JSON-RPC message, and each line out too; the bridge has to be running.
//   claude mcp add wrist -- node <this checkout>/bridge/bin/walkie.js mcp
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { callBridge } from '../desktop/runfile.js';
import { UsageError } from '../dev/args.js';
import { pick } from '../i18n.js';
import { PROTOCOLS } from '../perm/server.js';
import { OWN_SESSION } from './hooks.js';

const BIN = fileURLToPath(new URL('../../bin/walkie.js', import.meta.url));
const LONGEST_ASK = 280; // seconds

export function parseMcp(argv) {
  if (argv.length) throw new UsageError(`${argv[0]} is not something walkie mcp takes`);
  return { command: 'mcp' };
}

export const TOOLS = [
  {
    name: 'tell',
    description: "Says a short text aloud on the small device on the user's wrist and shows it there. For news they would want while away from the screen: a long job is done, or something is wrong. One or two plain sentences in the user's language, without code or markdown.",
    inputSchema: { type: 'object', properties: { text: { type: 'string', description: 'What to say, up to 500 characters' } }, required: ['text'] },
  },
  {
    name: 'ask',
    description: "Asks the user a question on the small device on their wrist and waits for the answer they pick with its keys. Use it when you cannot go on without a choice only they can make. When nobody answers in time, choose the careful way: silence is not a yes.",
    inputSchema: {
      type: 'object',
      properties: {
        question: { type: 'string', description: 'One short question' },
        options: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 6, description: 'The answers to choose from, a few words each' },
        seconds: { type: 'number', description: `How long to wait, 5 to ${LONGEST_ASK}; 60 when left out` },
      },
      required: ['question', 'options'],
    },
  },
  {
    name: 'watch_status',
    description: "Whether the device on the user's wrist is connected, and whether something there waits for them.",
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
  },
];

const text = (value) => (typeof value === 'string' ? value.trim() : '');

// What each tool answers, as text. Throws what went wrong.
async function use(name, args, { call, project }) {
  if (name === 'tell') {
    const said = text(args.text).slice(0, 500);
    if (!said) throw new Error('text is empty');
    await call('notify', { kind: 'note', project, text: said });
    return 'Said on the wrist.';
  }
  if (name === 'ask') {
    const question = text(args.question).slice(0, 300);
    const options = Array.isArray(args.options) ? [...new Set(args.options.map((o) => text(o).slice(0, 80)).filter(Boolean))].slice(0, 6) : [];
    if (!question || options.length < 2) throw new Error('a question and at least two different answers are needed');
    const seconds = Math.min(LONGEST_ASK, Math.max(5, Math.round(Number(args.seconds) || 60)));
    const { answer } = await call('question', { question, options, project, seconds });
    return answer === null || answer === undefined ? 'Nobody answered. That is not a yes.' : `They chose: ${answer}`;
  }
  if (name === 'watch_status') {
    const s = await call('overview', {});
    return [s.device?.connected ? 'The watch is connected.' : 'The watch is not connected: nothing said now would be heard.', s.waiting ? 'Something is already waiting for their answer.' : ''].filter(Boolean).join(' ');
  }
  return null;
}

// One message in, one out, or null for what needs no answer.
export async function answer(message, { call = callBridge, project = '', version = '0', own = false } = {}) {
  const { id, method, params } = message ?? {};
  const result = (value) => ({ jsonrpc: '2.0', id, result: value });
  const error = (code, said) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message: said } });
  if (typeof method !== 'string') return id === undefined || 'result' in (message ?? {}) || 'error' in (message ?? {}) ? null : error(-32600, 'not a request');
  if (id === undefined) return null; // a notification
  if (method === 'initialize') {
    return result({
      protocolVersion: PROTOCOLS.includes(params?.protocolVersion) ? params.protocolVersion : PROTOCOLS[0],
      capabilities: { tools: {} },
      serverInfo: { name: 'walkie-wrist', version },
      instructions: "The user wears a small device with a speaker, a screen and two keys. Reach them there only when it matters; each message interrupts them.",
    });
  }
  if (method === 'ping') return result({});
  // The sessions walkie runs itself have the wrist already.
  if (method === 'tools/list') return result({ tools: own ? [] : TOOLS });
  if (method === 'tools/call') {
    if (own || !TOOLS.some((t) => t.name === params?.name)) return error(-32602, `there is no tool ${params?.name}`);
    try {
      return result({ content: [{ type: 'text', text: await use(params.name, params.arguments ?? {}, { call, project }) }] });
    } catch (err) {
      return result({ content: [{ type: 'text', text: `It did not reach the wrist: ${err.message}` }], isError: true });
    }
  }
  return error(-32601, `no method ${method}`);
}

export async function mcpCommand({ input = process.stdin, out = (line) => process.stdout.write(`${line}\n`), env = process.env, cwd = process.cwd(), version = '0', say = console.error } = {}) {
  if (input.isTTY) {
    say(pick(`这个命令给别的程序用。让 Claude Code 能找到手表：\n  claude mcp add wrist -- node "${BIN}" mcp`, `This is for another program to run. To give Claude Code the wrist:\n  claude mcp add wrist -- node "${BIN}" mcp`));
    return 0;
  }
  const working = new Set();
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    if (!line.trim()) continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      out(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'not JSON' } }));
      continue;
    }
    // A question may wait for minutes: what comes after it is answered meanwhile.
    const one = answer(message, { project: path.basename(cwd), version, own: Boolean(env[OWN_SESSION]) }).then((reply) => reply && out(JSON.stringify(reply)));
    working.add(one);
    void one.finally(() => working.delete(one));
  }
  await Promise.all(working);
  return 0;
}
