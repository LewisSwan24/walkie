// One day as a line of time for each project, with a block for every piece of work Claude did in it. Pointing at a block, or going to it with
// Tab, says when it was, how long it took and what came of it.
const HOUR = 3_600_000;
const LEAST = 3; // hours shown, however short the day was
const STEPS = [1, 2, 3, 4, 6]; // hours between the marks

// work: [{project, at (its end), ms, voice}]. {from, to, step, rows: [{project, ms, blocks: [{from, to, voice}]}]}, or null for a day without any.
export function layOut(work) {
  const all = work.map((e) => ({ project: e.project, to: Date.parse(e.at), from: Date.parse(e.at) - (e.ms ?? 0), voice: e.voice ?? '' })).sort((a, b) => a.from - b.from);
  if (!all.length) return null;
  const midnight = new Date(all.at(-1).to).setHours(0, 0, 0, 0);
  const first = new Date(Math.max(midnight, all[0].from)).setMinutes(0, 0, 0);
  const end = Math.max(...all.map((b) => b.to));
  let to = new Date(end).setMinutes(0, 0, 0) + (new Date(end).getMinutes() || new Date(end).getSeconds() ? HOUR : 0);
  let from = first;
  while (to - from < LEAST * HOUR) {
    if (from - HOUR >= midnight) from -= HOUR;
    else to += HOUR;
  }
  const rows = new Map();
  for (const b of all) {
    const row = rows.get(b.project) ?? { project: b.project, ms: 0, blocks: [] };
    row.blocks.push({ from: Math.max(from, b.from), to: b.to, voice: b.voice });
    row.ms += b.to - b.from;
    rows.set(b.project, row);
  }
  const step = STEPS.find((s) => (to - from) / HOUR / s <= 8) ?? 6;
  return { from, to, step, rows: [...rows.values()].sort((a, b) => b.ms - a.ms) };
}

// load(day): the work of a day, 'yyyy-mm-dd'. open(project, day): shows it in the history.
export function createTimeline({ box, el, w, span, lang, load, open }) {
  let back = 0; // days before today
  let asked = 0;
  const locale = () => (lang() === 'en' ? 'en-GB' : 'zh-CN');
  const time = (t) => new Date(t).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', hour12: false });

  async function draw() {
    const mine = ++asked;
    const day = new Date();
    day.setDate(day.getDate() - back);
    const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    const plan = layOut(await load(key));
    if (mine !== asked) return; // they went on to another day meanwhile
    const place = (t) => `${(100 * (t - plan.from)) / (plan.to - plan.from)}%`;
    const tip = el('div', { className: 'tip', hidden: true });

    const block = (b) => {
      const about = `${time(b.from)}–${time(b.to)}, ${span(b.to - b.from)}`;
      const button = el('button', { type: 'button', className: 'block', ariaLabel: `${about}. ${b.voice}` });
      button.style.left = place(b.from);
      button.style.width = `${(100 * (b.to - b.from)) / (plan.to - plan.from)}%`;
      const show = () => {
        tip.replaceChildren(el('strong', { textContent: about }), el('div', { textContent: b.voice }));
        tip.hidden = false;
        const room = tip.parentElement.clientWidth - tip.offsetWidth;
        const middle = button.getBoundingClientRect().left - tip.parentElement.getBoundingClientRect().left + button.offsetWidth / 2;
        tip.style.left = `${Math.max(0, Math.min(room, middle - tip.offsetWidth / 2))}px`;
      };
      const hide = () => {
        tip.hidden = true;
      };
      for (const e of ['pointerenter', 'focus']) button.addEventListener(e, show);
      for (const e of ['pointerleave', 'blur']) button.addEventListener(e, hide);
      return button;
    };
    const marks = [];
    if (plan) {
      for (let t = plan.from; t <= plan.to; t += plan.step * HOUR) {
        const m = el('span', { textContent: `${new Date(t).getHours()}:00` });
        m.style.left = place(t);
        marks.push(m);
      }
    }
    const turn = (by, label, off) => el('button', { type: 'button', className: 'quiet', textContent: label, disabled: off, onclick: () => {
      back += by;
      void draw().catch(() => {});
    } });
    box.replaceChildren(
      el('div', { className: 'row' },
        el('h3', { textContent: w('timelineTitle') }),
        turn(1, w('timelineBefore'), back >= 29),
        el('span', { className: 'muted', textContent: day.toLocaleDateString(locale(), { weekday: 'short', month: 'long', day: 'numeric' }) }),
        turn(-1, w('timelineAfter'), back === 0),
      ),
      plan
        ? el('div', { className: 'times' },
            ...plan.rows.map((r) => el('div', { className: 'lane' },
              el('button', { type: 'button', className: 'file', textContent: r.project, title: span(r.ms), onclick: () => open(r.project, key) }),
              el('div', { className: 'track' }, ...r.blocks.map(block)),
            )),
            el('div', { className: 'lane', ariaHidden: 'true' }, el('span', {}), el('div', { className: 'marks' }, ...marks)),
            tip,
          )
        : el('p', { className: 'muted', textContent: w('timelineNone') }),
    );
  }
  return { draw };
}
