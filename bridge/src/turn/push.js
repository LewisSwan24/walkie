// A note to their phone while the watch is out of reach: a request that waits, a question, a finished answer. It goes as plain text by POST to an
// address of theirs, which is what ntfy and most web hooks take. Off until they give an address. Only the kind and the project's name leave the
// PC, unless they switch the details on. It goes one way: nothing can be answered from there.
import { pick } from '../i18n.js';

const AFTER_MS = 15_000; // the watch may only be changing from USB to the relay, and an answer on the PC may come first
const TIMEOUT_MS = 10_000;
const MAX = 300;
const MAX_ANSWER = 1200; // of an answer they ask for: three bytes a character still fit in one ntfy message

// The address as it is kept, '' for none, or null when it cannot be used. What is said may be private, so it goes over https or stays here.
export function pushUrl(text) {
  const t = String(text ?? '').trim();
  if (!t) return '';
  try {
    const u = new URL(t);
    const here = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
    return t.length <= 300 && !u.username && !u.password && (u.protocol === 'https:' || (here && u.protocol === 'http:')) ? u.href : null;
  } catch {
    return null;
  }
}

export function createPush({ manager, approvals, questions, store, connected, quiet = () => false, log = () => {}, fetch = globalThis.fetch, afterMs = AFTER_MS }) {
  const url = () => pushUrl(store.pref?.('pushUrl')) || '';
  const details = () => store.pref?.('pushDetails') === true;
  const waiting = new Set();
  let asked = ''; // the last request told of: one is shown again when the rules change

  async function send(text, max = MAX) {
    const res = await fetch(url(), { method: 'POST', body: Array.from(text).slice(0, max).join(''), headers: { 'content-type': 'text/plain; charset=utf-8' }, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
    await res.body?.cancel();
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  }
  // still: whether there is anything to say by the time it goes.
  function later(still, line, more) {
    if (!url() || connected()) return;
    const t = setTimeout(async () => {
      waiting.delete(t);
      if (!url() || connected() || quiet() || !still()) return;
      try {
        await send(details() && more ? `${line}\n${more}` : line);
      } catch (err) {
        log(`[push] not sent: ${err.cause?.code ?? err.message}`); // the address is not written down: whoever has it can read along
      }
    }, afterMs);
    t.unref?.();
    waiting.add(t);
  }
  const once = (id, fn) => {
    if (asked === id) return;
    asked = id;
    fn();
  };
  approvals.on('show', (a) => once(`a${a.id}`, () => later(() => approvals.current()?.id === a.id, pick(`${a.project ?? manager.project()}：有一个请求等你回答`, `${a.project ?? manager.project()}: a request waits for you`), `${a.tool}: ${a.preview}`)));
  questions.on('show', (q) => once(`q${q.id}`, () => later(() => questions.current()?.id === q.id, pick(`${q.project ?? manager.project()}：Claude 有问题问你`, `${q.project ?? manager.project()}: Claude has a question`), q.questions?.[0]?.question)));
  manager.on('reply', (r) => r.kind !== 'compact' && later(() => true, pick(`${r.project}：Claude 做完了`, `${r.project}: Claude is done`), r.voice || r.screen || r.text));

  return {
    // For the page: the host alone, since the rest of the address is as good as a password.
    get: () => ({ host: url() ? new URL(url()).host : '', details: details() }),
    set(text) {
      const u = pushUrl(text);
      if (u === null) return false;
      store.setPref?.('pushUrl', u);
      return true;
    },
    setDetails: (on) => store.setPref?.('pushDetails', on === true),
    // An answer they asked for in words, all of it that fits, whether the watch is in reach or not. False when no address is set.
    async answer(project, text) {
      if (!url()) return false;
      await send(`${project}\n${text}`, MAX_ANSWER);
      return true;
    },
    test: () => send(pick('walkie：手表连不上时，消息会发到这里。', 'walkie: messages come here while the watch is out of reach.')),
    close: () => waiting.forEach(clearTimeout),
  };
}
