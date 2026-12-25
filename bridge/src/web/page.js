import { createBoard } from './board.js';
import { createChart } from './chart.js';
import { createTimeline } from './timeline.js';
import { readDiff } from './diff.js';
import { misheard } from './heard.js';
import { linesOf } from './highlight.js';
import { createMarkdown } from './markdown.js';
import { outline } from './outline.js';
import { createPalette } from './palette.js';
import { createReview } from './review.js';
// The conversation page. It reads the bridge's event stream with fetch, not EventSource, because a phone shows its secret in a header.
// Nothing that Claude or a file wrote becomes markup: every piece of text goes in as text.
import { WORDS } from './words.js';

const $ = (id) => document.getElementById(id);
const token = document.querySelector('meta[name="walkie"]').content;
const fromLink = location.hash.slice(1);
if (fromLink && !token) {
  localStorage.setItem('walkie-link', fromLink);
  history.replaceState(null, '', location.pathname); // so that the secret is not in the bar when the screen is shown to someone
}
const secret = token ? '' : (fromLink || localStorage.getItem('walkie-link') || '');
const auth = secret ? { authorization: `Bearer ${secret}` } : {};

let state = null;
let lang = 'zh';
// The Chinese sentences have a space beside a name in Latin letters; a name in Chinese takes none: "发给我的网站".
const w = (key, values = {}) => (WORDS[lang][key] ?? key).replace(/((?<=\p{Script=Han}) )?\{(\w+)\}( (?=\p{Script=Han}))?/gu, (_, before = '', name, after = '') => {
  const v = String(values[name] ?? '');
  return `${/^\p{Script=Han}/u.test(v) ? '' : before}${v}${/\p{Script=Han}$/u.test(v) ? '' : after}`;
});
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
};
const clock = (at) => new Date(at).toLocaleTimeString(lang === 'en' ? 'en-GB' : 'zh-CN', { hour: '2-digit', minute: '2-digit' });
const dayClock = (at) => new Date(at).toLocaleString(lang === 'en' ? 'en-GB' : 'zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const span = (ms) => {
  const m = Math.round(ms / 60_000);
  if (m < 1) return lang === 'en' ? '<1 min' : '不到 1 分钟';
  const h = Math.floor(m / 60);
  return lang === 'en' ? `${h ? `${h} h ` : ''}${m % 60} min` : `${h ? `${h} 小时 ` : ''}${m % 60} 分钟`;
};

const markdown = createMarkdown({ el, onFile: (place) => void doing(() => showFile(place))(), codeTools: (text) => el('button', { type: 'button', className: 'copy', textContent: w('copy'), onclick: () => copy(text) }) });

// ---- talking to the bridge

