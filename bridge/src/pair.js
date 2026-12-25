// `walkie pair` and `walkie pair --forget` (protocol/frames.md, "Pairing"). Pairing happens over the cable: this PC offers a key, the
// person presses the front key on walkie to accept (the side key, or 30 s of nothing, refuses), and only when walkie has said OK does
// the key become this PC's. The key is never printed.
import { hkdfSync, randomBytes } from 'node:crypto';
import {
  commitPairKey, defaultPairKeyFile, discardPairCandidate, forgetPairKey, loadPairCandidate, writePairCandidate,
} from './config/pairkey.js';
import { arrivesWithin } from './link/exchange.js';
import { pick } from './i18n.js';
import { TYPE } from './link/frame.js';
import { Link } from './link/link.js';
import { PAIR_OP, pairForgetPayload, pairSetPayload, parsePairReply } from './link/messages.js';

// The walkie gives up on its confirm screen 30 s after it opened it, a few ms after the first SET, so no repeat may fall within a second
// of that (a repeat after its DENIED opens the screen again for a key no PC waits to keep). 3.5 s puts repeats at 28 s and 31.5 s.
export const RESEND_MS = 3500;

// Six digits made from the offered key, which walkie shows on its confirm screen too (gate.cpp): the same number on both means that the key
// on the screen is the one this PC offered. They say nothing about the key itself. Firmware from before them shows none.
export function pairNumber(key) {
  const n = Buffer.from(hkdfSync('sha256', key, Buffer.alloc(0), 'walkie pair code', 4)).readUInt32LE(0) % 1_000_000;
  const digits = String(n).padStart(6, '0');
  return `${digits.slice(0, 3)} ${digits.slice(3)}`;
}

// Sends `payload` every `resendMs` until walkie answers that very op (a repeated request changes nothing on walkie), or null after `answerMs`.
function ask(link, op, payload, { resendMs, answerMs }) {
  return new Promise((resolve) => {
    let resend;
    let giveUp;
    const finish = (reply) => {
      clearInterval(resend);
      clearTimeout(giveUp);
      link.off('frame', onFrame);
      resolve(reply);
    };
    const onFrame = (f) => {
      if (f.type !== TYPE.PAIR) return;
      const reply = parsePairReply(f.payload);
      if (reply && reply.answered === op) finish(reply);
    };
    link.on('frame', onFrame);
    resend = setInterval(() => link.send(TYPE.PAIR, payload), resendMs);
    giveUp = setTimeout(() => finish(null), answerMs);
    link.send(TYPE.PAIR, payload);
  });
}

// Resolves with { outcome }: 'paired', 'forgotten', 'denied', 'no-answer' or 'unverified' (walkie took the key but a sealed link with it
// did not come up). Rejects when no walkie answers HELLO at all. Everything the person should read goes through `say`.
export async function runPair({
  openPort,
  forget = false,
  file = defaultPairKeyFile(),
  say = console.log,
  makeKey = () => randomBytes(32),
  makeNonce,
  helloMs = 10_000,
  answerMs = 40_000,
  resendMs = RESEND_MS,
  verifyMs = 5000,
  retryMs = 1000,
}) {
  if (!file) throw new Error('there is nowhere to keep a pairing key: %APPDATA% is not set');
  const linkOptions = { openPort, retryMs, ...(makeNonce ? { makeNonce } : {}) };
  const link = new Link({ ...linkOptions, pairing: true });
  link.on('status', (s) => say(`[link] ${s}`));
  let reply;
  let key = null;
  try {
    const up = arrivesWithin(link, 'hello', helloMs);
    await link.start();
    if (!(await up)) throw new Error(pick(`${helloMs / 1000} 秒内没有手表回答：插好线了吗？手表上运行的是 walkie 吗？`, `no walkie answered within ${helloMs / 1000} s: is it plugged in and running walkie?`));
    if (forget) {
      say(pick('在手表上按正面键，让它忘掉这台电脑（侧键是拒绝）。', 'Press the front key on walkie to let it forget this PC (the side key refuses).'));
    } else {
      try {
        key = loadPairCandidate({ file }); // an earlier attempt that never heard back: the same key again
      } catch {
        discardPairCandidate({ file });
      }
      key ??= makeKey();
      writePairCandidate(key, { file });
      say(pick(`手表上显示的数字应该是 ${pairNumber(key)}。`, `The number on walkie should be ${pairNumber(key)}.`));
      say(pick('数字一样就在手表上按正面键同意（侧键是拒绝）。手表会等 30 秒。', 'Press the front key on walkie to accept this PC (the side key refuses). walkie waits 30 s.'));
    }
    const op = forget ? PAIR_OP.FORGET : PAIR_OP.SET;
    reply = await ask(link, op, forget ? pairForgetPayload() : pairSetPayload(key), { resendMs, answerMs });
  } finally {
    link.close();
  }
  if (reply === null) {
    say(pick(`手表没有回答。再运行一次 \`walkie pair${forget ? ' --forget' : ''}\`${forget ? '' : '，会用同一把密钥，手表已经收下的话也不会丢'}。`, `No answer from walkie. Run \`walkie pair${forget ? ' --forget' : ''}\` again${forget ? '' : ': the same key is offered again, so a key walkie did take is not lost'}.`));
    return { outcome: 'no-answer' };
  }
  if (reply.op === PAIR_OP.DENIED) {
    if (!forget) discardPairCandidate({ file });
    say(pick('手表没有同意：按了侧键，或者过了 30 秒。什么都没变。', 'walkie refused: the side key was pressed, or 30 s went by. Nothing changed.'));
    return { outcome: 'denied' };
  }
  if (forget) {
    forgetPairKey({ file });
    say(pick('手表忘掉了配对密钥，这台电脑也删掉了自己的那份。', 'walkie no longer holds a pairing key, and this PC has let go of its key.'));
    return { outcome: 'forgotten' };
  }
  commitPairKey({ file });
  const sealed = new Link({ ...linkOptions, master: key });
  try {
    const up = arrivesWithin(sealed, 'hello', verifyMs);
    await sealed.start();
    if (await up) {
      say(pick('配对好了。已经用新密钥加密连上手表，确认没问题。', 'Paired. A sealed link to walkie came up with the new key: verified.'));
      return { outcome: 'paired' };
    }
  } finally {
    sealed.close();
  }
  say(pick('手表收下了密钥，但是用它加密连接没有成功。再运行一次 `walkie pair`。', 'walkie accepted the key, but a sealed link with it did not come up. Run `walkie pair` again.'));
  return { outcome: 'unverified' };
}
