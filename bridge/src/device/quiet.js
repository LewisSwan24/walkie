// Quiet hours: between two times of day nothing is read out and nothing rings, on the S3's side too. Requests and answers still show on its
// screen, and what they ask to hear again is said.
import { pick } from '../i18n.js';

const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const minutes = (text) => {
  const m = TIME.exec(text ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

export function createQuiet({ store, now = () => new Date() }) {
  const listeners = new Set();
  let was = false;
  let until = Number(store.pref?.('quietUntil')) || 0; // quiet for a while, whatever the hour

  const get = () => ({
    on: store.pref?.('quiet') === true,
    from: minutes(store.pref?.('quietFrom')) === null ? '23:00' : store.pref('quietFrom'),
    to: minutes(store.pref?.('quietTo')) === null ? '08:00' : store.pref('quietTo'),
  });

  function active() {
    if (now().getTime() < until) return true;
    const { on, from, to } = get();
    if (!on) return false;
    const t = now();
    const at = t.getHours() * 60 + t.getMinutes();
    const [a, b] = [minutes(from), minutes(to)];
    return a === b ? true : a < b ? at >= a && at < b : at >= a || at < b;
  }

  function look() {
    if (active() === was) return;
    was = !was;
    for (const fn of listeners) fn(was);
  }
  const timer = setInterval(look, 15_000);
  timer.unref?.();
  was = active();

  return {
    active,
    get,
    set({ on, from, to }) {
      if (from !== undefined && minutes(from) === null) throw new Error(pick('时间写成 23:00 这样', 'write a time as 23:00'));
      if (to !== undefined && minutes(to) === null) throw new Error(pick('时间写成 8:00 这样', 'write a time as 8:00'));
      if (from !== undefined) store.setPref?.('quietFrom', from);
      if (to !== undefined) store.setPref?.('quietTo', to);
      if (on !== undefined) store.setPref?.('quiet', on === true);
      look();
    },
    // Quiet until then (a Date), or no longer when it is null. A restart keeps it.
    until(at) {
      until = at?.getTime() ?? 0;
      if (until || store.pref?.('quietUntil')) store.setPref?.('quietUntil', until);
      look();
    },
    // When that ends, or null.
    ends: () => (now().getTime() < until ? new Date(until) : null),
    // fn(active) when quiet begins or ends.
    onChange: (fn) => listeners.add(fn),
    close: () => clearInterval(timer),
  };
}
