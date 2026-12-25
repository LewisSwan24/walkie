// Ctrl+K: everything the page can go to or do, found by typing a part of it. page.js says what there is; this shows it and runs the pick.
const MOST = 12;

// What fits, the best first: the words begin with it, then hold it, then hold every part of it.
export function fitting(items, query) {
  const q = query.trim().toLowerCase();
  if (!q) return items.slice(0, MOST);
  const parts = q.split(/\s+/);
  const rank = ({ label, about = '' }) => {
    const l = label.toLowerCase();
    if (l.startsWith(q)) return 0;
    if (l.includes(q)) return 1;
    const all = `${l} ${about.toLowerCase()}`;
    return parts.every((p) => all.includes(p)) ? 2 : 9;
  };
  return items.map((item, i) => ({ item, i, r: rank(item) })).filter((x) => x.r < 9).sort((a, b) => a.r - b.r || a.i - b.i).slice(0, MOST).map((x) => x.item);
}

// dialog holds an input and a list. items(): [{label, about, run}]. none(): the words for nothing found. more(query): what has to be asked for, the
// same, shown after the others.
export function createPalette({ dialog, input, list, items, none, more = null }) {
  let late = { q: '', of: [] };
  let timer = null;
  function ask() {
    clearTimeout(timer);
    const q = input.value.trim();
    if (!more || q.length < 2) return;
    timer = setTimeout(async () => {
      const of = await more(q).catch(() => []);
      if (!dialog.open || input.value.trim() !== q) return; // they typed on
      late = { q, of };
      draw(at);
    }, 150);
  }
  let all = [];
  let shown = [];
  let at = 0;
  const id = (i) => `${list.id}-${i}`;
  function mark() {
    [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === at)));
    if (shown.length) input.setAttribute('aria-activedescendant', id(at));
    else input.removeAttribute('aria-activedescendant');
    list.children[at]?.scrollIntoView({ block: 'nearest' });
  }
  function run(item) {
    dialog.close();
    item?.run();
  }
  function draw(keep = 0) {
    shown = [...fitting(all, input.value), ...(late.q === input.value.trim() ? late.of : [])];
    at = Math.min(keep, Math.max(0, shown.length - 1));
    list.replaceChildren(
      ...shown.map((item, i) => {
        const li = Object.assign(document.createElement('li'), { id: id(i), role: 'option' });
        li.append(Object.assign(document.createElement('span'), { className: 'name', textContent: item.label }));
        if (item.about) li.append(Object.assign(document.createElement('span'), { className: 'doing', textContent: item.about }));
        li.addEventListener('click', () => run(item));
        li.addEventListener('pointermove', () => {
          if (at === i) return;
          at = i;
          mark();
        });
        return li;
      }),
    );
    if (!shown.length) list.append(Object.assign(document.createElement('li'), { className: 'muted', role: 'presentation', textContent: none() }));
    mark();
  }
  input.addEventListener('input', () => (draw(), ask()));
  input.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && shown.length) {
      e.preventDefault();
      at = (at + step + shown.length) % shown.length;
      mark();
    } else if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      if (shown.length) run(shown[at]);
    }
  });
  return {
    open() {
      all = items();
      input.value = '';
      dialog.showModal();
      draw();
      input.focus();
    },
  };
}
