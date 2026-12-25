// `walkie send [text] [--project x] [--wait]`: see desktop/send.js.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { MAX_SEND } from '../desktop/send.js';
import { callBridge } from '../desktop/runfile.js';
import { UsageError } from '../dev/args.js';
import { pick } from '../i18n.js';
import { readFlags } from './flags.js';

export function parseSend(argv) {
  const { words, flags } = readFlags('send', argv, { plain: ['wait'], valued: ['project'], many: ['file'] });
  if (!words.length && !flags.file && process.stdin.isTTY) throw new UsageError('walkie send needs something to say, such as: npm test 2>&1 | walkie send "what is wrong here?"');
  return { command: 'send', text: words.join(' '), project: flags.project ?? '', wait: flags.wait === true, files: flags.file ?? [] };
}

// `walkie here`: the walkie turns to the project this folder belongs to.
export function parseHere(argv) {
  if (argv.length) throw new UsageError('walkie here takes nothing: it means the folder it is run in');
  return { command: 'here' };
}

export async function hereCommand({ say = console.log, err = console.error, call = callBridge, folder = process.cwd() } = {}) {
  try {
    const { project } = await call('here', { folder });
    say(pick(`手表现在是 ${project}。`, `The walkie is on ${project} now.`));
    return 0;
  } catch (e) {
    err(`walkie: ${e.message}`);
    return 1;
  }
}

export function parseCheckpoint(argv) {
  const { words } = readFlags('checkpoint', argv, {});
  return { command: 'checkpoint', name: words.join(' ').slice(0, 60) };
}

// How every file of this folder's project is now, to come back to from the watch or the page (git/turns.js).
export async function checkpointCommand({ name }, { say = console.log, err = console.error, call = callBridge, folder = process.cwd() } = {}) {
  try {
    const { project } = await call('checkpoint', { folder, name });
    say(pick(`${project} 存好了。对手表说“回到存档”，或者在页面上，可以回到现在的样子。`, `Kept for ${project}. Say "go back to the checkpoint" to the watch, or use the page, to come back to this.`));
    return 0;
  } catch (e) {
    err(`walkie: ${e.message}`);
    return 1;
  }
}

// What was piped in, the end of it when it is long: that is where a log says what went wrong.
async function piped(stream, most) {
  if (stream.isTTY) return '';
  let text = '';
  let cut = false;
  stream.setEncoding('utf8');
  for await (const chunk of stream) {
    text += chunk;
    if (text.length > most) [text, cut] = [text.slice(-most), true];
  }
  // eslint-disable-next-line no-control-regex
  text = text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').trim();
  return cut ? `${pick('（前面的略去了）', '(the beginning was left out)')}\n${text}` : text;
}

// A picture goes as it is and anything else as text; the bridge refuses what is neither (web/attach.js).
const PICTURE = /\.(?:png|jpe?g|gif|webp)$/i;
function attach(file) {
  let bytes;
  try {
    bytes = readFileSync(file);
  } catch (e) {
    throw new Error(e.code === 'ENOENT' ? pick(`没有 ${file} 这个文件`, `there is no file ${file}`) : `${file}: ${e.code ?? e.message}`);
  }
  const name = path.basename(file);
  return PICTURE.test(name) ? { name, data: bytes.toString('base64') } : { name, text: bytes.toString('utf8') };
}

export async function sendCommand({ text, project, wait, files = [] }, { say = console.log, err = console.error, stdin = process.stdin, call = callBridge } = {}) {
  try {
    const more = await piped(stdin, MAX_SEND - text.length - 200);
    const attached = files.map(attach);
    if (!text && !more && !attached.length) throw new Error(pick('没有要做的事', 'there is nothing to do'));
    const fence = more.includes('```') ? '````' : '```';
    const { project: to, ticket } = await call('send', { text: more ? `${text}\n\n${fence}\n${more}\n${fence}`.trim() : text, project, ...(attached.length ? { files: attached } : {}) });
    if (!wait) {
      say(pick(`交给 ${to} 了。`, `Given to ${to}.`));
      return 0;
    }
    err(pick(`交给 ${to} 了，在等回答。要批准的话在手表上。`, `Given to ${to}; waiting for the answer. Requests are on the watch.`));
    for (;;) {
      const r = await call('sent', { ticket });
      if (r.failed) throw new Error(r.failed);
      if (r.answer === undefined) continue;
      say(r.answer);
      return 0;
    }
  } catch (e) {
    err(`walkie: ${e.message}`);
    return 1;
  }
}
