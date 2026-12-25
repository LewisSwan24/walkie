// "为什么停了", "why did it stop": how the last turn of a project ended. Claude's answer, their own stop, an error, or a request nobody answered.
import { pick, strings } from '../i18n.js';

const T = strings({
  title: ['为什么停了', 'Why it stopped'],
  busy: [(name) => `${name} 没有停，还在做。`, (name) => `${name} has not stopped, it is still at work.`],
  waits: [(name, tool) => `${name} 在等你批准：${tool}。`, (name, tool) => `${name} waits for your answer: ${tool}.`],
  missed: [(tool, at) => `${at} 有个请求没人回应，所以 Claude 没做那一步：${tool}。`, (tool, at) => `A request at ${at} got no answer, so Claude left that step: ${tool}.`],
  failed: [(at, why) => `${at} 出错停下的：${why}`, (at, why) => `It stopped at ${at} with an error: ${why}`],
  byYou: [(at) => `${at} 被停下的，不是出错。`, (at) => `It was stopped at ${at}. Nothing went wrong.`],
  answered: [(at) => `没有出错，${at} 做完并回答了。`, (at) => `Nothing went wrong. It answered at ${at}.`],
  none: [(name) => `walkie 启动以后，${name} 还没做过事。`, (name) => `${name} has done nothing since walkie started.`],
  go: ['接着做', 'Go on with it'],
  hear: ['再听一遍回答', 'Hear the answer again'],
  again: ['让 Claude 再问一次', 'Have Claude ask again'],
  ok: ['知道了', 'OK'],
});

export function createWhyStopped({ manager, now = () => Date.now() }) {
  const ends = new Map(); // project -> {how, at, why?}, of its last turn; none while it is at work
  const begun = new Map(); // project -> when that turn began
  manager.on('working', ({ project, startedAt }) => {
    ends.delete(project);
    begun.set(project, startedAt ?? now());
  });
  manager.on('reply', (r) => r.project && ends.set(r.project, { how: 'answered', at: now() }));
  const failed = (project, why) => project && ends.set(project, { how: 'failed', at: now(), why });
  manager.on('failure', (f) => failed(f.project, f.message));
  manager.on('notice', (n) => n.kind === 'exited' && failed(n.project, n.text));
  // Both a reply and a failure come before the turn's `idle`. With neither, somebody stopped it.
  manager.on('idle', ({ project }) => ends.has(project) || ends.set(project, { how: 'stopped', at: now() }));

  // waiting: the request on the screen, or null. missed: what createMissed lists. {voice, page?}
  function why(project, { waiting = null, missed = [], clock, goOn, hear, askAgain }) {
    const say = (voice, row) => ({ voice, page: () => ({ title: T.title, text: voice, items: [row, { label: T.ok, run: () => {} }] }) });
    if (waiting && waiting.project === project) return { voice: T.waits(project, waiting.tool) };
    if (manager.overview().find((p) => p.name === project)?.busy) return { voice: T.busy(project) };
    const end = ends.get(project);
    const m = missed.find((x) => x.project === project && x.at >= (begun.get(project) ?? Infinity));
    if (m && end?.how !== 'failed') return say(T.missed(m.tool, clock(m.at)), { label: T.again, detail: m.preview.split('\n')[0], run: () => askAgain(m) });
    if (!end) return { voice: T.none(project) };
    if (end.how === 'failed') return say(T.failed(clock(end.at), end.why || pick('不知道原因。', 'no reason was given.')), { label: T.go, run: goOn });
    if (end.how === 'stopped') return say(T.byYou(clock(end.at)), { label: T.go, run: goOn });
    return say(T.answered(clock(end.at)), { label: T.hear, run: hear });
  }
  // For the lists: 'failed' or 'stopped', and '' for a turn that ended as it should or is still going on.
  const ended = (project) => (ends.get(project)?.how ?? 'answered').replace('answered', '');
  return { why, ended };
}
