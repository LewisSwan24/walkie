// One task for every project: "所有项目都跑一下测试". The list of them is shown first, and nothing starts without a press.
import { pick, strings } from '../i18n.js';

const ASKS = [
  /^(?:请|帮我|麻烦)?\s*(?:让|叫|给)?\s*(?:所有|每个|每一个|全部|各个)(?:的)?\s*(?:项目|工程)(?:里面|里)?\s*(?:全都|都|各自)\s*(?:去)?\s*(.{2,})$/su,
  /^(?:please )?(?:have |ask |tell |in |for )?(?:all|every|each)(?: of)?(?: the| my)? projects?(?: to)?[,:]?\s+(.{3,})$/is,
  /^(?:请|帮我|麻烦)?\s*在(?:所有|每个|每一个|全部|各个)(?:的)?\s*(?:项目|工程)(?:里面|里|中)?\s*(?:都)?\s*(.{2,})$/su,
  /^(?:please )?((?!what|which|how|is|are|do|does|did|where|why|who).{3,}?) in (?:all|every|each)(?: of)?(?: the| my)? projects?$/is,
];
const ASKING = /怎么样|怎样|好了(?:吗|没)|完了(?:吗|没)|在(?:干|做|忙)什么|进展|状态|吗[。.]?$|[?？]$|^(?:are|is|doing|done|status)\b/iu;
const T = strings({
  title: ['每个项目都做', 'In every project'],
  no: ['先不要', 'Not now'],
  yes: ['都开始', 'Start them all'],
  given: [(names) => `交给了 ${names.join('、')}。`, (names) => `Given to ${names.join(', ')}.`],
  later: [(names) => `${names.join('、')} 排在后面，有空位就开始。`, (names) => `${names.join(', ')} will start when there is room.`],
});

export function readForAll(text) {
  const said = String(text ?? '').trim();
  if (ASKING.test(said)) return null;
  for (const p of ASKS) {
    const m = p.exec(said);
    if (m) return m[1].trim();
  }
  return null;
}

// Only so many projects work at once (claude.maxSessions). The others wait here and go one by one as the ones before them end. A restart
// forgets them, and so does a stop (drop).
export function createWaiting({ manager, give, delayMs = 3000 }) {
  let list = []; // [{project, task}]
  let timer = null;
  const next = () => {
    timer = null;
    list = list.filter((x) => manager.overview().some((p) => p.name === x.project));
    const at = list.findIndex((x) => give(x.project, x.task));
    if (at < 0) return;
    list.splice(at, 1);
    if (list.length) later(); // there may be room for one more
  };
  const later = () => {
    if (timer) return;
    timer = setTimeout(next, delayMs);
    timer.unref?.();
  };
  manager.on('idle', () => list.length && later());
  return {
    add: (project, task) => void list.push({ project, task }),
    drop: () => void (list = []),
    names: () => list.map((x) => x.project),
    close: () => clearTimeout(timer),
  };
}

// The page that asks. projects: their names. give(project, task): true when Claude has it; wait(project, task): it goes later.
export function forAllPage({ task, projects, give, wait, announce }) {
  const start = () => {
    const done = projects.map((p) => [p, give(p, task)]);
    const names = (ok) => done.filter(([, got]) => Boolean(got) === ok).map(([p]) => p);
    for (const p of names(false)) wait(p, task);
    announce([names(true).length ? T.given(names(true)) : '', names(false).length ? T.later(names(false)) : ''].filter(Boolean).join(pick('', ' ')));
  };
  return () => ({ title: T.title, text: `${task}\n${projects.join(pick('、', ', '))}`, items: [{ label: T.no, run: () => {} }, { label: `${T.yes} (${projects.length})`, run: start }] });
}
