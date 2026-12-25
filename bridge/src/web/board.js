// The board: the whole screen as something to glance at from across the room, for a second monitor. The time, what every project is doing, and
// above all whether something waits on the wrist. It shows what the page knows already, says nothing of what was asked or answered, and any key
// or click leaves it.
export function createBoard({ dialog, el, w, span, clock, look }) {
  let timer = null;
  let lock = null; // keeps this screen on, where the browser can

  const tile = (p) => {
    const todo = p.todo;
    const [state, says] = p.busy ? ['busy', `${w('busy')}${p.startedAt ? ` · ${span(Date.now() - p.startedAt)}` : ''}`] : p.unread ? ['news', w('boardNews')] : p.tests?.failed ? ['bad', `${w('tests')} ${w('testsBad', { n: p.tests.failed })}`] : ['', w('idle')];
    return el('li', { className: `tile ${state}` },
      el('h3', { textContent: p.name }),
      el('p', { className: 'says', textContent: says }),
      p.busy && todo?.total ? el('progress', { max: todo.total, value: todo.done, ariaLabel: w('todo') }) : null,
      el('p', { className: 'muted', textContent: p.busy ? (todo?.now || p.summary || p.tool || '') : '' }),
    );
  };

  function draw() {
    const s = look();
    if (!s || !dialog.open) return;
    const waits = Boolean(s.approval || s.question);
    const next = [...(s.reminders ?? [])].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0];
    dialog.classList.toggle('waits', waits);
    dialog.replaceChildren(
      el('div', { className: 'top' },
        el('p', { className: 'time', textContent: clock(new Date()) }),
        el('p', { className: 'what', role: 'status', textContent: waits ? w('tabWaits') : s.projects.some((p) => p.busy) ? w('busy') : w('boardQuiet') }),
      ),
      el('ul', {}, ...s.projects.map(tile)),
      el('p', { className: 'foot muted', textContent: [
        s.device.connected ? `${w('connected')}${Number.isInteger(s.device.battery) ? ` ${s.device.battery}%` : ''}` : w('noWalkie'),
        s.cut?.length ? `${w('cutTitle')} ${s.cut.map((c) => c.project).join(', ')}` : '',
        s.missed?.length ? w('boardMissed', { n: s.missed.length }) : '',
        s.notes?.length ? w('boardNotes', { n: s.notes.length }) : '',
        s.queue?.items.length ? w('boardQueue', { n: s.queue.items.length }) : '',
        next ? `${clock(next.at)} ${next.about}` : '',
        ...(s.limits ?? []).map((l) => `${l.name} ${l.percent}%`),
      ].filter(Boolean).join('  ·  ') }),
    );
  }

  async function open() {
    if (dialog.open) return;
    dialog.showModal();
    draw();
    timer = setInterval(draw, 10_000);
    await document.documentElement.requestFullscreen?.().catch(() => {}); // a dialog cannot be made full screen itself, and lies on top of it
    lock = await navigator.wakeLock?.request('screen').catch(() => null);
    if (!dialog.open) void lock?.release(); // left while it was asked for
  }
  dialog.addEventListener('close', () => {
    clearInterval(timer);
    void lock?.release().catch(() => {});
    lock = null;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  });
  dialog.addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', (e) => !['Control', 'Shift', 'Alt', 'Meta'].includes(e.key) && (e.preventDefault(), dialog.close()));
  document.addEventListener('fullscreenchange', () => !document.fullscreenElement && dialog.open && dialog.close());
  return { open, draw };
}
