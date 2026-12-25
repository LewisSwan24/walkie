// The last days as columns: how long Claude worked, how many answers there were, or what they cost. One measure at a time, on one axis. The table
// under it has every number, and pointing at a day, or going to it with the arrow keys, shows that day's three.
const MINUTE = 60_000;
const CLOCK = [5, 10, 20, 30, 60, 120, 240, 360, 480, 720, 960, 1440, 2880]; // minutes that are easy to halve
const DAYS = 14;
const NAMES = { ms: 'time', replies: 'replies', costUsd: 'cost' };

// The top of the axis: the first easy number that is not less than the most there is.
export function topOf(most, measure) {
  if (measure === 'ms') return (CLOCK.find((m) => m * MINUTE >= most) ?? Math.ceil(most / MINUTE / 1440) * 1440) * MINUTE;
  if (measure === 'replies' && most <= 2) return 2;
  const ten = 10 ** Math.floor(Math.log10(most || 1));
  const steps = measure === 'replies' && ten === 1 ? [2, 4, 6, 8, 10] : [1, 2, 4, 5, 10];
  return steps.map((s) => s * ten).find((s) => s >= most - 1e-9);
}

// Every one of the last `n` days, the oldest first, with nothing for those without an answer.
export function everyDay(days, n, now = new Date()) {
  const by = new Map(days.map((d) => [d.day, d]));
  return Array.from({ length: n }, (_, i) => {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() - n + 1 + i);
    const day = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
    return { replies: 0, ms: 0, costUsd: 0, ...by.get(day), day, at };
  });
}

// box: where it goes. w and span: the page's words and lengths of time. lang(): zh or en.
export function createChart({ box, el, w, span, lang }) {
  let measure = 'ms';
  let drawn = '';
  let last = [];
  const say = (d, m) => (m === 'ms' ? (d.ms ? span(d.ms) : '0') : m === 'replies' ? String(d.replies) : `$${d.costUsd.toFixed(2)}`);
  const dated = (d, options) => d.at.toLocaleDateString(lang() === 'en' ? 'en-GB' : 'zh-CN', options);

  function draw(days) {
    last = days;
    const list = everyDay(days, DAYS);
    const now = JSON.stringify([lang(), measure, list.map((d) => [d.day, d.replies, d.ms, d.costUsd])]);
    box.hidden = days.length < 2; // one day is no course
    if (now === drawn || box.hidden) return;
    drawn = now;
    const most = Math.max(...list.map((d) => d[measure]));
    const top = topOf(most, measure);
    const highest = most ? list.findLastIndex((d) => d[measure] === most) : -1;
    const tip = el('div', { className: 'tip', hidden: true });

    const columns = list.map((d, i) => {
      const bar = el('span', { className: 'bar' }, i === highest ? el('span', { className: 'cap', textContent: say(d, measure) }) : null);
      bar.style.height = `${(100 * d[measure]) / top}%`;
      const all = Object.entries(NAMES).map(([m, name]) => `${w(name)} ${say(d, m)}`).join(', ');
      const li = el('li', { tabIndex: i === list.length - 1 ? 0 : -1, ariaLabel: `${dated(d, { month: 'long', day: 'numeric' })}: ${all}` },
        el('span', { className: 'plot' }, bar),
        el('span', { className: 'day', textContent: i % 2 ? String(d.at.getDate()) : '' }),
      );
      const show = () => {
        tip.replaceChildren(
          el('strong', { textContent: say(d, measure) }),
          el('span', { className: 'muted', textContent: ` ${dated(d, { weekday: 'short', month: 'short', day: 'numeric' })}` }),
          ...Object.keys(NAMES).filter((m) => m !== measure).map((m) => el('div', {}, `${say(d, m)} `, el('span', { className: 'muted', textContent: w(NAMES[m]) }))),
        );
        tip.hidden = false;
        const room = tip.parentElement.clientWidth - tip.offsetWidth;
        const middle = li.offsetLeft + li.parentElement.offsetLeft + li.offsetWidth / 2;
        tip.style.left = `${Math.max(0, Math.min(room, middle - tip.offsetWidth / 2))}px`;
      };
      const hide = () => {
        tip.hidden = true;
      };
      li.addEventListener('pointerenter', show);
      li.addEventListener('pointerleave', hide);
      li.addEventListener('focus', show);
      li.addEventListener('blur', hide);
      li.addEventListener('keydown', (e) => {
        const to = columns[i + ({ ArrowLeft: -1, ArrowRight: 1 }[e.key] ?? NaN)];
        if (!to) return;
        e.preventDefault();
        li.tabIndex = -1;
        to.tabIndex = 0;
        to.focus();
      });
      return li;
    });

    const choose = el('select', { ariaLabel: w('chartWhat') }, ...Object.entries(NAMES).map(([m, name]) => el('option', { value: m, textContent: w(name) })));
    choose.value = measure;
    choose.addEventListener('change', () => {
      measure = choose.value;
      draw(last);
      box.querySelector('select').focus();
    });
    const line = (share) => {
      const l = el('div', { className: 'line' }, el('span', { textContent: share ? say({ [measure]: top * share }, measure) : '0' }));
      l.style.bottom = `${share * 100}%`;
      return l;
    };
    box.replaceChildren(
      el('div', { className: 'row' }, el('h3', { textContent: w('chartTitle') }), choose),
      el('div', { className: 'columns' }, el('div', { className: 'lines', ariaHidden: 'true' }, line(0), line(0.5), line(1)), el('ul', {}, ...columns), tip),
    );
  }
  return { draw };
}