// The browser says "Failed to fetch" when nobody answers; this says what that means.
async function reach(url, options) {
  try {
    return await fetch(url, options);
  } catch {
    throw new Error(w('noAnswer'));
  }
}
async function post(name, body = {}) {
  const res = await reach(`/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { 'x-walkie': token } : auth) }, body: JSON.stringify(body) });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { ok: false, reason: text.trim() };
  }
  if (!res.ok || data.ok === false) throw new Error(data.reason ?? res.status);
  return data;
}

let toastTimer = null;
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('toast').hidden = true), 3500);
}
// Runs a button's work; a failure is said, and never lost in the console.
const doing = (fn) => async (event) => {
  if (event?.type !== 'paste') event?.preventDefault?.();
  try {
    await fn(event);
  } catch (err) {
    toast(w('failed', { why: err.message }));
    if (state) render();
  }
};

async function copy(text, field = null) {
  try {
    await navigator.clipboard.writeText(text);
    toast(w('copied'));
  } catch {
    field?.select();
    toast(w('copyNo'));
  }
}

// ---- the conversation

const tools = new Map();
const nearEnd = () => innerHeight + scrollY >= document.body.scrollHeight - 160;

function put(node) {
  const follow = nearEnd() && !$('talk').hidden;
  $('log').append(node);
  if (follow) scrollTo(0, document.body.scrollHeight);
  return node;
}
const when = (at) => (at ? el('time', { className: 'when', textContent: clock(at), dateTime: at }) : null);

const EVENTS = {
  state(d) {
    state = d;
    if (d.language !== lang) {
      lang = d.language;
      words();
    }
    render();
  },
  session() {
    $('log').replaceChildren();
    tools.clear();
    handoffSoon();
  },
  waiting: () => put(el('p', { className: 'note', textContent: w(state?.canType ? 'empty' : 'emptyRead') })),
  said(d) {
    $('log').querySelector('.note')?.remove();
    const box = el('article', { className: 'msg said' }, when(d.at), d.text, d.pictures ? el('span', { className: 'when', textContent: w('withFiles', { n: d.pictures }) }) : null);
    if (state?.door === 'pc' && d.text.length <= 400) box.append(el('button', { type: 'button', className: 'wrong', textContent: w('heardWrong'), onclick: (e) => putRight(e.target, box, d.text) }));
    if (state?.canType && d.text.length <= 8000) box.append(el('button', { type: 'button', className: 'wrong', textContent: w('sendAgain'), onclick: () => editAgain(d.text) }));
    put(box);
    handoffSoon();
  },
  reply(d) {
    const body = markdown(d.text);
    put(el('article', { className: 'msg reply' }, when(d.at), ...body, underAnswer(d.text, body)));
    handoffSoon();
  },
  tool: (d) => tools.set(d.id, put(el('p', { className: 'tool running', textContent: d.detail ? `${d.name}: ${d.detail}` : d.name }))),
  done: (d) => tools.get(d.id)?.classList.remove('running'),
};

function linkState(key, down) {
  $('link').textContent = w(key);
  $('link').className = down ? 'down' : 'muted';
}

async function follow() {
  let wait = 1000;
  for (;;) {
    try {
      const res = await fetch('/events', { headers: auth, cache: 'no-store' });
      if (res.status === 401) return linkState('badLink', true);
      if (!res.ok) throw new Error(res.status);
      wait = 1000;
      $('log').replaceChildren();
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let rest = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        rest += value;
        const parts = rest.split('\n\n');
        rest = parts.pop();
        for (const part of parts) {
          const m = /^event: (\w+)\ndata: (.*)$/s.exec(part);
          if (m) EVENTS[m[1]]?.(JSON.parse(m[2]));
        }
      }
    } catch {
      // it is not running: try again below
    }
    linkState('down', true);
    await new Promise((resolve) => setTimeout(resolve, wait));
    wait = Math.min(wait * 2, 15_000);
  }
}

// Under an answer: take it as Markdown, hear it here, or answer with a part of it quoted.
function underAnswer(text, body) {
  const button = (name, onclick) => el('button', { type: 'button', textContent: w(name), onclick });
  const aloud = 'speechSynthesis' in window ? button('hearIt', () => {
    const was = speechSynthesis.speaking;
    speechSynthesis.cancel();
    if (!was) sayHere(body.filter((n) => !n.classList?.contains('code')).map((n) => n.textContent).join('\n'));
  }) : null;
  const quote = state?.canType ? button('quoteIt', () => {
    // What is selected in this answer, or its beginning.
    const picked = getSelection();
    const within = !picked.isCollapsed && body.some((n) => n.contains(picked.anchorNode)) ? picked.toString() : text.split(/\n{2,}/)[0];
    editAgain(`${within.trim().slice(0, 1500).split('\n').map((l) => `> ${l}`).join('\n')}\n\n`);
  }) : null;
  return el('div', { className: 'acts' }, button('copy', () => copy(text)), aloud, quote);
}

// Something said before, back in the box to be changed and sent once more. What is being written there is not lost: it stays above.
function editAgain(text) {
  const now = $('text').value.trim();
  $('text').value = now && now !== text ? `${now}\n\n${text}` : text;
  $('text').dispatchEvent(new Event('input', { bubbles: true })); // its height, and the draft
  $('text').focus();
  $('text').setSelectionRange($('text').value.length, $('text').value.length);
}

// A sentence that was heard wrong: they put it right, and the word that differs is kept in the list of words.
function putRight(button, box, text) {
  button.hidden = true;
  const field = el('textarea', { value: text, rows: 2, maxLength: 400, ariaLabel: w('heardRight') });
  const close = () => {
    form.remove();
    button.hidden = false;
    button.focus();
  };
  const save = (again) =>
    doing(async () => {
      const rule = misheard(text, field.value);
      if (!rule && !again) return toast(w('heardSame'));
      if (rule) {
        const line = `${rule.heard} => ${rule.meant}`;
        if (!state.words.includes(line)) await post('words', { list: [...state.words, line] });
      }
      if (again) await post('say', { text: field.value.trim() });
      toast(rule ? w('heardKept', rule) : w('sent'));
      close();
    });
  const form = el('form', { className: 'right-form' }, el('p', { textContent: w('heardRight') }), field, el('div', { className: 'row' }, el('button', { type: 'submit', className: 'quiet', textContent: w('heardKeep') }), state.canType ? el('button', { type: 'button', className: 'quiet', textContent: w('heardAgain'), onclick: save(true) }) : null, el('button', { type: 'button', className: 'quiet', textContent: w('cancel'), onclick: close })));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    void save(false)(e);
  });
  box.append(form);
  field.focus();
}

let handoff = null;
let soon = null;
// The button says why it cannot copy, or that it can.
function handoffSoon() {
  clearTimeout(soon);
  soon = setTimeout(async () => {
    try {
      const res = await reach('/handoff', { headers: auth });
      const text = await res.text();
      handoff = res.ok ? text : null;
      $('copy').disabled = !res.ok;
      $('copy').textContent = res.ok ? w('copyHandoff') : text.trim();
    } catch {
      $('copy').disabled = true;
    }
  }, 500);
}

// ---- what the state changes

function facts(list) {
  return list.filter(([, v]) => v !== null && v !== undefined && v !== '').flatMap(([k, v]) => [el('dt', { textContent: w(k) }), el('dd', { textContent: v })]);
}

function doingWhat(p) {
  if (p.busy) return `${w('busy')} ${p.startedAt ? span(Date.now() - p.startedAt) : ''}${p.tool ? ` · ${p.tool}${p.summary ? `: ${p.summary}` : ''}` : ''}`;
  const turns = `${p.turns ? ` · ${w('turns', { n: p.turns })}` : ''}${p.context ? ` · ${w('contextUsed', { n: p.context.percent === null ? `${Math.round(p.context.tokens / 1000)}K` : `${p.context.percent}%` })}` : ''}`;
  return `${w(p.ended === 'failed' ? 'endFailed' : p.ended === 'stopped' ? 'endStopped' : p.running ? 'idle' : p.resumable ? 'asleep' : 'fresh')}${turns}${p.tests?.failed ? ` · ${w('tests')} ${w('testsBad', { n: p.tests.failed })}` : ''}`;
}

function keep(select, options, value = select.value) {
  select.replaceChildren(...options.map(([v, text]) => el('option', { value: v, textContent: text })));
  select.value = value;
  if (select.selectedIndex < 0) select.selectedIndex = 0;
}

// The icon of the tab carries a dot: red when something waits for them, amber while Claude works. It can be seen when the title is cut off.
let dot = '';
const plainIcon = document.querySelector('link[rel="icon"]').getAttribute('href');
function tabIcon(colour) {
  if (colour === dot) return;
  dot = colour;
  const link = document.querySelector('link[rel="icon"]');
  const watch = '<rect width="64" height="64" rx="14" fill="#0066cc"/><rect x="18" y="10" width="28" height="44" rx="7" fill="#fff"/><rect x="22" y="15" width="20" height="14" rx="2" fill="#0066cc"/><circle cx="32" cy="42" r="6" fill="#0066cc"/>';
  link.href = colour ? `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${watch}<circle cx="49" cy="15" r="15" fill="${colour}" stroke="#fff" stroke-width="4"/></svg>`)}` : plainIcon;
}

function render() {
  const s = state;
  const d = s.device;
  // The tab says what is going on: something waits for them, or Claude is at work.
  document.title = `${s.approval || s.question ? `(!) ${w('tabWaits')}` : s.projects.some((p) => p.busy) ? `… ${s.project}` : s.project} · walkie`;
  tabIcon(s.approval || s.question ? '#c8102e' : s.projects.some((p) => p.busy) ? '#ffb400' : '');
  board.draw();
  $('title').textContent = s.project;
  linkState(d.connected ? 'connected' : 'noWalkie', !d.connected);

  $('asking').hidden = !s.approval;
  $('asking').classList.toggle('risky', Boolean(s.approval?.risky));
  if (s.approval) $('asking').textContent = w('asking', s.approval);
  timeLeft(s.approval);

  $('whole').hidden = !s.approval || !s.canType;
  if ($('whole').dataset.of !== String(s.approval?.id ?? '')) {
    $('whole').dataset.of = String(s.approval?.id ?? '');
    $('whole').open = false;
    $('whole-text').replaceChildren();
  }
  tellMe(s);
  readHere(s);
  question(s.question, s.canType);
  $('notes').hidden = !s.notes.length && !s.held;
  $('notes').replaceChildren(
    s.held ? el('p', { className: 'muted', textContent: w('heldNow', { n: s.held }) }) : '',
    s.notes.length ? el('p', { className: 'muted', textContent: w('notesTitle') }) : '',
    ...s.notes.map((n) => el('div', {}, el('p', { textContent: n.text }), el('div', { className: 'row' }, el('span', { className: 'muted', textContent: dayClock(n.at) }), s.canType ? el('button', { className: 'quiet', textContent: w('sendTo', { project: s.project }), onclick: doing(() => post('note-send', { id: n.id })) }) : null, s.canType ? el('button', { className: 'quiet', textContent: w('throwAway'), onclick: doing(() => post('note-drop', { id: n.id })) }) : null))),
  );
  const here = s.projects.find((p) => p.active);
  $('say').hidden = !s.canType;
  $('stop').hidden = !here?.busy;
  drafts(s.project);
  $('later').hidden = !here?.busy;
  $('dictate').hidden = s.door !== 'pc' || !navigator.mediaDevices || !window.AudioWorkletNode;
  if (!mic) $('dictate').textContent = w('dictate');
  $('export').hidden = $('export-html').hidden = !s.canType;
  offers(s);
  examples(s);
  steps(s);
  copies(s);
  $('cut-box').hidden = !s.cut.length;
  $('cut').replaceChildren(...s.cut.map((c) => el('li', {}, el('span', { className: 'name', textContent: c.project }), el('span', { className: 'doing', textContent: `${dayClock(c.at)}${c.said ? ` · ${c.said}` : ''}` }), ...(s.canType ? [
    el('button', { type: 'button', className: 'quiet', textContent: w('cutGo'), onclick: doing(() => post('cut-go', { project: c.project })) }),
    el('button', { type: 'button', className: 'quiet', textContent: w('throwAway'), onclick: doing(() => post('cut-drop', { project: c.project })) }),
  ] : []))));
  $('missed-box').hidden = !s.missed.length;
  $('missed').replaceChildren(...s.missed.map((m) => el('li', {}, el('span', { className: 'name', textContent: `${m.tool}: ${m.preview.split('\n')[0]}` }), el('span', { className: 'doing', textContent: m.project }), ...(s.canType ? [el('button', { type: 'button', className: 'quiet', textContent: w('missedAgain'), onclick: doing(() => post('missed-again', { id: m.id })) }), el('button', { type: 'button', className: 'quiet', textContent: w('throwAway'), onclick: doing(() => post('missed-drop', { id: m.id })) })] : []))));
  $('queue-box').hidden = !s.queue.items.length;
  $('queue-go').hidden = !(s.canType && s.queue.held);
  if (!$('queue').querySelector('form')) $('queue').replaceChildren(...inLine(s));
  drawChips();
  $('todo').hidden = !here?.todo;
  if (here?.todo) {
    $('todo-now').textContent = `${w('todo')} ${here.todo.done}/${here.todo.total}${here.todo.now ? ` · ${here.todo.now}` : ''}`;
    $('todo-items').replaceChildren(...here.todo.items.map((t) => el('li', { className: t.status, textContent: t.status === 'pending' ? t.text : `${t.text} (${w(`todo-${t.status}`)})` })));
  }
  for (const part of document.querySelectorAll('.typing')) part.hidden = !s.canType;
  $('code-no').hidden = s.canType;
  $('servers-box').hidden = s.door !== 'pc';
  $('work-box').hidden = !(s.canType && s.worked);
  $('work-now').textContent = w('worked', { n: s.worked });
  if ($('work-box').open && !$('work-box').hidden) void work();
  turnChanges(s);
  checkpoints(s);

  const seen = `${s.project} ${s.projects.find((p) => p.active)?.turns}`; // a turn that ended may have changed files
  if ($('talks').dataset.of !== seen) {
    if (!$('projects').hidden) doing(talks)();
    if (!$('code').hidden) doing(changes)();
  }
  if ($('code').dataset.of !== s.project) { // what was found in another project is not about this one
    for (const id of ['checkup', 'against', 'glance']) $(`${id}-box`).open = false;
    for (const id of ['grep-said', 'grep-hits', 'gh-list', 'gh-said', 'ci-runs', 'ci-said']) $(id).replaceChildren();
    if ($('code').dataset.of && !$('code').hidden) doing(documents)();
    $('code').dataset.of = s.project;
  }
  $('code-of').textContent = w('codeOf', { project: s.project });
  $('talks').dataset.of = seen;
  if (!$('list').contains(document.activeElement) || !['SELECT', 'INPUT'].includes(document.activeElement.tagName)) $('list').replaceChildren(
    ...s.projects.map((p, at) =>
      el(
        'li',
        { className: p.active ? 'active' : '' },
        el('span', { className: `name mine-${p.choices?.colour ?? 'blue'}`, textContent: p.name }),
        p.unread ? el('span', { className: 'badge', textContent: w('unread') }) : null,
        el('span', { className: 'doing', textContent: doingWhat(p) }),
        p.active ? el('span', { className: 'badge', textContent: w('active') }) : s.canType ? el('button', { className: 'quiet', textContent: w('switchTo'), onclick: doing(() => post('do', { intent: 'switch_project', project: p.name })) }) : null,
        p.resumable && s.canType && !p.active ? el('button', { className: 'quiet', textContent: w('look'), ariaLabel: `${w('look')}: ${p.name}`, onclick: () => peek(p.name) }) : null,
        at > 0 && s.canEditProjects && s.door === 'pc' && !s.copies.some((c) => c.name === p.name) ? el('button', { className: 'quiet', textContent: w('moveUp'), ariaLabel: `${w('moveUp')}: ${p.name}`, onclick: doing(() => post('project-up', { name: p.name })) }) : null,
        s.canEditProjects && s.door === 'pc' && !s.copies.some((c) => c.name === p.name) ? el('button', { className: 'quiet', textContent: w('aliases'), title: p.aliases.join(', '), onclick: (e) => aliases(e.target.closest('li'), p) }) : null,
        s.canEditProjects && !p.active && !s.copies.some((c) => c.name === p.name) ? el('button', { className: 'quiet', textContent: w('takeOut'), onclick: doing(async () => (await ask(w('removeQ', { name: p.name }), w('removeText'), w('takeOut'))) && post('project-remove', { name: p.name })) }) : null,
        s.door === 'pc' ? how(p) : null,
      ),
    ),
  );
  sums(s.today);
  chart.draw(s.days);
  const worked = `${lang} ${new Date().getDate()} ${s.today.map((t) => `${t.project}${t.replies}`)}`; // drawn again when an answer came, or the day turned
  if (s.canType && !$('today').hidden && $('timeline').dataset.of !== worked) {
    $('timeline').dataset.of = worked;
    doing(timeline.draw)();
  }
  $('limits').replaceChildren(...s.limits.map((l) => el('p', {}, el('label', {}, `${l.name} ${l.percent}% `, el('meter', { min: 0, max: 100, high: 80, value: l.percent })), el('span', { className: 'muted', textContent: ` ${w('resets', { at: l.resets })}${l.out ? ` · ${w('limitOut', { at: l.out })}` : ''}` }))));
  jumps();
  $('days').hidden = s.days.length < 2;
  $('day-sums').replaceChildren(table('day', s.days.map((d) => ({ ...d, name: d.day }))));
  $('remind').hidden = !s.canType;
  // Two lists: what only reminds them, with a time or without, and what Claude is to do.
  const timed = (r) => el('li', {}, el('span', { className: 'name', textContent: r.about ? (r.project ? w('claudeDoes', { project: r.project, text: r.about }) : r.about) : w('timeUp') }), el('span', { className: 'doing', textContent: r.often ? `${r.often} ${clock(r.at)}` : dayClock(r.at) }), s.canType && r.about ? el('button', { className: 'quiet', textContent: w('otherTime'), onclick: () => ($('remind-text').value = w('moveReminder', { text: r.about }), $('remind-text').focus()) }) : null, s.canType ? el('button', { className: 'quiet', textContent: w('takeOut'), onclick: doing(() => post('unremind', { id: r.id })) }) : null);
  const [mine, claudes] = [s.reminders.filter((r) => !r.project), s.reminders.filter((r) => r.project)];
  $('for-me').replaceChildren(
    ...mine.map(timed),
    ...s.memos.map((m) => el('li', {}, el('span', { className: 'name', textContent: m.text }), el('span', { className: 'doing', textContent: `${dayClock(m.at)}${m.project ? ` · ${m.project}` : ''}` }), ...(s.canType ? [el('button', { className: 'quiet', textContent: w('sendTo', { project: s.project }), onclick: doing(() => post('memo-send', { id: m.id })) }), el('button', { className: 'quiet', textContent: w('throwAway'), onclick: doing(() => post('memo-drop', { id: m.id })) })] : []))),
    ...(mine.length || s.memos.length ? [] : [el('li', { className: 'muted', textContent: w('noneForMe') })]),
  );
  if (!$('for-claude').querySelector('form')) $('for-claude').replaceChildren(
    ...inLine(s),
    ...claudes.map(timed),
    ...(s.queue.items.length || claudes.length ? [] : [el('li', { className: 'muted', textContent: w('noneForClaude') })]),
  );
  keep($('in'), [['', w('all')], ...s.projects.map((p) => [p.name, p.name])]);

  $('tests-now').hidden = !s.tests;
  $('tests-now').classList.toggle('error', Boolean(s.tests?.failed));
  if (s.tests) $('tests-now').textContent = testsText(s.tests);
  $('openings').replaceChildren(...facts(s.openings.map((o) => [o.name, o.say])));
  $('tighten').hidden = !s.openings.some((o) => o.open);
  $('device').replaceChildren(
    ...facts([
      ['state', w(d.connected ? 'connected' : 'offline')],
      ['battery', d.battery === undefined ? '' : `${d.battery}%${d.charging ? ` (${w('charging')})` : d.minutesLeft ? ` (${w('batteryLeft', { time: span(d.minutesLeft * 60_000) })})` : ''}`],
      ['way', d.usb === undefined ? '' : w(d.usb ? 'usb' : 'relay')],
      ['signal', d.rssi ? `${w(d.rssi >= -60 ? 'sigGood' : d.rssi >= -70 ? 'sigFair' : d.rssi >= -80 ? 'sigWeak' : 'sigBad')} (${d.rssi} dBm)` : ''],
      ['volume', d.volume === undefined ? '' : `${d.volume + 1}/5`],
      ['firmware', d.newer ? w('firmwareOld', { on: d.version, here: d.newer }) : (d.version ?? '')],
      ['uptime', d.uptimeMs === undefined ? '' : span(d.uptimeMs)],
    ]),
  );

  const pc = s.door === 'pc';
  for (const part of document.querySelectorAll('.pc-only')) part.hidden = !pc;
  if (!pc) return;
  $('voice').checked = s.voice;
  $('nudge').checked = s.nudge;
  $('push-details').checked = s.push.details;
  if (document.activeElement !== $('diary-folder')) $('diary-folder').value = s.diary;
  $('push-test').hidden = $('push-off').hidden = !s.push.host;
  $('push-to').textContent = s.push.host ? w('pushTo', { host: s.push.host }) : '';
  $('progress').checked = s.progress;
  $('tray-row').hidden = !s.tray.able;
  $('tray').checked = s.tray.on;
  $('awake').disabled = !s.awake;
  keep($('awake'), ['off', 'work', 'always'].map((v) => [v, w(`awake-${v}`)]), s.awake ?? 'off');
  if (document.activeElement !== $('brief-at')) $('brief-at').value = s.briefAt.padStart(s.briefAt ? 5 : 0, '0');
  if (document.activeElement !== $('budget')) $('budget').value = s.budget ?? '';
  if (document.activeElement !== $('shortcut')) keep($('shortcut'), [['', w('shortcutNone')], ...s.shortcut.choices.map((c) => [c.id, c.name])], s.shortcut.now);
  if (document.activeElement !== $('confirm-wait')) keep($('confirm-wait'), s.confirmWait.choices.map((n) => [String(n), w('seconds', { n })]), String(s.confirmWait.now));
  if (document.activeElement !== $('saying-text') && !$('saying-text').dataset.edited) $('saying-text').value = s.sayings.join('\n');
  if (document.activeElement !== $('word-text') && !$('word-text').dataset.edited) $('word-text').value = s.words.join('\n');
  $('quiet-on').checked = s.quiet.on;
  if (document.activeElement !== $('quiet-for')) keep($('quiet-for'), [['', w('quietPick')], ['30', '30 min'], ['60', '1 h'], ['120', '2 h'], ['240', '4 h'], ['0', w('quietEnd')]], '');
  $('quiet-ends').textContent = s.quiet.ends ? w('quietUntil', { at: dayClock(s.quiet.ends) }) : '';
  for (const end of ['from', 'to']) if (document.activeElement !== $(`quiet-${end}`)) $(`quiet-${end}`).value = s.quiet[end].padStart(5, '0');
  $('notify').checked = localStorage.getItem('walkie-notify') === '1' && 'Notification' in window && Notification.permission === 'granted';
  for (const kind of ['openai', 'gemini']) if (document.activeElement !== $(`v-${kind}`)) keep($(`v-${kind}`), s.voices[kind].map((v) => [v, v]), s.voices.now[kind]);
  if (document.activeElement !== $('v-speed')) $('v-speed').value = String(s.voices.now.speed);
  if (document.activeElement !== $('v-with')) keep($('v-with'), [['auto', w('readAuto')], ['system', w('readSystem')]], s.voices.now.speakWith);
  if (document.activeElement !== $('v-style')) keep($('v-style'), s.voices.styles.map((v) => [v.id, v.name]), s.voices.now.style);
  ownSettings(d);
  $('try-voice').disabled = !d.connected;
  $('add-project').hidden = !s.canEditProjects;
  $('lang').value = s.language;
  $('snap').disabled = $('find-it').disabled = $('louder').disabled = $('quieter').disabled = !d.connected;
  $('phone-on').checked = s.phone?.on ?? false;
  $('phone-type').checked = s.phone?.canType ?? false;
  $('phone-type').disabled = !s.phone?.on;
  $('phone-link').hidden = !s.phone?.link;
  if (s.phone?.link) $('phone-url').value = s.phone.link;
  $('phone-problem').hidden = !s.phone?.problem;
  if (s.phone?.problem) $('phone-problem').textContent = s.phone.problem === 'no-network' ? w('no-network') : w('phoneFailed', { why: s.phone.problem });
  if (document.activeElement !== $('phrase-text') && !$('phrase-text').dataset.edited) $('phrase-text').value = s.phrases.join('\n');
  document.querySelector('label[for="phrase-text"]').textContent = w('phrasesLabel', { n: s.maxPhrases });
  const r = s.rules;
  $('rules-state').textContent = w(!r.allow.length && !r.deny.length ? 'noRules' : r.paused && r.autoAllow ? 'rulesPaused' : r.autoAllow ? 'rulesOn' : 'rulesOff');
  $('rules').replaceChildren(...[...r.deny.map((t) => `${w('deny')}  ${t}`), ...r.allow.map((t) => `${w('allow')}  ${t}`)].map((t) => el('li', { textContent: t })));
  $('rules-pause').hidden = !r.autoAllow || r.paused || !r.allow.length;
}

// What walkie said to one of its own sentences, or to a row of the list that came with it. The watch shows it too. `before`: the answers that led here.
function tell(title, { text = '', rows = [], id }, before = []) {
  const again = () => tell(title, { text, rows, id }, before);
  $('told-title').textContent = title;
  $('told-text').textContent = text || w('toldWatch');
  $('told-rows').replaceChildren(...rows.map((r, at) => {
    const detail = r.detail ? el('span', { className: 'muted', textContent: ` ${r.detail}` }) : null;
    if (!r.can) return el('li', {}, r.label, detail);
    return el('li', {}, el('button', { type: 'button', className: 'quiet', textContent: r.label, onclick: doing(async () => {
      const next = await post('pick', { id, at });
      if (next.text || next.rows) return tell(r.label, next, [...before, again]);
      $('told').close(); // it went to Claude
      open('talk');
    }) }), detail);
  }));
  $('told-how').hidden = !rows.length;
  $('told-back').hidden = !before.length;
  $('told-back').onclick = () => before.at(-1)();
  if (!$('told').open) $('told').showModal();
}
// A sentence of walkie's own, run from here.
const sentence = (text) => doing(async () => tell(text, await post('sentence', { text })))();

// What can be said to walkie itself, by subject.

// The sentences that go with a tab, as buttons.
function asks(s) {
  const of = `${lang}${s.canType}`;
  for (const box of document.querySelectorAll('.asks')) {
    if (box.dataset.of === of) continue;
    box.dataset.of = of;
    box.hidden = !s.canType;
    const groups = box.dataset.groups.split(' ').map((id) => s.examples.find((g) => g.id === id)).filter(Boolean);
    box.replaceChildren(...groups.map((g) => el('div', { className: 'chips', role: 'group', ariaLabel: g.title }, el('span', { className: 'label', textContent: g.title }), ...g.items.filter((i) => i.go).map((i) => el('button', { type: 'button', textContent: i.say, title: i.about, onclick: () => sentence(i.say) })))));
  }
}

function examples(s) {
  asks(s);
  const box = $('examples');
  const of = `${lang}${s.canType}`;
  if (box.dataset.of === of) return;
  box.dataset.of = of;
  box.replaceChildren(...s.examples.map((g) => el('details', { className: 'entry' }, el('summary', { textContent: g.title }), el('dl', { className: 'facts text' }, ...g.items.flatMap((i) => [el('dt', { textContent: i.say }), el('dd', {}, i.about, i.go && s.canType ? el('button', { type: 'button', className: 'quiet', textContent: w('tryIt'), ariaLabel: `${w('tryIt')}: ${i.say}`, onclick: () => sentence(i.say) }) : null)])))));
}

// How long the request on the watch still waits, as a line that runs out.
let leaving = { id: null };
function timeLeft(a) {
  const bar = $('asking-left');
  bar.hidden = !a?.leftMs;
  if (!a?.leftMs || a.id === leaving.id) return;
  clearInterval(leaving.timer);
  leaving = { id: a.id, until: Date.now() + a.leftMs };
  bar.max = a.leftMs;
  const tick = () => {
    bar.value = Math.max(0, leaving.until - Date.now());
    if (!bar.value || bar.hidden) clearInterval(leaving.timer);
  };
  leaving.timer = setInterval(tick, 500);
  tick();
}

// The page's keys, on "?" or from the settings.
function showKeys() {
  const keys = [['Ctrl + K', 'keyPalette'], ['Ctrl + K, @', 'keySymbol'], ['/', 'keyWrite'], ['Ctrl + Enter', 'keySend'], ['↑ ↓', 'keyEarlier'], ['Alt + 1…9', 'keyProject'], ['← →', 'keyTabs'], ['B', 'keyBoard'], ['?', 'keyHelp']];
  $('keys-list').replaceChildren(...keys.flatMap(([k, about]) => [el('dt', {}, el('kbd', { textContent: k })), el('dd', { textContent: w(about) })]));
  $('keys').showModal();
}

// A file that an answer names, with its lines numbered and the one it means marked.
// The files that were opened here lately, the newest first, for each project: only their names, in this browser.
const recent = {
  key: () => `walkie-files-${state?.project ?? ''}`,
  list() {
    try {
      const l = JSON.parse(localStorage.getItem(this.key()) ?? '[]');
      return Array.isArray(l) ? l.filter((f) => typeof f === 'string') : [];
    } catch {
      return [];
    }
  },
  add(file) {
    try {
      localStorage.setItem(this.key(), JSON.stringify([file, ...this.list().filter((f) => f !== file)].slice(0, 6)));
    } catch {
      // no room, or not allowed: it is only a help
    }
  },
};

async function showFile(place) {
  if (!state?.canType) return toast(w('changesNo'));
  const f = await post('file', { place });
  recent.add(f.file);
  $('file-title').textContent = f.file;
  $('file-editor').hidden = !f.editor;
  if (f.editor) $('file-editor').href = f.editor;
  $('file-copy').onclick = () => copy(f.text);
  $('file-picture').hidden = !f.image;
  $('file-picture').replaceChildren(...(f.image ? [el('img', { src: f.image, alt: f.file })] : []));
  for (const id of ['file-copy', 'file-ask', 'file-who', 'file-past']) $(id).hidden = f.text === null && id !== 'file-ask';
  const page = f.text !== null && /\.(?:md|markdown)$/i.test(f.file);
  $('file-page').hidden = true;
  $('file-read').hidden = !page;
  $('file-read').onclick = () => {
    const reads = $('file-page').hidden;
    if (reads) $('file-page').replaceChildren(...markdown(f.text));
    $('file-page').hidden = !reads;
    $('file-text').hidden = reads;
    $('file-commits').hidden = true;
    $('file-read').textContent = w(reads ? 'fileSource' : 'fileRead');
  };
  $('file-read').textContent = w('fileRead');
  f.text ??= '';
  const all = linesOf(f.text.replace(/\n$/, ''), f.file.split('.').at(-1));
  const from = Math.max(0, Math.min(all.length - MOST_LINES, f.line - MOST_LINES / 2)); // of a very long one, the part around the line
  const shown = all.slice(from, from + MOST_LINES);
  const parts = f.image ? [] : outline(f.text, f.file.split('.').at(-1));
  $('file-parts-row').hidden = parts.length < 2;
  const in_ = parts.findLast((x) => x.line <= f.line);
  $('file-parts').replaceChildren(el('option', { value: '', textContent: w('filePartsPick', { n: parts.length }) }), ...parts.map((x) => el('option', { value: x.line, textContent: `${'\u2003'.repeat(x.depth)}${x.name}` })));
  $('file-parts').value = in_ && f.line ? String(in_.line) : '';
  $('file-parts').onchange = doing(() => ($('file-parts').value ? showFile(`${f.file}:${$('file-parts').value}`) : undefined));
  $('file-more').hidden = shown.length === all.length;
  $('file-more').textContent = w('fileMore', { from: from + 1, to: from + shown.length, all: all.length });
  $('file-text').style.counterReset = `line ${from}`;
  $('file-text').replaceChildren(...shown.map((parts, n) => el('span', { className: from + n + 1 === f.line ? 'here' : '' }, ...parts.map((p) => (p.kind ? el('span', { className: p.kind, textContent: p.text }) : p.text)), '\n')));
  const chosen = () => {
    // The lines the selection touches, or the one that is marked.
    const s = getSelection();
    const lines = [...$('file-text').children];
    const on = s && !s.isCollapsed ? lines.map((l, n) => (s.containsNode(l, true) ? from + n + 1 : 0)).filter(Boolean) : [];
    return on.length ? [on[0], on.at(-1)] : f.line ? [f.line, f.line] : null;
  };
  // A commit that opens to what it did to this file; one without a hash is what is not committed yet.
  const commitBox = (c, about) => {
    const body = el('div', { className: 'text' });
    const box = el('details', { className: 'entry' }, el('summary', {}, el('span', { className: 'when', textContent: about }), c.hash ? c.subject : w('fileOpen')), body);
    box.addEventListener('toggle', doing(async () => {
      if (box.open && !body.childNodes.length) body.append(c.hash ? el('pre', { className: 'diff' }, ...diffLines((await post('file-history', { file: f.file, hash: c.hash })).text)) : w('fileOpenAbout'));
    }));
    return box;
  };
  const showCommits = (...boxes) => {
    $('file-page').hidden = true;
    $('file-read').textContent = w('fileRead');
    $('file-text').hidden = true;
    $('file-commits').hidden = false;
    $('file-commits').replaceChildren(
      ...(boxes.length ? boxes : [el('p', { className: 'muted', textContent: w('filePastNone') })]),
      el('button', { type: 'button', className: 'quiet', textContent: w('fileBack'), onclick: () => {
        $('file-text').hidden = false;
        $('file-commits').hidden = true;
      } }),
    );
  };
  $('file-past').onclick = doing(async () => {
    const { commits } = await post('file-history', { file: f.file });
    showCommits(...commits.map((c) => commitBox(c, `${dayClock(c.at)} · ${c.who} · ${c.hash}`)));
  });
  $('file-who').onclick = doing(async () => {
    const at = chosen();
    const { commits } = await post('file-blame', { file: f.file, ...(at ? { from: at[0], to: at[1] } : {}) });
    const places = (c) => `${c.lines.slice(0, 6).map(([a, b]) => (b > a ? `${a}-${b}` : a)).join(', ')}${c.lines.length > 6 ? ' …' : ''}`;
    showCommits(...commits.map((c) => commitBox(c, `${w('fileLines', { lines: places(c) })}${c.hash ? ` · ${dayClock(c.at)} · ${c.who}` : ''}`)));
  });
  $('file-text').hidden = Boolean(f.image) && !f.text;
  $('file-commits').hidden = true;
  $('file-ask').onclick = () => {
    const at = chosen();
    $('viewer').close();
    open('talk');
    const place = `\`${f.file}${at ? `:${at[0]}${at[1] > at[0] ? `-${at[1]}` : ''}` : ''}\``;
    $('text').value = `${$('text').value.trimEnd()}${$('text').value.trim() ? ' ' : ''}${place} `;
    $('text').focus();
  };
  if (!$('viewer').open) $('viewer').showModal();
  ($('file-text').querySelector('.here') ?? $('file-text').firstChild)?.scrollIntoView({ block: 'center' });
}

// What Claude did in its last turn, step by step, while it does it. Asked for only while the list is open.
const took = (ms) => (ms < 1000 ? '' : ms < 60_000 ? w('workSeconds', { n: Math.round(ms / 1000) }) : span(ms));
let working = false;
async function work() {
  if (working) return;
  working = true;
  try {
    const { time, steps: list } = await post('worked');
    $('work-time').textContent = time ? [[time.waited, 'workWaited'], [time.tools, 'workTools'], [time.rest, 'workRest']].filter(([ms]) => ms >= 1000).map(([ms, key]) => `${w(key)} ${took(ms)}`).join(' · ') : '';
    $('work').replaceChildren(
      ...list.map((x) => el('li', {},
        el('span', { className: 'tool', textContent: x.tool }),
        x.file ? el('button', { type: 'button', className: 'file', textContent: x.file, onclick: doing(() => showFile(x.file)) }) : el('span', { className: 'what', textContent: x.summary }),
        el('span', { className: x.failed ? 'num bad' : 'num', textContent: x.now ? w('workNow') : [x.failed ? w('workFailed') : '', x.ms === null ? '' : took(x.ms)].filter(Boolean).join(' · ') }))),
    );
  } catch {
    $('work-time').textContent = '';
  } finally {
    working = false;
  }
}
$('work-box').addEventListener('toggle', () => {
  if ($('work-box').open) void work();
});

// What walkie finds when it looks the project over. A row that found something can be looked at more closely.
async function checkup() {
  $('checkup').replaceChildren(el('p', { className: 'muted', textContent: w('checkupLooking') }));
  const { rows } = await post('checkup');
  $('checkup').replaceChildren(
    ...(rows.length ? [el('ul', { className: 'plain checkup' }, ...rows.map((r) => el('li', { className: r.state },
      el('span', { className: 'mark', textContent: { good: '✓', look: '·', bad: '!' }[r.state], ariaHidden: 'true' }),
      el('span', {}, r.label, el('span', { className: 'muted', textContent: ` ${r.detail}` })),
      r.say ? el('button', { type: 'button', className: 'quiet', textContent: w('checkupMore'), ariaLabel: `${w('checkupMore')}: ${r.label}`, onclick: () => sentence(r.say) }) : null)))] : [el('p', { className: 'muted', textContent: w('noGit') })]),
  );
}
$('checkup-box').addEventListener('toggle', doing(async () => {
  if ($('checkup-box').open) await checkup();
}));

// What this branch has over the main one, and whether the two would clash.
async function against() {
  $('against').replaceChildren(el('p', { className: 'muted', textContent: w('checkupLooking') }));
  const r = await post('against');
  const n = (x) => x.toLocaleString();
  $('against').replaceChildren(
    el('p', { textContent: r.line }),
    ...(r.asks.length ? [el('p', { className: 'row' }, ...r.asks.map((a) => askButton(a.label, a.text)))] : []),
    ...(r.files?.length ? [el('p', { className: 'label', textContent: w('againstFiles') }), el('ul', { className: 'plain' }, ...r.files.slice(0, 60).map((f) => el('li', {},
      f.gone ? el('span', { className: 'file', textContent: f.file }) : el('button', { type: 'button', className: 'file', textContent: f.file, onclick: doing(() => showFile(f.file)) }),
      el('span', { className: 'muted', textContent: ` ${[f.added === null ? w('againstBinary') : `+${n(f.added)} -${n(f.removed)}`, f.gone ? w('againstGone') : ''].filter(Boolean).join(' · ')}` }),
      r.clash?.includes(f.file) ? el('strong', { textContent: ` ${w('againstClash')}` }) : null)))] : []),
    ...(r.commits?.length ? [el('p', { className: 'label', textContent: w('againstCommits') }), el('ul', { className: 'plain' }, ...r.commits.map((c) => el('li', {}, el('code', { textContent: c.hash }), ` ${c.subject}`)))] : []),
  );
}
$('against-box').addEventListener('toggle', doing(async () => {
  if ($('against-box').open) await against();
}));

// The development servers of this PC. The addresses are of this PC, so the list is on its own page only.
async function servers() {
  const { list } = await post('servers');
  $('servers').replaceChildren(
    ...(list?.length ? [el('ul', { className: 'plain' }, ...list.map((s) => el('li', {}, el('a', { href: `http://localhost:${s.port}/`, target: '_blank', rel: 'noreferrer', textContent: `localhost:${s.port}` }), ` ${s.name}`, s.open ? el('span', { className: 'muted', textContent: ` ${w('serverOpen')}` }) : null)))] : [el('p', { className: 'muted', textContent: w(list ? 'serversNone' : 'serversUnknown') })]),
    el('button', { type: 'button', className: 'quiet', textContent: w('serversAgain'), onclick: doing(servers) }),
  );
}
$('servers-box').addEventListener('toggle', doing(async () => {
  if ($('servers-box').open) await servers();
}));

// The project at a glance: its languages by lines, its longest files, its commits.
async function glance() {
  const { about: o } = await post('glance');
  if (!o) return $('glance').replaceChildren(el('p', { className: 'muted', textContent: w('noGit') }));
  const n = (x) => x.toLocaleString(document.documentElement.lang);
  const most = Math.max(1, ...o.languages.map((l) => l.lines));
  const facts = [w('glanceFiles', { files: n(o.files), lines: n(o.lines) }), o.commits ? w('glanceCommits', { n: n(o.commits), people: n(o.people), since: new Date(o.since).toLocaleDateString(document.documentElement.lang) }) : ''].filter(Boolean);
  $('glance').replaceChildren(
    ...facts.map((textContent) => el('p', { textContent })),
    o.version ? el('p', { textContent: o.version }) : '',
    el('table', { className: 'glance' }, el('caption', { textContent: w('glanceLanguages') }), el('tbody', {}, ...o.languages.map((l) => {
      const bar = el('meter', { min: 0, max: most, value: l.lines });
      bar.setAttribute('aria-hidden', 'true');
      return el('tr', {}, el('th', { scope: 'row', textContent: l.name || w('glanceOther') }), el('td', {}, bar), el('td', { className: 'num', textContent: w('glanceLines', { n: n(l.lines) }) }));
    }))),
    ...(o.uses?.length ? [el('p', { className: 'label', textContent: w('glanceUses', { n: n(o.uses.length) }) }), el('p', { textContent: o.uses.map((d) => `${d.name}${d.dev ? ` (${w('glanceDev')})` : ''}`).join(' · ') })] : []),
    ...(o.largest.length ? [el('p', { className: 'label', textContent: w('glanceLongest') }), el('ul', { className: 'plain' }, ...o.largest.map((f) => el('li', {}, el('button', { type: 'button', className: 'file', textContent: f.file, onclick: doing(() => showFile(f.file)) }), ` ${w('glanceLines', { n: n(f.lines) })}`)))] : []),
    ...(o.hot?.length ? [el('p', { className: 'label', textContent: w('glanceHot') }), el('ul', { className: 'plain' }, ...o.hot.map((f) => el('li', {}, el('button', { type: 'button', className: 'file', textContent: f.file, onclick: doing(() => showFile(f.file)) }), ` ${w('glanceTimes', { n: n(f.commits) })}`)))] : []),
  );
}
$('glance-box').addEventListener('toggle', doing(async () => {
  if ($('glance-box').open) await glance();
}));

// Words in the project's files. A line opens the file there.
$('grep-todo').onclick = () => {
  $('grep-q').value = 'TODO';
  $('grep').requestSubmit();
};
$('grep').addEventListener('submit', doing(async () => {
  const q = $('grep-q').value.trim();
  $('grep-said').textContent = w('ghWait');
  $('grep-hits').replaceChildren();
  let found;
  try {
    found = await post('grep', { q });
  } catch {
    return void ($('grep-said').textContent = w('noGit'));
  }
  const files = new Map();
  for (const h of found.hits) files.set(h.file, [...(files.get(h.file) ?? []), h]);
  $('grep-said').textContent = found.hits.length ? w(found.more ? 'grepMore' : 'grepFound', { n: found.hits.length, files: files.size }) : w('grepNone');
  $('grep-hits').replaceChildren(...[...files].map(([file, hits]) => el('details', { className: 'entry', open: files.size <= 8 }, el('summary', { textContent: file }), el('ul', { className: 'plain hits' }, ...hits.map((h) => el('li', {}, el('button', { type: 'button', className: 'file', textContent: String(h.line), ariaLabel: `${file}:${h.line}`, onclick: doing(() => showFile(`${file}:${h.line}`)) }), ' ', ...marked(h.text, [q])))))));
}));

// The documents of the project. One opens to its text.
async function documents() {
  if (!state?.canType) return $('docs').replaceChildren(el('p', { className: 'muted', textContent: w('changesNo') }));
  const { list } = await post('docs');
  $('docs').replaceChildren(
    ...list.map((file) => {
      const body = el('div', { className: 'text' });
      const box = el('details', { className: 'entry' }, el('summary', { textContent: file }), body);
      box.addEventListener('toggle', doing(async () => {
        if (box.open && !body.childNodes.length) body.append(...markdown((await post('doc', { file })).text));
      }));
      return box;
    }),
    ...(list.length ? [] : [el('p', { className: 'muted', textContent: w('noDocs') })]),
  );
}

// What Ctrl+K finds: the tabs, the projects, what a button does, their phrases, and every part of the settings.
// Into the message box, under what is there already, for them to go on with and send.
function write(text) {
  open('talk');
  $('text').value = [$('text').value.trimEnd(), text].filter(Boolean).join('\n');
  $('text').dispatchEvent(new Event('input', { bubbles: true }));
  $('text').focus();
}

function places() {
  const does = (intent) => ({ label: w(`do-${intent}`), about: w('palDo'), run: doing(() => post('do', { intent })) });
  const s = state;
  if (!s) return [];
  return [
    ...(s.canType ? s.projects.filter((p) => !p.active).map((p) => ({ label: p.name, about: `${w('switchTo')} · ${p.aliases.join(', ')}`.replace(/ · $/, ''), run: doing(() => post('do', { intent: 'switch_project', project: p.name })) })) : []),
    ...(s.canType ? [...(s.projects.some((p) => p.active && p.busy) ? ['stop'] : []), 'repeat', 'read_full', 'new_session', 'talk_back', 'branch_talk', 'compact', 'plan_first', 'no_plan'].map(does) : []),
    ...(s.canType ? s.projects.filter((p) => p.busy && !p.active).map((p) => ({ label: w('stopOne', { name: p.name }), about: w('palDo'), run: doing(() => post('do', { intent: 'stop_there', project: p.name })) })) : []),
    ...(s.canType && s.projects.filter((p) => p.busy).length > 1 ? [does('stop_there')] : []),
    ...(s.canType ? recent.list().map((file) => ({ label: file.split('/').at(-1), about: `${w('palRecent')} · ${file}`, run: doing(() => showFile(file)) })) : []),
    ...TABS.map((t) => ({ label: w(t), about: w('palGo'), run: () => open(t) })),
    ...(s.canType ? s.examples.flatMap((g) => g.items.filter((i) => i.go).map((i) => ({ label: i.say, about: i.about, run: () => sentence(i.say) }))) : []),
    { label: w('board'), about: w('palGo'), run: () => board.open() },
    ...(s.canType ? s.phrases.map((text) => ({ label: text, about: w('palPhrase'), run: () => write(text) })) : []),
    ...[...document.querySelectorAll('#settings h2, #settings h3, #projects h2, #code h2, #today h2')].filter((h) => h.textContent && !h.closest('[hidden]:not([role="tabpanel"])')).map((h) => ({ label: h.textContent, about: w(h.closest('[role="tabpanel"]').id), run: () => { open(h.closest('[role="tabpanel"]').id); h.scrollIntoView({ block: 'start' }); } })),
  ];
}
const palette = createPalette({ dialog: $('palette'), input: $('palette-q'), list: $('palette-list'), items: places, none: () => w('palNone'), more: async (q) => {
  if (!state?.canType) return pastHits(q);
  if (q.startsWith('@')) return (await post('symbols', { q: q.slice(1) })).found.slice(0, 12).map((x) => ({ label: x.name, about: `${x.file}:${x.line}`, run: doing(() => showFile(`${x.file}:${x.line}`)) }));
  const spoken = state.examples.some((g) => g.items.some((e) => e.say === q)) ? null : (await post('own', { text: q })).own ? { label: q, about: w('palOwn'), run: () => sentence(q) } : q.length > 3 ? { label: q, about: w('palClaude'), run: () => write(q) } : null;
  const files = /\s/.test(q) ? [] : (await post('files', { q })).files.slice(0, 6).map((file) => ({ label: file.split('/').at(-1), about: file, run: doing(() => showFile(file)) }));
  const past = await pastHits(q);
  return spoken?.about === w('palOwn') ? [spoken, ...files, ...past] : [...files, ...past, ...(spoken ? [spoken] : [])];
} });

const timeline = createTimeline({
  box: $('timeline'), el, w, span, lang: () => lang,
  load: async (day) => (await post('timeline', { day })).work,
  open: (project, day) => {
    $('in').value = project;
    $('on-day').value = day;
    $('kind').value = 'reply';
    open('past');
    void doing(find)();
  },
});
const chart = createChart({ box: $('chart'), el, w, span, lang: () => lang });
const review = createReview({ bar: $('review'), el, w, project: () => state?.project ?? '', send: async (text) => { await post('say', { text }); toast(w('reviewSent')); }, doing, store: localStorage });
const MOST_LINES = 4000; // of a file, at once
const board = createBoard({ dialog: $('board'), el, w, span, clock, look: () => state });

// The first things to do with walkie, until they are done.
function steps(s) {
  const of = `${lang}${JSON.stringify(s.steps)}`;
  if ($('steps').dataset.of === of) return;
  $('steps').dataset.of = of;
  $('steps-box').hidden = !s.steps;
  $('steps').replaceChildren(
    ...(s.steps ?? []).map((x) => el('li', { className: x.done ? 'done' : '' }, el('span', { className: 'name', textContent: w(`step-${x.id}`) }), x.done ? el('span', { className: 'badge', textContent: w('stepDone') }) : el('p', { className: 'hint', textContent: w(`step-${x.id}-how`) }))),
  );
}

// What Claude's last question lets them choose from. A click sends it.
function offers(s) {
  const box = $('offers');
  const of = JSON.stringify(s.offers);
  if (box.dataset.of === of) return;
  box.dataset.of = of;
  box.hidden = !s.offers.length;
  box.replaceChildren(...s.offers.map((o) => el('button', { type: 'button', className: 'offer', textContent: o.label, onclick: doing(async () => { await post('say', { text: o.text }); toast(w('sent')); }) })));
}

// Under the composer: the quick phrases, or the project's commands that fit while a "/" is being typed.
// "@log" where the cursor is: a file of the project is being named. {q, from} or null.
function atFile() {
  const box = $('text');
  if (box.selectionStart !== box.selectionEnd) return null;
  const m = /(^|[\s(（，。])@([^\s@]*)$/.exec(box.value.slice(0, box.selectionStart));
  return m ? { q: m[2], from: box.selectionStart - m[2].length - 1 } : null;
}

// The files that fit, in place of the phrases. The answer to an older letter is dropped.
let asking = 0;
async function pickFile() {
  const chips = $('chips');
  const of = `@${atFile().q}`;
  if (chips.dataset.of === of) return;
  chips.dataset.of = of;
  const mine = ++asking;
  const { files } = await post('files', { q: atFile().q }).catch(() => ({ files: [] }));
  const at = atFile();
  if (mine !== asking || !at) return;
  chips.replaceChildren(
    ...files.map((file) => el('button', { type: 'button', title: file, textContent: file.length > 48 ? `…${file.slice(-47)}` : file, onclick: () => {
      const box = $('text');
      const here = atFile() ?? at;
      box.setRangeText(`@${file} `, here.from, here.from + 1 + here.q.length, 'end');
      box.focus();
      box.dispatchEvent(new Event('input', { bubbles: true }));
    } })),
    ...(files.length ? [] : [el('span', { className: 'muted', textContent: w('noFile') })]),
  );
}

function drawChips() {
  const chips = $('chips');
  if (atFile()) return void pickFile();
  const typed = /^\/([\w.-]*)$/.exec($('text').value);
  const mine = ownText && ownText === $('text').value.trim() ? ownText : '';
  const fitting = typed ? state.commands.filter((c) => c.name.toLowerCase().includes(typed[1].toLowerCase())) : [];
  const of = JSON.stringify(typed ? fitting : [mine, ...state.chips]);
  if (chips.dataset.of === of) return;
  chips.dataset.of = of;
  chips.replaceChildren(
    ...(typed
      ? fitting.map((c) => el('button', { type: 'button', textContent: `/${c.name}${c.args ? ` ${c.args}` : ''}`, title: c.about, onclick: () => { $('text').value = `/${c.name} `; $('text').focus(); drawChips(); } }))
      : [...(mine ? [el('button', { type: 'button', className: 'mine', textContent: w('askWalkie'), onclick: () => askWalkie(mine) })] : []), ...state.chips.map((text) => el('button', { type: 'button', textContent: text, title: text, onclick: doing(async () => {
        const blank = /_{3,}/.exec(text);
        if (blank) {
          $('text').value = text;
          $('text').focus();
          $('text').setSelectionRange(blank.index, blank.index + blank[0].length);
          return;
        }
        await post('say', { text });
        toast(w('sent'));
      }) }))]),
  );
}

// A sentence walkie answers itself on the watch is offered the same here, before it goes to Claude.
let ownText = '';
let ownTimer = null;
function lookOwn() {
  clearTimeout(ownTimer);
  const text = $('text').value.trim();
  if (!text || text.length > 200 || /^\/|\n/.test(text) || !state?.canType) return;
  ownTimer = setTimeout(async () => {
    const { own } = await post('own', { text }).catch(() => ({ own: false }));
    ownText = own ? text : '';
    drawChips();
  }, 250);
}
function askWalkie(text) {
  $('text').value = ownText = '';
  localStorage.removeItem(draftOf(draftFor));
  drawChips();
  return sentence(text);
}

// Checkpoints: how every file was at a moment they chose, to go back to.
function checkpoints(s) {
  const of = JSON.stringify([s.project, s.marks, s.canType, lang]);
  if ($('marks').dataset.of === of) return;
  $('marks').dataset.of = of;
  $('mark-form').hidden = !s.marks || !s.canType;
  $('marks').replaceChildren(...(s.marks ?? []).map((m) => el('li', {}, el('span', { className: 'name', textContent: m.name || w('markPlain') }), el('span', { className: 'doing', textContent: dayClock(m.at) }), s.canType ? el('button', { type: 'button', className: 'quiet', textContent: w('markBack'), onclick: doing(async () => {
    const { files } = await post('mark-look', { id: m.id });
    if (!files.length) return toast(w('markSame'));
    if (!(await ask(w('markQ'), w('markText', { n: files.length, files: files.slice(0, 8).join(', ') }), w('markBack')))) return;
    const { files: n } = await post('mark-back', { id: m.id });
    toast(w('markDone', { n }));
    await changes();
  }) }) : null)));
}
$('mark-form').addEventListener('submit', doing(async () => {
  await post('mark', { name: $('mark-name').value });
  $('mark-name').value = '';
  toast(w('markKept'));
}));

// What each of the last answers changed, to read and to take back.
function turnChanges(s) {
  const box = $('turn-changes');
  const of = JSON.stringify([s.project, s.turnChanges, s.canType, lang]);
  if (box.dataset.of === of) return;
  box.dataset.of = of;
  box.replaceChildren(
    ...s.turnChanges.map((t) => {
      const body = el('div', { className: 'text' });
      const names = t.files.map((f) => f.path.split('/').at(-1));
      const diff = el('details', { className: 'entry' }, el('summary', {}, el('span', { className: 'when', textContent: `${dayClock(t.at)} · ${w('nFiles', { n: t.files.length })}` }), `${names.slice(0, 4).join(', ')}${names.length > 4 ? '…' : ''}`), body);
      diff.addEventListener('toggle', doing(async () => {
        if (!diff.open || body.childNodes.length || !s.canType) return;
        body.append(el('pre', { className: 'diff' }, ...diffLines((await post('turn-diff', { id: t.id })).text)));
      }));
      const act = doing(async () => {
        if (!t.undone && !(await ask(w('undoQ'), w('undoText', { files: t.files.map((f) => f.path).slice(0, 8).join(', ') }), w('undo')))) return;
        toast(w((await post('undo', { id: t.id })).undone ? 'undone' : 'redone'));
      });
      return el('li', { className: t.undone ? 'undone' : '' }, diff, t.undone ? el('span', { className: 'badge', textContent: w('undoneMark') }) : null, s.canType && t.canUndo ? el('button', { className: 'quiet', textContent: w(t.undone ? 'redo' : 'undo'), onclick: act }) : null);
    }),
    ...(s.turnChanges.length ? [] : [el('li', { className: 'muted', textContent: w('noTurnChanges') })]),
  );
}

// How Claude works in a project: the model, the thinking and whether it plans first.
function how(p) {
  const pickOne = (label, list, value, key) => {
    const select = el('select', { onchange: doing(() => post('choose', { project: p.name, [key]: select.value })) });
    keep(select, list.map((o) => [o.id, o.name]), value ?? '');
    return el('label', { className: 'pick' }, el('span', { textContent: w(label) }), select);
  };
  const plan = el('input', { type: 'checkbox', checked: p.choices.plan, onchange: doing(() => post('choose', { project: p.name, plan: plan.checked })) });
  const check = el('input', { type: 'checkbox', checked: p.choices.check, onchange: doing(() => post('choose', { project: p.name, check: check.checked })) });
  const calm = el('input', { type: 'checkbox', checked: p.choices.calm, onchange: doing(() => post('choose', { project: p.name, calm: calm.checked })) });
  return el('div', { className: 'how' }, el('label', { className: 'check' }, check, ' ', el('span', { textContent: w('autoTest') })), el('label', { className: 'check' }, calm, ' ', el('span', { textContent: w('calm') })), pickOne('model', state.models, p.choices.model, 'model'), pickOne('effort', state.efforts, p.choices.effort, 'effort'), pickOne('sayHow', state.talks, p.choices.talk, 'talk'), pickOne('tongue', state.tongues, p.choices.tongue, 'tongue'), pickOne('colour', state.colours, p.choices.colour, 'colour'), pickOne('voiceOf', [{ id: '', name: w('voiceSame') }, ...state.voices.openai.map((v) => ({ id: v, name: v }))], p.choices.voice, 'voice'), el('label', { className: 'check' }, plan, el('span', { textContent: w('planFirst') })));
}

// Copies of a project to try things in. Putting one into the project, or throwing it away, is asked about first, with what is in it.
function copies(s) {
  $('copies-box').hidden = !s.canCopy || s.door !== 'pc';
  if ($('copies-box').hidden) return;
  $('copy-task').placeholder = $('copy-task').ariaLabel = w('copyTask');
  const about = async (act, c) => {
    const m = await post('copy-sum', { name: c.name });
    if (act === 'copy-merge' && !m.files) return void ($('copy-said').textContent = w('copyNothing'));
    const text = w(act === 'copy-merge' ? 'copyMergeText' : 'copyDropText', { files: m.files, added: m.added, removed: m.removed, of: c.of });
    if (!(await ask(c.name, text, w(act === 'copy-merge' ? 'copyMerge' : 'copyDrop')))) return;
    $('copy-said').textContent = (await post(act, { name: c.name })).said;
  };
  $('copies').replaceChildren(
    ...s.copies.map((c) =>
      el('li', {}, el('span', { className: 'name', textContent: c.name }), el('span', { className: 'doing', textContent: c.task }),
        el('button', { type: 'button', className: 'quiet', textContent: w('copyMerge'), onclick: doing(() => about('copy-merge', c)) }),
        el('button', { type: 'button', className: 'quiet', textContent: w('copyDrop'), onclick: doing(() => about('copy-drop', c)) })),
    ),
  );
}

// The settings kept in the S3 itself, on the pages it has them on. The key lock is only on the S3.
function ownSettings(d) {
  const box = $('own-settings');
  box.hidden = !d.settings;
  if (!d.settings || box.contains(document.activeElement)) return;
  box.replaceChildren(
    ...state.watchSettings.map(({ title, rows }) =>
      el('fieldset', {}, el('legend', { textContent: title }), ...rows.filter(({ name }) => d.settings[name] !== undefined).map(({ name, label, values }) => {
        const send = (value) => doing(() => post('setting', { name, value: value() }))();
        if (!values) {
          const tick = el('input', { type: 'checkbox', checked: d.settings[name] === 1, onchange: () => send(() => (tick.checked ? 1 : 0)) });
          return el('label', { className: 'check' }, tick, ' ', el('span', { textContent: label }));
        }
        const list = el('select', { onchange: () => send(() => Number(list.value)) }, ...values.map((v, i) => el('option', { value: String(i), textContent: v })));
        list.value = String(d.settings[name]);
        return el('label', { className: 'pick' }, el('span', { textContent: label }), list);
      })),
    ),
  );
}

async function talks() {
  if (!state) return;
  if (!state.canType) return $('talks').replaceChildren(el('li', { className: 'muted', textContent: w('talksNo') }));
  const query = $('talk-q').value.trim();
  if (query) return foundTalks(query);
  const { list } = await post('talks');
  $('talks').replaceChildren(
    ...list.map((t) =>
      el(
        'li',
        { className: t.current ? 'active' : '' },
        el('span', { className: 'name', textContent: t.title }),
        el('span', { className: 'doing', textContent: `${dayClock(t.at)}${t.desktop ? ` · ${w('onPc')}` : ''}` }),
        el('button', { className: 'quiet', textContent: w('look'), onclick: (e) => lookAt(e.target, t.id) }),
        el('button', { className: 'quiet', textContent: w('rename'), onclick: (e) => rename(e.target.closest('li'), t) }),
        state?.canToPc ? el('button', { className: 'quiet', textContent: w('toPc'), onclick: doing(async () => toast((await post('to-pc', { id: t.id })).said)) }) : null,
        t.current ? el('span', { className: 'badge', textContent: w('active') }) : el('button', { className: 'quiet', textContent: w('carryOn'), onclick: doing(async () => { await post('resume', { id: t.id }); open('talk'); }) }),
      ),
    ),
    ...(list.length ? [] : [el('li', { className: 'muted', textContent: w('noTalks') })]),
  );
}

// What else a project is called when they speak of it.
function aliases(li, p) {
  const box = el('input', { type: 'text', value: p.aliases.join(', '), placeholder: w('aliasesHint'), maxLength: 200, ariaLabel: w('aliases') });
  const form = el('form', { className: 'filters' }, box, el('button', { type: 'submit', className: 'quiet', textContent: w('save') }));
  form.addEventListener('submit', doing(async () => {
    await post('project-aliases', { name: p.name, aliases: box.value });
    form.remove();
    toast(w('saved'));
  }));
  li.querySelector('form.filters')?.remove();
  li.append(form);
  box.focus();
}

// The commands of a conversation, to look over or to take into a script.
function commandsOf(list = []) {
  if (!list.length) return [];
  const text = list.map((c) => `${c.about ? `# ${c.about}\n` : ''}${c.command}`).join('\n\n');
  return [el('details', { className: 'entry' }, el('summary', { textContent: w('ranCommands', { n: list.length }) }), el('div', { className: 'text' }, el('pre', {}, el('code', {}, ...linesOf(text, 'sh').flatMap((parts) => [...parts.map((p) => (p.kind ? el('span', { className: p.kind, textContent: p.text }) : p.text)), '\n']))), el('button', { type: 'button', className: 'quiet', textContent: w('copyAll'), onclick: () => copy(text) })))];
}
const talkParts = ({ parts, more, commands }) => [
  ...commandsOf(commands),
  ...(more ? [el('p', { className: 'muted', textContent: w('onlyEnd') })] : []),
  ...parts.map((p) => el('article', { className: `msg ${p.who === 'you' ? 'said' : 'reply'}` }, when(p.at), ...(p.who === 'you' ? [p.text] : markdown(p.text)))),
  ...(parts.length ? [] : [el('p', { className: 'muted', textContent: w('emptyRead') })]),
];

// What is going on in another project, without turning the watch to it. It opens at the end, where the news is.
const peek = (project) =>
  doing(async () => {
    const talk = await post('read-talk', { project });
    $('peek-title').textContent = project;
    $('peek-parts').replaceChildren(...talkParts(talk));
    $('peek').showModal();
    $('peek-parts').scrollTop = $('peek-parts').scrollHeight;
  })();

// A conversation, opened under its row to be read, and closed by the same button.
function lookAt(button, id) {
  const li = button.closest('li');
  const open = li.querySelector('.old-talk');
  if (open) {
    open.remove();
    button.setAttribute('aria-expanded', 'false');
    return;
  }
  void doing(async () => {
    li.append(el('div', { className: 'old-talk log' }, ...talkParts(await post('read-talk', { id }))));
    button.setAttribute('aria-expanded', 'true');
  })();
}

// The name of a conversation, changed where it stands; an empty one gives back what it began with.
function rename(li, t) {
  const box = el('input', { type: 'text', value: t.named ? t.title : '', placeholder: t.title, maxLength: 60, ariaLabel: w('rename') });
  const form = el('form', { className: 'filters' }, box, el('button', { type: 'submit', className: 'quiet', textContent: w('save') }));
  form.addEventListener('submit', doing(async () => {
    await post('name-talk', { id: t.id, name: box.value });
    await talks();
  }));
  li.querySelector('.name').replaceWith(form);
  box.focus();
}

// The conversations that hold some words, with where they are.
async function foundTalks(query) {
  $('talks').replaceChildren(el('li', { className: 'muted', textContent: w('searching') }));
  const { list, all } = await post('search-talks', { query });
  if ($('talk-q').value.trim() !== query) return;
  $('talks').replaceChildren(
    ...list.map((t) =>
      el(
        'li',
        {},
        el('span', { className: 'name', textContent: t.title }),
        el('span', { className: 'doing', textContent: dayClock(t.at) }),
        el('button', { className: 'quiet', textContent: w('look'), onclick: (e) => lookAt(e.target, t.id) }),
        el('button', { className: 'quiet', textContent: w('carryOn'), onclick: doing(async () => { await post('resume', { id: t.id }); open('talk'); }) }),
        ...t.hits.map((h) => el('p', { className: 'muted hit', textContent: `${w(h.who === 'user' ? 'you' : 'claude')}: ${h.text}` })),
      ),
    ),
    ...(list.length ? [] : [el('li', { className: 'muted', textContent: w('notFound') })]),
    ...(all ? [] : [el('li', { className: 'muted', textContent: w('notAll') })]),
  );
}

function inLine(s) {
  return s.queue.items.map((i, n) => queued(i, s, s.queue.items.findIndex((x) => x.project === i.project && !x.after) !== n));
}

// Something lined up: its words can be changed until it is sent, and it can go to the front.
function queued(i, s, behind) {
  const act = (word, what) => el('button', { type: 'button', className: 'quiet', textContent: w(word), onclick: what });
  const li = el('li', {}, el('span', { className: 'name', textContent: i.text }), el('span', { className: 'doing', textContent: i.after ? `${i.after} → ${i.project}` : i.project }));
  if (!s.canType) return li;
  li.append(
    act('queueEdit', () => {
      const box = el('input', { type: 'text', value: i.text, maxLength: 8000, ariaLabel: w('queueEdit') });
      const form = el('form', { className: 'filters' }, box, el('button', { type: 'submit', className: 'quiet', textContent: w('save') }));
      const leave = () => form.replaceWith(el('span', { className: 'name', textContent: i.text }));
      form.addEventListener('submit', doing(async () => {
        const text = box.value;
        leave(); // the list draws itself anew once no form is in it
        await post('queue-edit', { id: i.id, text });
      }));
      box.addEventListener('keydown', (e) => e.key === 'Escape' && leave());
      li.querySelector('.name')?.replaceWith(form);
      box.focus();
    }),
    ...(behind && !i.after ? [act('queueFirst', doing(() => post('queue-first', { id: i.id })))] : []),
    act('throwAway', doing(() => post('queue-drop', { id: i.id }))),
  );
  return li;
}

const diffLines = (text) => readDiff(text).map(({ kind, parts }) => el('span', { className: kind }, ...parts.map((p) => (p.strong ? el('b', { textContent: p.text }) : p.text)), '\n'));

// Notifications of this PC, for when the page is not in front: a request, a question, an answer. The choice is this browser's.
let told = null;
function tellMe(s) {
  const now = { approval: s.approval?.id ?? null, question: s.question?.id ?? null, turns: s.projects.reduce((n, p) => n + p.turns, 0) };
  const before = told;
  told = now;
  if (!before || localStorage.getItem('walkie-notify') !== '1' || !('Notification' in window) || Notification.permission !== 'granted' || !document.hidden) return;
  const say = (title, body) => new Notification(title, { body, icon: '/icon.svg', tag: 'walkie' }).addEventListener('click', () => window.focus());
  if (now.approval !== null && now.approval !== before.approval) say(w('noteAsk'), `${s.approval.tool}\n${s.approval.preview}`);
  else if (now.question !== null && now.question !== before.question) say(w('questionFrom', { project: s.question.project }), s.question.questions[0].question);
  else if (now.turns > before.turns) say(w('noteDone'), s.projects.find((p) => p.unread)?.name ?? s.project);
}

// Answers read out by this device's own voice, for when the watch is elsewhere. The choice is this browser's, and it begins with a press, as
// phones want it.
let readId; // the answer that was last there
const canSpeak = 'speechSynthesis' in window;
function sayHere(text) {
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = /[\u4e00-\u9fff]/.test(text) ? 'zh-CN' : 'en-US';
  speechSynthesis.speak(u);
}
function readHere(s) {
  $('aloud-row').hidden = !canSpeak;
  $('aloud').checked = localStorage.getItem('walkie-aloud') === '1';
  const id = `${s.project} ${s.newest?.id ?? ''}`;
  const was = readId;
  readId = id;
  // Not the one that was there when the page opened, and not the old answer of a project they have just turned to.
  if (!canSpeak || !$('aloud').checked || was === undefined || was === id || !s.newest || was.split(' ')[0] !== s.project) return;
  sayHere(s.newest.voice);
}

// A picture that changed: how it was at the last commit, and how it is.
const PICTURE = /\.(?:png|jpe?g|gif|webp|svg)$/i;
async function bothPictures(f) {
  const one = async (label, before) => {
    const { image } = await post('picture', { file: f.path, before }).catch(() => ({ image: null }));
    return image ? el('figure', { className: 'picture' }, el('img', { src: image, alt: `${f.path}: ${label}` }), el('figcaption', { className: 'muted', textContent: label })) : null;
  };
  const both = await Promise.all([f.kind === 'new' ? null : one(w('picBefore'), true), f.kind === 'deleted' ? null : one(w('picNow'), false)]);
  const shown = both.filter(Boolean);
  return shown.length ? [el('div', { className: 'pictures' }, ...shown)] : [el('p', { className: 'muted', textContent: w('picNone') })];
}

// What has changed in the active project since the last commit. A file opens to its diff.
// A sentence for Claude behind a button. It goes to the project they are in, and the conversation opens.
const askButton = (label, text) => el('button', { type: 'button', className: 'quiet', textContent: label, onclick: doing(async () => {
  await post('say', { text });
  open('talk');
}) });

async function changes() {
  $('commits').replaceChildren();
  $('remote-commits').replaceChildren();
  $('remote-said').textContent = ''; // those of the project they were in
  review.begin();
  if (!state?.canType) return $('changes').replaceChildren(el('p', { className: 'muted', textContent: w('changesNo') }));
  const c = await post('changes');
  if (!c.ok || c.git === false) return $('changes').replaceChildren(el('p', { className: 'muted', textContent: w('noGit') }));
  const { found, clean } = c.files.length ? await post('ready') : { found: [], clean: '' };
  const where = [c.branch, c.ahead ? w('ahead', { n: c.ahead }) : '', c.behind ? w('behind', { n: c.behind }) : '', c.last ? `${c.last.hash} ${c.last.subject}` : ''].filter(Boolean).join(' · ');
  $('changes').replaceChildren(
    el('p', { className: 'muted', textContent: where }),
    ...(c.files.length ? [el('p', { className: 'row' }, ...['Explain', 'Check', 'Tests'].map((k) => askButton(w(`now${k}`), w(`now${k}Say`))))] : []),
    ...(found.length ? [el('div', { className: `notice${found.some((f) => f.grave) ? ' risky' : ''}`, role: 'status' }, el('p', { textContent: w('readyLook') }), el('ul', { className: 'plain' }, ...found.slice(0, 12).map((f) => el('li', {}, el('button', { type: 'button', className: 'file', textContent: f.place, onclick: doing(() => showFile(f.place)) }), ` ${f.says}`))), el('button', { type: 'button', textContent: w('readyClean'), onclick: doing(async () => {
      await post('say', { text: clean });
      open('talk');
    }) }))] : []),
    ...(c.half ? [el('div', { className: 'notice risky', role: 'status' }, el('p', { textContent: c.half.line }), el('p', { className: 'row' }, ...c.half.asks.map((a) => askButton(a.label, a.text))))] : []),
    ...c.files.map((f) => {
      const body = el('div', { className: 'text' });
      const box = el('details', { className: 'entry' }, el('summary', {}, el('span', { className: 'when', textContent: `${w(`file-${f.kind}`)}${f.added === null ? '' : ` · +${f.added} -${f.removed}`}` }), f.path), body);
      box.addEventListener('toggle', doing(async () => {
        if (!box.open || body.childNodes.length) return;
        if (PICTURE.test(f.path)) return body.append(...(await bothPictures(f)));
        const { text } = await post('diff', { path: f.path });
        body.append(el('pre', { className: 'diff' }, ...review.lines(f.path, text)));
      }));
      return box;
    }),
    ...(c.files.length ? [] : [el('p', { textContent: w('noChanges') })]),
    ...(c.more ? [el('p', { className: 'muted', textContent: w('moreFiles', { n: c.more }) })] : []),
  );
  await commits();
}

// The last commits, each opening to its message, its files and its diff.
const commitEntry = (c) => {
  const body = el('div', { className: 'text' });
  const box = el('details', { className: 'entry' }, el('summary', {}, el('span', { className: 'when', textContent: [dayClock(c.at), c.who, c.pushed === false ? w('notPushed') : ''].filter(Boolean).join(' · ') }), c.subject), body);
  box.addEventListener('toggle', doing(async () => {
    if (!box.open || body.childNodes.length) return;
    const { message, files, text } = await post('commit', { hash: c.hash });
    const ask = (label, text) => el('button', { type: 'button', className: 'quiet', textContent: label, onclick: doing(async () => {
      await post('say', { text });
      open('talk');
    }) });
    body.append(el('p', { className: 'row' }, ask(w('commitExplain'), w('commitExplainSay', { hash: c.hash })), ...(c.away ? [] : [ask(w('commitRevert'), w('commitRevertSay', { hash: c.hash, subject: c.subject }))]), ask(w('commitNews'), w('commitNewsSay', { hash: c.hash }))), el('p', { className: 'message', textContent: message }), el('ul', { className: 'plain' }, ...files.map((f) => el('li', { textContent: `${f.path} +${f.added} -${f.removed}` }))), el('pre', { className: 'diff' }, ...diffLines(text)));
  }));
  return box;
};
async function commits() {
  const { list } = await post('commits');
  $('commits').replaceChildren(...(list.length ? list.map(commitEntry) : [el('p', { className: 'muted', textContent: w('noCommits') })]));
}
// What others pushed that is not here yet. It asks the remote, so only when they want to know.
$('remote-look').addEventListener('click', doing(async () => {
  $('remote-look').disabled = true;
  $('remote-said').textContent = w('remoteLooking');
  const of = state?.project;
  try {
    const { line, ask, commits: list } = await post('remote');
    if (state?.project !== of) return; // they went to another project meanwhile
    $('remote-said').textContent = line;
    $('remote-commits').replaceChildren(...(ask ? [el('p', { className: 'row' }, askButton(ask.label, ask.text))] : []), ...list.map((c) => commitEntry({ ...c, away: true })));
  } catch (err) {
    $('remote-said').textContent = '';
    throw err;
  } finally {
    $('remote-look').disabled = false;
  }
}));

// Claude's own question, with its choices and a line for another answer. Built once for each, so that a choice half made stays.
function question(q, canAnswer) {
  const form = $('question');
  form.hidden = !q;
  if (!q || form.dataset.of === `${q.id} ${lang}`) return;
  form.dataset.of = `${q.id} ${lang}`;
  const fields = q.questions.map((one, i) => {
    const name = `q${i}`;
    const rows = one.options.map((o) => el('label', { className: 'check option' }, el('input', { type: one.many ? 'checkbox' : 'radio', name, value: o.label, disabled: !canAnswer }), el('span', {}, o.label, o.about ? el('small', { className: 'muted', textContent: ` ${o.about}` }) : null)));
    const own = el('input', { type: 'text', name: `${name}-own`, maxLength: 2000, disabled: !canAnswer });
    own.setAttribute('aria-label', w('ownAnswer'));
    own.placeholder = w('ownAnswer');
    return el('fieldset', {}, el('legend', { textContent: one.question }), ...rows, own);
  });
  form.replaceChildren(
    el('p', { className: 'muted', textContent: w('questionFrom', { project: q.project }) }),
    ...fields,
    canAnswer ? el('div', { className: 'row' }, el('button', { type: 'submit', className: 'primary', textContent: w('answerIt') }), el('button', { type: 'button', className: 'quiet', textContent: w('youDecide'), onclick: doing(() => post('skip', { id: q.id })) })) : null,
  );
  form.onsubmit = doing(async () => {
    const answers = {};
    q.questions.forEach((one, i) => {
      const own = form.elements[`q${i}-own`].value.trim();
      answers[one.question] = own || [...form.querySelectorAll(`input[name="q${i}"]:checked`)].map((x) => x.value).join(', ');
    });
    await post('answer', { id: q.id, answers });
  });
}

function sums(list) {
  if (!list.length) return $('sums').replaceChildren(el('p', { className: 'muted', textContent: w('noToday') }));
  $('sums').replaceChildren(table('project', list.map((s) => ({ ...s, name: s.project }))), el('p', { className: 'hint', textContent: w('costNote') }));
}

// Answers, time and cost by project or by day, with a last row for all of them.
function table(first, list) {
  const row = (s) => el('tr', {}, el('td', { textContent: s.name }), el('td', { className: 'num', textContent: s.replies }), el('td', { className: 'num', textContent: span(s.ms) }), el('td', { className: 'num', textContent: `$${s.costUsd.toFixed(2)}` }));
  const all = list.reduce((a, s) => ({ ...a, replies: a.replies + s.replies, ms: a.ms + s.ms, costUsd: a.costUsd + s.costUsd }), { name: w('total'), replies: 0, ms: 0, costUsd: 0 });
  return el('table', {}, el('thead', {}, el('tr', {}, el('th', { textContent: w(first) }), ...['replies', 'time', 'cost'].map((k) => el('th', { className: 'num', textContent: w(k) })))), el('tbody', {}, ...list.map(row), list.length > 1 ? row(all) : null));
}

// ---- the history

let shown = [];
const KIND = { said: 'kindSaid', reply: 'kindReply', approval: 'kindApproval', notice: 'kindNotice', outside: 'kindOutside' };

function marked(text, words) {
  if (!words.length) return [text];
  const pattern = new RegExp(`(${words.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return text.split(pattern).map((part, i) => (i % 2 ? el('mark', { textContent: part }) : part));
}

function starButton(e) {
  const button = el('button', { type: 'button', className: 'quiet star', textContent: w(e.star ? 'unstar' : 'star') });
  button.addEventListener('click', doing(async () => {
    await post('star', { id: e.id, on: !e.star });
    e.star = !e.star;
    button.textContent = w(e.star ? 'unstar' : 'star');
  }));
  return button;
}

const testsText = (t) => `${w('tests')} ${[t.failed ? w('testsBad', { n: t.failed }) : '', t.passed ? w('testsGood', { n: t.passed }) : '', t.skipped ? w('testsSkipped', { n: t.skipped }) : ''].filter(Boolean).join(w('comma'))}${t.stale ? w('testsStale') : ''}${t.names?.length ? `\n${t.names.map((name) => `· ${name}`).join('\n')}` : ''}`;
function entry(e, words) {
  const first = (e.voice || e.text).split('\n')[0];
  const outcome = e.outcome ? ` · ${w(e.outcome)}` : '';
  const head = el('summary', {}, el('span', { className: 'when', textContent: `${w('at', { project: e.project, time: dayClock(e.at) })} · ${w(KIND[e.kind])}${outcome}` }), ...marked(first.length > 160 ? `${first.slice(0, 160)}…` : first, words));
  const body = el('div', { className: 'text msg-body' });
  const box = el('details', { className: 'entry' }, head, body);
  box.addEventListener('toggle', () => {
    if (box.open && !body.childNodes.length) body.append(...(e.kind === 'reply' ? markdown(e.text) : [el('pre', {}, el('code', { textContent: e.text }))]), ...(state?.canType ? [starButton(e)] : []), ...(state?.canType && e.kind === 'said' ? [el('button', { type: 'button', className: 'quiet', textContent: w('sendAgain'), onclick: () => {
      $('tab-talk').click();
      editAgain(e.text);
    } })] : []), ...(e.tests ? [el('p', { className: e.tests.failed ? 'error lines' : 'hint lines', textContent: testsText(e.tests) })] : []), ...(e.risk ? [el('p', { className: 'error', textContent: e.risk })] : []), ...(e.rule ? [el('p', { className: 'hint', textContent: e.rule })] : []));
  });
  return box;
}

async function find(more = false) {
  const q = $('q').value.trim();
  const params = new URLSearchParams({ q, project: $('in').value, kind: $('kind').value, day: $('on-day').value, starred: $('starred').checked ? '1' : '', ...(more && shown.length ? { before: shown.at(-1).id } : {}) });
  const res = await reach(`/api/history?${params}`, { headers: auth });
  if (!res.ok) throw new Error((await res.text()).trim());
  const { entries, total } = await res.json();
  shown = more ? [...shown, ...entries] : entries;
  const words = q.split(/\s+/).filter(Boolean);
  const nodes = entries.map((e) => entry(e, words));
  if (more) $('found').append(...nodes);
  else $('found').replaceChildren(...nodes);
  $('count').textContent = shown.length ? w('found', { n: `${shown.length}${entries.length === 40 ? '+' : ''}`, total }) : w(total ? 'none' : 'nothingYet');
  $('more').hidden = entries.length < 40;
  $('save').hidden = !shown.length;
}

// What was said and answered with these words in it, for Ctrl+K: a few lines, and each opens the search with all of them.
async function pastHits(q) {
  const res = await fetch(`/api/history?${new URLSearchParams({ q })}`, { headers: auth });
  if (!res.ok) return [];
  const { entries } = await res.json();
  return entries.slice(0, 4).map((e) => {
    const text = e.text.replace(/\s+/g, ' ').trim();
    const at = Math.max(0, text.toLowerCase().indexOf(q.split(/\s+/)[0].toLowerCase()) - 12);
    return { label: `${at ? '…' : ''}${text.slice(at, at + 60)}`, about: `${w('past')} · ${e.project} · ${dayClock(e.at)}`, run: doing(() => {
      for (const id of ['in', 'kind', 'on-day']) $(id).value = '';
      $('starred').checked = false;
      $('q').value = q;
      open('past');
      return find();
    }) };
  });
}

function saveMarkdown() {
  const text = [...shown].reverse().map((e) => `## ${dayClock(e.at)} · ${e.project} · ${w(KIND[e.kind])}${e.outcome ? ` · ${w(e.outcome)}` : ''}\n\n${e.text}\n`).join('\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
  el('a', { href: url, download: `walkie-${new Date().toISOString().slice(0, 10)}.md` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---- asking before something that cannot be undone

function ask(title, text, yes) {
  $('ask-title').textContent = title;
  $('ask-text').textContent = text;
  $('ask-yes').textContent = yes;
  $('ask').returnValue = 'no';
  $('ask').showModal();
  return new Promise((resolve) => $('ask').addEventListener('close', () => resolve($('ask').returnValue === 'yes'), { once: true }));
}

// ---- words, tabs and buttons

function words() {
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  for (const node of document.querySelectorAll('[data-w]')) node.textContent = w(node.dataset.w);
  keep($('kind'), [['', w('all')], ...Object.entries(KIND).map(([k, key]) => [k, w(key)])]);
  $('copy').textContent = w('copyHandoff');
  if (!state) linkState('connecting', false);
  delete $('chips').dataset.of;
}

// ---- the S3's networks

async function network() {
  if (state?.door !== 'pc') return;
  $('net-state').textContent = w('asking-net');
  let net;
  try {
    net = await post('net');
  } catch (err) {
    $('net-state').textContent = err.message;
    $('wifi').replaceChildren();
    return;
  }
  $('net-state').textContent = net.networks.length ? '' : w('noWifi');
  $('wifi').replaceChildren(...net.networks.map((ssid) => el('li', {}, el('span', { className: 'name', textContent: ssid }), el('button', { className: 'quiet', textContent: w('takeOut'), onclick: doing(async () => {
    if (!(await ask(w('wifiQ', { name: ssid }), w('wifiText'), w('takeOut')))) return;
    await post('wifi-remove', { ssid });
    await network();
  }) }))));
  if (document.activeElement !== $('relay')) $('relay').value = net.host ?? '';
}

$('wifi-add').addEventListener('submit', doing(async () => {
  await post('wifi-add', { ssid: $('ssid').value, pass: $('pass').value });
  $('wifi-add').reset();
  toast(w('saved'));
  await network();
}));
$('relay-form').addEventListener('submit', doing(async () => {
  await post('relay', { host: $('relay').value });
  toast(w('saved'));
}));
$('v-speed').addEventListener('change', doing(() => post('voices', { speed: Number($('v-speed').value) })));
$('v-with').addEventListener('change', doing(() => post('voices', { speakWith: $('v-with').value })));
for (const kind of ['openai', 'gemini', 'style']) $(`v-${kind}`).addEventListener('change', doing(() => post('voices', { [kind]: $(`v-${kind}`).value })));
$('try-voice').addEventListener('click', doing(() => post('try-voice')));
$('add-project').addEventListener('toggle', doing(async () => {
  if (!$('add-project').open) return;
  const { list } = await post('folders');
  $('folders').replaceChildren(...list.map((value) => el('option', { value })));
}));
$('new-project').addEventListener('submit', doing(async () => {
  const fresh = $('p-fresh').checked;
  const { name, also } = await post('project-add', { folder: $('folder').value, name: $('p-name').value, aliases: $('p-alias').value, fresh });
  $('new-project').reset();
  $('add-project').open = false;
  toast(w('added', { name: also.length ? `${name} (${also.join(', ')})` : name }));
  if (!fresh) return;
  await post('do', { intent: 'switch_project', project: name }); // nothing is in it yet: the next thing is to say what it is to be
  $('tab-talk').click();
  $('text').value = w('beginWith');
  $('text').focus();
  $('text').setSelectionRange($('text').value.length, $('text').value.length);
}));

const TABS = ['talk', 'projects', 'code', 'today', 'past', 'settings']; // as in the watch's list

new ResizeObserver(([e]) => document.documentElement.style.setProperty('--head', `${Math.ceil(e.target.getBoundingClientRect().height)}px`)).observe(document.querySelector('header'));

// The parts of a long tab, to go to one without looking for it.
function jumps() {
  for (const bar of document.querySelectorAll('.jumps')) {
    const tab = bar.closest('[role="tabpanel"]');
    if (tab.hidden) continue;
    const parts = [...tab.querySelectorAll('h2')].filter((h) => h.textContent && !h.closest('[hidden]'));
    const of = parts.map((h) => h.textContent).join('\n');
    bar.hidden = parts.length < 4;
    if (bar.dataset.of === of) continue;
    bar.dataset.of = of;
    bar.replaceChildren(...parts.map((h) => el('button', { type: 'button', textContent: h.textContent, onclick: () => h.scrollIntoView({ block: 'start' }) })));
  }
}

function open(name) {
  for (const t of TABS) {
    $(t).hidden = t !== name;
    $(`tab-${t}`).setAttribute('aria-selected', String(t === name));
    $(`tab-${t}`).tabIndex = t === name ? 0 : -1;
  }
  if (name === 'past') doing(find)();
  if (name === 'projects') doing(talks)();
  if (name === 'code') {
    doing(changes)();
    doing(documents)();
  }
  if (name === 'today' && state?.canType) doing(timeline.draw)();
  jumps();
  if (name === 'settings') void network();
  if (name === 'talk') scrollTo(0, document.body.scrollHeight);
}
for (const t of TABS) $(`tab-${t}`).addEventListener('click', () => open(t));
$('can-say').addEventListener('click', () => {
  open('settings');
  document.querySelector('#settings [data-w="canSay"]').scrollIntoView({ block: 'start' });
});
$('tabs').addEventListener('keydown', (e) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!step) return;
  const at = TABS.findIndex((t) => !$(t).hidden);
  const next = TABS[(at + step + TABS.length) % TABS.length];
  open(next);
  $(`tab-${next}`).focus();
});

// ---- photos and files that go with a message

const MAX_FILES = 4;
let files = []; // [{name, data} or {name, text}]

function showFiles() {
  $('files').replaceChildren(...files.map((f) => el('li', {}, f.preview ? el('img', { src: f.preview, alt: '' }) : null, el('span', { textContent: f.name }), el('button', { type: 'button', className: 'quiet', textContent: w('takeOut'), onclick: () => { files = files.filter((x) => x !== f); showFiles(); } }))));
}

// A photo as a JPEG whose long side is at most 1568 pixels, which is as much as Claude looks at.
async function photo(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, 1568 / Math.max(bitmap.width, bitmap.height));
  const canvas = el('canvas', { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) });
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/jpeg', 0.85);
  return { name: file.name, data: url.slice(url.indexOf(',') + 1), preview: url };
}

async function addFiles(list) {
  for (const file of list) {
    if (files.length >= MAX_FILES) {
      toast(w('manyFiles', { n: MAX_FILES }));
      break;
    }
    if (file.type.startsWith('image/')) files.push(await photo(file));
    else {
      const text = file.size <= 800_000 ? await file.text() : null;
      if (text === null || text.length > 200_000 || text.includes('\0')) toast(w('badFile', { name: file.name }));
      else files.push({ name: file.name, text });
    }
  }
  showFiles();
}

$('file').addEventListener('change', doing(async () => {
  await addFiles([...$('file').files]);
  $('file').value = '';
}));
$('text').addEventListener('paste', doing(async (e) => {
  const list = [...e.clipboardData.files];
  if (list.length) await addFiles(list);
}));
$('say').addEventListener('dragover', (e) => e.preventDefault());
$('say').addEventListener('drop', doing((e) => addFiles([...e.dataTransfer.files])));

$('say').addEventListener('submit', doing(async () => {
  const text = $('text').value.trim();
  if (!text && !files.length) return;
  const sent = files;
  if (text && earlier[0] !== text) earlier.unshift(text);
  earlier.splice(30);
  at = -1;
  $('text').value = '';
  files = [];
  showFiles();
  try {
    await post('say', { text, files: sent.map(({ name, data, text: inside }) => (data ? { name, data } : { name, text: inside })) });
    localStorage.removeItem(draftOf(draftFor));
  } catch (err) {
    $('text').value = text; // what they wrote is not lost
    files = sent;
    showFiles();
    throw err;
  }
}));
// What is half written survives a reload, in this browser only.
let draftFor = null; // each project has a draft of its own
const draftOf = (project) => `walkie-draft:${project ?? ''}`;
function drafts(project) {
  if (project === draftFor) return;
  draftFor = project;
  $('text').value = localStorage.getItem(draftOf(project)) ?? '';
}
$('text').addEventListener('input', () => {
  localStorage.setItem(draftOf(draftFor), $('text').value);
  if (state) drawChips();
  lookOwn();
});
// Up in an empty box brings back what was sent, the last first; Down goes the other way.
const earlier = [];
let at = -1;
$('text').addEventListener('keydown', (e) => {
  // Tab takes the first of the files or the commands while one is being typed.
  const first = $('chips').querySelector('button');
  if (e.key === 'Tab' && !e.shiftKey && first && (atFile()?.q || /^\/[\w.-]+$/.test($('text').value))) {
    e.preventDefault();
    first.click();
    return;
  }
  const move = { ArrowUp: 1, ArrowDown: -1 }[e.key];
  if (move && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && earlier.length && (!$('text').value || $('text').value === earlier[at])) {
    e.preventDefault();
    at = Math.max(-1, Math.min(earlier.length - 1, at + move));
    $('text').value = earlier[at] ?? '';
    return;
  }
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('say').requestSubmit();
});
$('export').addEventListener('click', doing(async () => save(await post('export'))));
$('export-html').addEventListener('click', doing(async () => save(await post('export', { html: true }))));
$('copy-new').addEventListener('submit', doing(async (e) => {
  e.preventDefault();
  const text = $('copy-task').value.trim();
  if (!text) return;
  $('copy-said').textContent = (await post('copy-new', { text })).said;
  $('copy-task').value = '';
}));
$('awake').addEventListener('change', doing(() => post('awake', { value: $('awake').value })));
$('tray').addEventListener('change', doing(() => post('tray', { on: $('tray').checked })));
let share = '';
$('health-run').addEventListener('click', doing(async () => {
  $('health-run').disabled = true;
  try {
    const { checks, lines, share: some } = await post('health');
    const mark = (c) => (c.ok === true ? '✓' : c.ok === false ? '✗' : '·');
    $('health').replaceChildren(...checks.map((c) => el('li', {}, `${mark(c)} ${c.name}: ${c.say}`, c.ok !== true && c.fix ? el('p', { className: 'hint', textContent: c.fix }) : null)));
    $('printed').textContent = lines.join('\n');
    $('log-box').hidden = $('health-copy').hidden = false;
    share = [...checks.map((c) => `${mark(c)} ${c.name}: ${c.say}`), '', ...some].join('\n');
  } finally {
    $('health-run').disabled = false;
  }
}));
$('health-copy').addEventListener('click', () => copy(share));
$('report').addEventListener('click', doing(async () => save(await post('report', { days: Number($('report-days').value) }))));
function save({ name, text }) {
  const url = URL.createObjectURL(new Blob([text], { type: name.endsWith('.html') ? 'text/html' : 'text/markdown' }));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
// Alt+1 to Alt+9 change the project, and "/" goes to the composer.
$('keys-show').addEventListener('click', showKeys);
$('board-show').addEventListener('click', () => board.open());
addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) return e.preventDefault(), palette.open();
  if (e.key === '?' && !document.querySelector('dialog[open]') && !e.target.closest?.('input, textarea, select, [contenteditable]')) return e.preventDefault(), showKeys();
  if (e.key.toLowerCase() === 'b' && !e.ctrlKey && !e.metaKey && !e.altKey && !document.querySelector('dialog[open]') && !e.target.closest?.('input, textarea, select, [contenteditable]')) return e.preventDefault(), void board.open();
  if (!state?.canType || document.querySelector('dialog[open]') || $('talk').hidden) return;
  const n = e.altKey && !e.ctrlKey && !e.metaKey && /^Digit[1-9]$/.test(e.code) ? Number(e.code.slice(5)) : 0;
  const project = n ? state.projects[n - 1] : null;
  if (project && !project.active) {
    e.preventDefault();
    void doing(() => post('do', { intent: 'switch_project', project: project.name }))();
  } else if (e.key === '/' && !e.altKey && !e.ctrlKey && !e.metaKey && !e.target.closest?.('input, textarea, select, [contenteditable]')) {
    e.preventDefault();
    $('text').focus();
  }
});
// The PC's microphone: a press begins, another ends, and the words go into the composer to be read before they are sent.
let mic = null; // {stop}
const MIC_MAX_MS = 110_000;
async function startMic() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false } });
  const audio = new AudioContext({ sampleRate: 16_000 });
  const blocks = [];
  let timer = null;
  const end = async () => {
    clearInterval(timer);
    for (const t of stream.getTracks()) t.stop();
    await audio.close();
  };
  try {
    await audio.audioWorklet.addModule('/mic.js');
    const node = new AudioWorkletNode(audio, 'mic', { numberOfOutputs: 0 });
    node.port.onmessage = (e) => blocks.push(e.data);
    audio.createMediaStreamSource(stream).connect(node);
  } catch (err) {
    await end();
    throw err;
  }
  const began = Date.now();
  const tick = () => {
    $('dictate').textContent = w('dictating', { n: Math.floor((Date.now() - began) / 1000) });
    if (Date.now() - began > MIC_MAX_MS) $('dictate').click();
  };
  timer = setInterval(tick, 500);
  tick();
  return {
    async stop() {
      await end();
      const pcm = new Int16Array(blocks.reduce((n, b) => n + b.length, 0));
      let at = 0;
      for (const b of blocks) for (const v of b) pcm[at++] = Math.max(-1, Math.min(1, v)) * 32767;
      const bytes = new Uint8Array(pcm.buffer);
      let raw = '';
      for (let i = 0; i < bytes.length; i += 32768) raw += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return btoa(raw);
    },
  };
}
$('dictate').addEventListener('click', doing(async () => {
  const button = $('dictate');
  button.disabled = true;
  try {
    if (!mic) {
      mic = await startMic().catch((err) => {
        throw new Error(err.name === 'NotAllowedError' ? w('micNo') : err.message);
      });
      button.setAttribute('aria-pressed', 'true');
      return;
    }
    const on = mic;
    button.textContent = w('dictateWait');
    const pcm = await on.stop();
    const { text } = await post('dictate', { pcm });
    const box = $('text');
    const gap = box.selectionStart > 0 && /[A-Za-z0-9,.]$/.test(box.value.slice(0, box.selectionStart)) ? ' ' : '';
    box.setRangeText(gap + text, box.selectionStart, box.selectionEnd, 'end');
    box.dispatchEvent(new Event('input'));
    box.focus();
  } finally {
    if (button.getAttribute('aria-pressed') === 'true' && button.textContent === w('dictateWait')) {
      mic = null;
      button.setAttribute('aria-pressed', 'false');
      button.textContent = w('dictate');
    }
    button.disabled = false;
  }
}));
$('later').addEventListener('click', doing(async () => {
  const text = $('text').value.trim();
  if (!text) return $('text').focus();
  await post('queue-add', { text });
  $('text').value = '';
  localStorage.removeItem(draftOf(draftFor));
}));
$('queue-go').addEventListener('click', doing(() => post('queue-go')));
$('stop').addEventListener('click', doing(() => post('do', { intent: 'stop' })));
$('copy').addEventListener('click', doing(async () => handoff && copy(handoff)));

