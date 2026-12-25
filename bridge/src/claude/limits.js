// How much of the Claude subscription's windows is used, as claude itself reports it while it works (its rate_limit_event). Nothing is asked
// for: before the first answer of the day there is nothing to show.
import { pick, strings } from '../i18n.js';

const T = strings({
  hours: ['5 小时额度', '5-hour limit'],
  week: ['一周额度', 'Weekly limit'],
  near: [(name, percent, at) => `${name}用了 ${percent}%，${at} 重置。`, (name, percent, at) => `${percent}% of the ${name.toLowerCase()} is used. It resets at ${at}.`],
  pace: [(at) => `照现在的速度，${at} 就会用完。`, (at) => `At this pace it runs out at ${at}.`],
  out: [(name, at) => `${name}用完了，${at} 重置。`, (name, at) => `The ${name.toLowerCase()} is used up. It resets at ${at}.`],
});
const WARN_AT = [0.8, 0.95];
const LOOK_BACK = { hours: 60 * 60_000, week: 24 * 3_600_000 }; // the pace is that of the last hour, and of the last day
const LEAST_MS = { hours: 10 * 60_000, week: 3 * 3_600_000 }; // less than this tells no pace
const LEAST_USED = 0.02;
const pad = (n) => String(n).padStart(2, '0');

export function resetText(seconds, now = new Date()) {
  const d = new Date(seconds * 1000);
  const time = `${d.getHours()}:${pad(d.getMinutes())}`;
  return d.toDateString() === now.toDateString() ? time : `${d.getMonth() + 1}-${d.getDate()} ${time}`;
}

const windowOf = (w) => (w && Number.isFinite(w.utilization) && Number.isFinite(w.resetsAt) ? { used: Math.max(0, Math.min(1, w.utilization)), resetsAt: w.resetsAt } : null);

export function createLimits({ now = () => new Date() } = {}) {
  let state = { hours: null, week: null };
  const seen = { hours: [], week: [] }; // {t, used, resetsAt} as they were reported, the oldest first
  // When a window will be used up at the pace of late, or null when it is reset before that, or too little is known.
  function runsOut(name, w) {
    const list = seen[name];
    if (list.length < 2 || w.used >= 1) return null;
    const [a, b] = [list[0], list.at(-1)];
    if (b.t - a.t < LEAST_MS[name] || b.used - a.used < LEAST_USED) return null;
    const at = b.t + ((1 - b.used) * (b.t - a.t)) / (b.used - a.used);
    return at < w.resetsAt * 1000 && at > now().getTime() ? at / 1000 : null;
  }
  const warned = new Map(); // window and its reset -> the highest warning given

  return {
    // What claude printed. Gives a line to tell them when a window has just passed a mark, and null otherwise.
    take(info) {
      const windows = info?.unifiedWindows;
      if (windows === null || typeof windows !== 'object') return null;
      state = { hours: windowOf(windows.five_hour) ?? state.hours, week: windowOf(windows.seven_day) ?? state.week };
      for (const [name, w] of Object.entries(state)) {
        if (!w) continue;
        const t = now().getTime();
        seen[name] = [...seen[name].filter((s) => s.resetsAt === w.resetsAt && t - s.t <= LOOK_BACK[name]), { t, used: w.used, resetsAt: w.resetsAt }];
      }
      for (const [name, w] of Object.entries(state)) {
        if (!w) continue;
        const key = `${name}:${w.resetsAt}`;
        const mark = WARN_AT.filter((m) => w.used >= m).at(-1) ?? 0;
        if (mark <= (warned.get(key) ?? 0)) continue;
        warned.set(key, mark);
        return w.used >= 1 ? T.out(T[name], resetText(w.resetsAt, now())) : T.near(T[name], Math.round(w.used * 100), resetText(w.resetsAt, now()));
      }
      return null;
    },
    // [{name, percent, resets}] of the windows that have not been reset since.
    all() {
      const t = now();
      return Object.entries(state).filter(([, w]) => w && w.resetsAt * 1000 > t.getTime()).map(([name, w]) => ({ id: name, name: T[name], percent: Math.round(w.used * 100), resets: resetText(w.resetsAt, t), out: runsOut(name, w) === null ? null : resetText(runsOut(name, w), t) }));
    },
    nextReset() {
      const t = now().getTime();
      const full = Object.values(state).filter((w) => w && w.resetsAt * 1000 > t).sort((a, b) => b.used - a.used)[0];
      return full && full.used >= 0.95 ? new Date(full.resetsAt * 1000) : null;
    },
    say() {
      const list = this.all();
      return list.map((w) => `${T.near(w.name, w.percent, w.resets)}${w.out ? `${pick('', ' ')}${T.pace(w.out)}` : ''}`).join(pick('', ' '));
    },
  };
}
