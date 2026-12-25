// "还要多久": how long Claude has been at it, and what can honestly be guessed from that. With a to-do list it is the pace so far; without one it is
// how long the answers here have usually taken. With too little to go by it only says how long it has been.
import { pick, plural } from '../i18n.js';

const FEW = 5; // answers to have an idea of what is usual
const minutes = (ms) => Math.max(1, Math.round(ms / 60_000));
const spell = (ms) => (ms < 55_000 ? pick('不到一分钟', 'under a minute') : pick(` ${minutes(ms)} 分钟`, plural(minutes(ms), 'minute')));

// How long ago, as a sentence of its own.
export const sinceSaid = (ms) => (ms < 55_000 ? pick('刚刚跑的。', 'That was just now. ') : ms < 90 * 60_000 ? pick(`${minutes(ms)} 分钟前跑的。`, `That was ${plural(minutes(ms), 'minute')} ago. `) : pick(`${Math.round(ms / 3_600_000)} 小时前跑的。`, `That was ${plural(Math.round(ms / 3_600_000), 'hour')} ago. `));

// p: the project as manager.overview() gives it. times: how long its last answers took, in ms.
export function howLong(p, times, now = Date.now()) {
  if (!p?.busy) return pick('现在没有在做的事。', 'Nothing is being done right now.');
  const gone = now - p.startedAt;
  const so = pick(`已经做了${spell(gone)}。`, `It has been at it for ${spell(gone)}.`);
  const { done = 0, total = 0 } = p.todo ?? {};
  if (total && done >= total) return `${so}${pick('清单都做完了，应该快好了。', ' The list is done, so it should be close.')}`;
  if (done) {
    const left = (gone / done) * (total - done);
    return `${so}${pick(`清单做完了 ${done}/${total}，照这个速度大概还要${spell(left)}。`, ` ${done} of ${total} on its list are done. At this pace about ${spell(left)} more.`)}`;
  }
  const usual = [...times].filter((t) => t > 0).sort((a, b) => a - b);
  if (usual.length < FEW) return so;
  const middle = usual[Math.floor(usual.length / 2)];
  return `${so}${gone < middle ? pick(`这里的回答一般要${spell(middle)}。`, ` Answers here usually take ${spell(middle)}.`) : pick(`已经比平时久了，这里一般要${spell(middle)}。`, ` That is longer than usual: answers here take about ${spell(middle)}.`)}`;
}
