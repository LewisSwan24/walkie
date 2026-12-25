// The start of a day in a few sentences: what they are to be reminded of today, what is not committed, what waits unread, and where the last
// conversation stopped. Said when they ask, or by itself once a day at a time they set on the page.
import { digest } from '../history/digest.js';
import { pick, plural } from '../i18n.js';

const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const LATE_MS = 3 * 3_600_000; // after this the morning is over, and it is not said by itself
const LOOK_MS = 30_000;
const pad = (n) => String(n).padStart(2, '0');

// changes(project): readChanges. unread(project): whether an answer waits. ready(): whether it would be heard now.
export function createBrief({ projects, active, reminders, history, changes, unread, tell, ready, store, now = () => new Date() }) {
  const get = () => (TIME.test(store.pref?.('briefAt') ?? '') ? store.pref('briefAt') : '');

  async function make() {
    const today = now().toDateString();
    const due = reminders.list().filter((r) => new Date(r.at).toDateString() === today);
    const states = await Promise.all(projects().map(async (name) => ({ name, n: (await changes(name).catch(() => ({ ok: false }))).files?.length ?? 0 })));
    const dirty = states.filter((s) => s.n);
    const fresh = projects().filter(unread);
    const last = history.find({ project: active(), kind: 'reply', limit: 1 })[0];
    const at = (r) => {
      const d = new Date(r.at);
      return `${d.getHours()}:${pad(d.getMinutes())}`;
    };
    // On a Monday the last seven days come first.
    const week = now().getDay() === 1 ? digest(history, 7, now()) : {};
    const voice = [
      week.screen ? week.voice : '',
      due.length ? pick(`今天有 ${due.length} 个提醒，下一个是 ${at(due[0])}${due[0].about ? `，${due[0].about}` : ''}。`, `${plural(due.length, 'reminder')} today, the next at ${at(due[0])}${due[0].about ? `: ${due[0].about}` : ''}.`) : pick('今天没有提醒。', 'No reminders today.'),
      dirty.length ? pick(`${dirty.map((s) => s.name).slice(0, 3).join('、')} 还有没提交的改动。`, `Not committed yet: ${dirty.map((s) => s.name).slice(0, 3).join(', ')}.`) : '',
      fresh.length ? pick(`${fresh.slice(0, 3).join('、')} 有新回答。`, `New answers in ${fresh.slice(0, 3).join(', ')}.`) : '',
      last?.voice ? pick(`${active()} 上次说到：${last.voice}`, `${active()} left off with: ${last.voice}`) : '',
    ].filter(Boolean).join(pick('', ' '));
    const screen = [...due.map((r) => `${at(r)} ${r.about}`), ...dirty.map((s) => `${s.name} · ${pick(`${s.n} 个文件没提交`, `${plural(s.n, 'file')} not committed`)}`), ...fresh.map((n) => `${n} · ${pick('有新回答', 'a new answer')}`), last?.voice ? `${active()}: ${last.voice}` : ''].filter(Boolean).join('\n');
    // The same as rows: what each leads to is for the turn to know.
    const rows = [
      ...due.map((r) => ({ kind: 'reminder', label: r.about || pick('提醒', 'Reminder'), detail: at(r) })),
      ...fresh.map((name) => ({ kind: 'answer', name, label: name, detail: pick('有新回答', 'new answer') })),
      ...dirty.map((s) => ({ kind: 'changes', name: s.name, label: s.name, detail: pick(`${s.n} 个文件没提交`, `${s.n} not committed`) })),
    ];
    return { voice, screen: [week.screen, screen].filter(Boolean).join('\n\n') || voice, rows, week: week.screen ?? '' };
  }

  let busy = false;
  async function look() {
    const m = TIME.exec(get());
    const t = now();
    if (!m || busy || store.pref?.('briefDay') === t.toDateString()) return;
    const at = new Date(t.getFullYear(), t.getMonth(), t.getDate(), Number(m[1]), Number(m[2])).getTime();
    if (t.getTime() < at || t.getTime() - at > LATE_MS || !ready()) return;
    busy = true;
    try {
      store.setPref?.('briefDay', t.toDateString());
      tell(await make());
    } finally {
      busy = false;
    }
  }
  const timer = setInterval(() => void look().catch(() => {}), LOOK_MS);
  timer.unref?.();

  return {
    make,
    get,
    // '' switches it off.
    set(at) {
      if (at !== '' && !TIME.test(at ?? '')) throw new Error(pick('时间写成 9:00 这样', 'write a time as 9:00'));
      store.setPref?.('briefAt', at);
      const m = TIME.exec(at);
      const t = now();
      // Set for a time that is over today, it begins tomorrow.
      if (m && t.getHours() * 60 + t.getMinutes() >= Number(m[1]) * 60 + Number(m[2])) store.setPref?.('briefDay', t.toDateString());
    },
    close: () => clearInterval(timer),
  };
}
