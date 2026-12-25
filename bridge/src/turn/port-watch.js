// "3000 端口开了叫我": a ring once something answers on a port of this PC, or, asked the other way round, once nothing does any more. It looks at
// this PC only, for an hour at most.
import { portDigits } from '../desktop/ports.js';
import net from 'node:net';
import { strings } from '../i18n.js';

const EVERY = 2000;
const LONGEST = 60 * 60_000;
const MANY = 5;
const T = strings({
  up: [(p) => `${p} 端口开了。`, (p) => `Port ${p} is up.`],
  down: [(p) => `${p} 端口关了。`, (p) => `Port ${p} is down.`],
  willUp: [(p) => `好，${p} 端口一开就叫你，最多等一个小时。`, (p) => `I will call you as soon as port ${p} is up, for an hour at most.`],
  willDown: [(p) => `好，${p} 端口一关就叫你，最多等一个小时。`, (p) => `I will call you as soon as port ${p} is down, for an hour at most.`],
  isUp: [(p) => `${p} 端口已经开着了。`, (p) => `Port ${p} is up already.`],
  isDown: [(p) => `${p} 端口本来就没开。`, (p) => `Port ${p} is down already.`],
  late: [(p) => `等了一个小时，${p} 端口还是老样子，我不等了。`, (p) => `Nothing changed on port ${p} for an hour, so I stopped looking.`],
  many: ['同时等的端口太多了。', 'That is too many ports at once.'],
});

const CALL = '(?:了|之后|以后|好了?)?[，, ]*(?:就|再)?(?:叫|喊|通知|告诉|提醒)我(?:一声|一下)?';
const ZH = [new RegExp(`^(?:等|等到)?(?:端口 ?)?(\\d{2,5}) ?(?:端口)?(?:都)?(开|起来|启动|通|能用|能连|关|停|断)${CALL}$`), new RegExp(`^(?:等|等到)?(?:localhost|本地)[:： ]?(\\d{2,5}) ?(?:端口)?(开|起来|启动|通|能用|能连|关|停|断)${CALL}$`, 'i')];
const EN = /^(?:please )?(?:call|ring|tell|alert|notify) me when (?:port |localhost:)(\d{2,5}) (?:is |comes |goes )?(up|open|ready|running|answering|down|closed|free|gone)$/i;

// {port, up} or null.
export function readPortWatch(text) {
  const said = portDigits(text).trim().replace(/[。.!！]+$/u, '');
  const m = ZH.map((p) => p.exec(said)).find(Boolean) ?? EN.exec(said);
  const port = Number(m?.[1]);
  return port > 0 && port < 65536 ? { port, up: !/^(?:关|停|断|down|closed|free|gone)$/i.test(m[2]) } : null;
}

// Whether something answers there, on either kind of address: many development servers listen on ::1 only.
export function answers(port, { connect = (options) => net.connect(options), timeout = 1000 } = {}) {
  const one = (host) =>
    new Promise((resolve) => {
      const s = connect({ port, host });
      const done = (yes) => {
        clearTimeout(timer);
        s.destroy();
        resolve(yes);
      };
      const timer = setTimeout(done, timeout, false);
      s.once('connect', () => done(true));
      s.on('error', () => done(false));
    });
  return Promise.all([one('127.0.0.1'), one('::1')]).then((all) => all.includes(true));
}

// ring(): the sound. say(text): aloud, whatever the hour.
export function createPortWatch({ ring, say, look = answers, every = EVERY, longest = LONGEST, now = () => Date.now() }) {
  const waiting = new Map(); // "3000 up" -> its timer
  let closed = false;
  function next(key, port, up, until) {
    const timer = setTimeout(async () => {
      const is = await look(port).catch(() => !up);
      if (closed || !waiting.has(key)) return;
      if (is !== up && now() < until) return next(key, port, up, until);
      waiting.delete(key);
      if (is === up) ring();
      say(is === up ? (up ? T.up(port) : T.down(port)) : T.late(port));
    }, every);
    timer.unref?.();
    waiting.set(key, timer);
  }
  return {
    // Resolves the sentence to say.
    async want({ port, up }) {
      if ((await look(port)) === up) return up ? T.isUp(port) : T.isDown(port);
      const key = `${port} ${up}`;
      if (!waiting.has(key) && waiting.size >= MANY) return T.many;
      clearTimeout(waiting.get(key));
      next(key, port, up, now() + longest);
      return up ? T.willUp(port) : T.willDown(port);
    },
    close() {
      closed = true;
      for (const t of waiting.values()) clearTimeout(t);
      waiting.clear();
    },
  };
}