let typing = null;
$('find-talks').addEventListener('submit', doing(() => talks()));
$('talk-q').addEventListener('search', doing(() => talks())); // the cross in the field
$('find').addEventListener('submit', doing(() => find()));
$('q').addEventListener('input', () => {
  clearTimeout(typing);
  typing = setTimeout(doing(() => find()), 250);
});
$('in').addEventListener('change', doing(() => find()));
$('kind').addEventListener('change', doing(() => find()));
$('more').addEventListener('click', doing(() => find(true)));
$('save').addEventListener('click', saveMarkdown);

$('voice').addEventListener('change', doing(() => post('voice', { on: $('voice').checked })));
$('lang').addEventListener('change', doing(() => post('language', { language: $('lang').value })));
$('louder').addEventListener('click', doing(() => post('volume', { up: true })));
$('quieter').addEventListener('click', doing(() => post('volume', { up: false })));
$('whole').addEventListener('toggle', doing(async () => {
  if (!$('whole').open || $('whole-text').childNodes.length || !state?.approval) return;
  const { text } = await post('call', { id: state.approval.id });
  const plan = state.approval.tool === 'ExitPlanMode'; // a plan is written to be read
  $('whole-text').classList.toggle('plan', plan);
  $('whole-text').replaceChildren(...(plan ? markdown(text) : diffLines(text)));
}));
$('quiet-for').addEventListener('change', doing(async () => {
  const minutes = $('quiet-for').value;
  $('quiet-for').blur();
  if (minutes !== '') await post('quiet', { minutes: Number(minutes) });
}));
$('quiet-on').addEventListener('change', doing(() => post('quiet', { on: $('quiet-on').checked })));
for (const end of ['from', 'to']) $(`quiet-${end}`).addEventListener('change', doing(() => post('quiet', { [end]: $(`quiet-${end}`).value })));
$('steps-close').addEventListener('click', doing(() => post('steps-close')));
$('aloud').addEventListener('change', () => {
  localStorage.setItem('walkie-aloud', $('aloud').checked ? '1' : '0');
  if ($('aloud').checked) sayHere(w('aloudOn'));
  else speechSynthesis.cancel();
});
$('notify').addEventListener('change', async () => {
  const on = $('notify').checked && 'Notification' in window && (await Notification.requestPermission()) === 'granted';
  if ($('notify').checked && !on) toast(w('notifyNo'));
  $('notify').checked = on;
  localStorage.setItem('walkie-notify', on ? '1' : '0');
});
$('starred').addEventListener('change', doing(() => find()));
$('on-day').addEventListener('change', doing(() => find()));
$('tighten').addEventListener('click', doing(async () => toast((await post('tighten')).said)));
$('snap').addEventListener('click', doing(async () => {
  $('snap').disabled = true;
  try {
    const { png } = await post('snap');
    $('snap-img').src = $('snap-save').href = `data:image/png;base64,${png}`;
    $('snap-img').alt = w('snapAlt');
    $('snap-save').download = `walkie-${new Date().toISOString().slice(0, 19).replace(/:/g, '')}.png`;
    $('snap-box').hidden = false;
  } finally {
    $('snap').disabled = !state.device.connected;
  }
}));
$('find-it').addEventListener('click', doing(() => post('find')));
$('remind').addEventListener('submit', doing(async () => {
  const { noted } = await post('remind', { text: $('remind-text').value });
  $('remind').reset();
  if (noted) toast(w('notedOnly'));
}));
$('phone-on').addEventListener('change', doing(() => post('phone', { on: $('phone-on').checked })));
$('phone-type').addEventListener('change', doing(() => post('phone', { canType: $('phone-type').checked })));
$('phone-copy').addEventListener('click', doing(() => copy($('phone-url').value, $('phone-url'))));
$('phone-renew').addEventListener('click', doing(async () => {
  await post('phone', { renew: true });
  toast(w('renewed'));
}));
$('phrase-text').addEventListener('input', () => ($('phrase-text').dataset.edited = '1'));
$('phrases').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('phrase-error').hidden = true;
  try {
    delete $('phrase-text').dataset.edited;
    await post('phrases', { list: $('phrase-text').value.split('\n') });
    toast(w('saved'));
  } catch (err) {
    $('phrase-text').dataset.edited = '1';
    $('phrase-error').textContent = w('failed', { why: err.message });
    $('phrase-error').hidden = false;
  }
});
$('words').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('word-error').hidden = true;
  try {
    delete $('word-text').dataset.edited;
    await post('words', { list: $('word-text').value.split('\n') });
    toast(w('saved'));
  } catch (err) {
    $('word-text').dataset.edited = '1';
    $('word-error').textContent = w('failed', { why: err.message });
    $('word-error').hidden = false;
  }
});
$('word-text').addEventListener('input', () => ($('word-text').dataset.edited = '1'));
$('sayings').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('saying-error').hidden = true;
  try {
    delete $('saying-text').dataset.edited;
    await post('sayings', { list: $('saying-text').value.split('\n') });
    toast(w('saved'));
  } catch (err) {
    $('saying-text').dataset.edited = '1';
    $('saying-error').textContent = w('failed', { why: err.message });
    $('saying-error').hidden = false;
  }
});
$('saying-text').addEventListener('input', () => ($('saying-text').dataset.edited = '1'));
$('brief-at').addEventListener('change', doing(() => post('brief-at', { at: $('brief-at').value })));
// The open issues or pull requests, each opening to its text and to what Claude can be asked about it.
// mine: only those that wait for this person.
const lookOn = (kind, mine = false) => doing(async () => {
  $('gh-said').textContent = w('ghWait');
  $('gh-list').replaceChildren();
  try {
    const { list } = await post('github', { kind, mine });
    $('gh-said').textContent = list.length ? '' : w(mine ? (kind === 'pr' ? 'ghNoReview' : 'ghNoAssigned') : kind === 'pr' ? 'ghNoPulls' : 'ghNoIssues');
    $('gh-list').replaceChildren(
      ...list.map((i) => {
        const body = el('div', { className: 'text msg-body' });
        const box = el('details', { className: 'entry' }, el('summary', {}, el('span', { className: 'when', textContent: [i.about, ...i.labels].join(' · ') }), `#${i.number} ${i.title}`), body);
        box.addEventListener('toggle', doing(async () => {
          if (!box.open || body.childNodes.length) return;
          const { text } = await post('github-one', { kind, number: i.number });
          const asks = (kind === 'pr' ? ['review'] : ['think', 'fix']).map((what) => el('button', { type: 'button', className: 'quiet', textContent: w(`gh-${what}`), onclick: doing(async () => {
            await post('github-ask', { what, number: i.number });
            $('tab-talk').click();
          }) }));
          body.append(...markdown(text), el('div', { className: 'row' }, ...asks, i.url ? el('a', { href: i.url, target: '_blank', rel: 'noreferrer', textContent: 'GitHub' }) : null));
        }));
        return box;
      }),
    );
  } catch (err) {
    $('gh-said').textContent = err.message;
  }
});
// The pull request of this branch: what it waits for, what was said about it, and what Claude can do about that.
$('gh-mine').addEventListener('click', doing(async () => {
  $('gh-said').textContent = w('ghWait');
  $('gh-list').replaceChildren();
  try {
    const { pr } = await post('github-mine');
    $('gh-said').textContent = pr ? '' : w('ghNoMine');
    if (!pr) return;
    const can = [pr.comments.length ? 'address' : '', pr.marks.includes('failing') ? 'checks' : '', pr.marks.includes('conflict') ? 'merge' : ''].filter(Boolean);
    $('gh-list').replaceChildren(
      el('p', {}, el('a', { href: pr.url, target: '_blank', rel: 'noreferrer', textContent: `#${pr.number} ${pr.title}` }), ...(pr.about.length ? [` · ${pr.about.join(' · ')}`] : [])),
      el('div', { className: 'row' }, ...can.map((what) => el('button', { type: 'button', className: 'quiet', textContent: w(`gh-${what}`), onclick: doing(async () => {
        await post('github-ask', { what, number: pr.number });
        $('tab-talk').click();
      }) }))),
      ...pr.comments.map((c) => el('details', { className: 'entry' }, el('summary', {}, el('span', { className: 'when', textContent: [c.who, c.at ? dayClock(c.at) : '', c.place].filter(Boolean).join(' · ') }), c.text.replace(/\s+/g, ' ').slice(0, 140)), el('div', { className: 'text msg-body' }, ...markdown(c.text)))),
      ...(pr.comments.length ? [] : [el('p', { className: 'muted', textContent: w('ghNoComments') })]),
    );
  } catch (err) {
    $('gh-said').textContent = err.message;
  }
}));
$('gh-issues').addEventListener('click', lookOn('issue'));
$('gh-pulls').addEventListener('click', lookOn('pr'));
$('gh-to-review').addEventListener('click', lookOn('pr', true));
$('gh-assigned').addEventListener('click', lookOn('issue', true));
$('ci-look').addEventListener('click', doing(async () => {
  $('ci-look').disabled = true;
  try {
    const { voice, runs } = await post('ci');
    $('ci-said').textContent = voice;
    $('ci-runs').replaceChildren(...(runs ?? []).map((r) => el('li', {}, `${w(`ci-${r.state}`)} · `, r.url ? el('a', { href: r.url, target: '_blank', rel: 'noreferrer', textContent: r.name }) : r.name)));
  } finally {
    $('ci-look').disabled = false;
  }
}));
$('progress').addEventListener('change', doing(() => post('progress', { on: $('progress').checked })));
$('budget').addEventListener('change', doing(() => post('budget', { usd: $('budget').value })));
$('push').addEventListener('submit', (e) => {
  e.preventDefault();
  void doing(async () => {
    await post('push', { url: $('push-url').value });
    $('push-url').value = '';
  })();
});
$('diary').addEventListener('submit', (e) => {
  e.preventDefault();
  void doing(async () => {
    await post('diary', { folder: $('diary-folder').value });
    toast(w('saved'));
  })();
});
$('push-off').addEventListener('click', doing(() => post('push', { url: '' })));
$('push-test').addEventListener('click', doing(async () => {
  await post('push-test');
  toast(w('pushSent'));
}));
$('push-details').addEventListener('change', doing(() => post('push', { details: $('push-details').checked })));
$('nudge').addEventListener('change', doing(() => post('nudge', { on: $('nudge').checked })));
$('shortcut').addEventListener('change', doing(() => post('shortcut', { id: $('shortcut').value })));
$('confirm-wait').addEventListener('change', doing(() => post('confirm-wait', { seconds: $('confirm-wait').value })));
$('suggest').addEventListener('toggle', doing(async () => {
  if (!$('suggest').open) return;
  const { list, counts } = await post('suggest');
  const row = (tag, cells) => el('tr', {}, ...cells.map((c) => el(tag, { textContent: String(c) })));
  $('counts').replaceChildren(counts.length ? el('table', {}, el('thead', {}, row('th', [w('tool'), w('allowedN'), w('deniedN'), w('byRuleN'), w('unansweredN')])), el('tbody', {}, ...counts.map((c) => row('td', [c.tool, c.allowed, c.denied, c.byRule, c.unanswered])))) : el('p', { className: 'muted', textContent: w('noSuggestions') }));
  $('suggestions').replaceChildren(
    ...list.map((s) => el('li', {}, el('code', { textContent: s.command }), ` ${w('allowedTimes', { n: s.times })} `, el('button', { type: 'button', className: 'quiet', textContent: w('copy'), onclick: doing(() => copy(`node bridge/bin/walkie.js ${s.command.slice(7)}`)) }))),
    ...(list.length ? [] : [el('li', { className: 'muted', textContent: w('noSuggestions') })]),
  );
}));
$('rules-pause').addEventListener('click', doing(() => post('rules-pause')));
$('clear').addEventListener('click', doing(async () => {
  const res = await reach('/api/history?q=', { headers: auth });
  const { total } = await res.json();
  if (!total || !(await ask(w('clearQ'), w('clearText', { n: total }), w('clear')))) return;
  await post('history-clear');
  toast(w('cleared'));
}));

words();
void follow();
