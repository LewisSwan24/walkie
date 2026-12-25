// "刚才为什么这么久": where the time of the last turn went. Waiting for a yes on the wrist, the tools, and the rest, in which Claude thinks and writes.
// Tools that ran side by side are counted once, and a tool that waited for its yes counts from the yes on.
import { pick } from '../i18n.js';

const ASKS = new Set(['AskUserQuestion', 'ExitPlanMode']); // the time of these is the time a person takes
const KEEP = 400; // waits
const MOST = 5;

// The spans without overlaps, inside [from, to].
function joined(spans, from, to) {
  const out = [];
  for (const [a, b] of spans.map(([x, y]) => [Math.max(x, from), Math.min(y, to)]).filter(([x, y]) => y > x).sort((x, y) => x[0] - y[0])) {
    const last = out.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
const sum = (spans) => spans.reduce((n, [a, b]) => n + b - a, 0);

// turn: {from, to}. steps: [{tool, summary, at, ms?, failed?}]. waits: [[from, to]]. {ms, waited, tools, rest, longest: [{tool, summary, ms, failed}]}
export function split({ from, to }, steps, waits) {
  const done = steps.filter((s) => s.ms !== undefined);
  const wait = joined([...waits, ...done.filter((s) => ASKS.has(s.tool)).map((s) => [s.at, s.at + s.ms])], from, to);
  const waited = sum(wait);
  const work = done.filter((s) => !ASKS.has(s.tool)).map((s) => [s.at, s.at + s.ms]);
  const tools = sum(joined([...work, ...wait], from, to)) - waited;
  const longest = done
    .filter((s) => !ASKS.has(s.tool))
    .map((s) => ({ tool: s.tool, summary: s.summary, failed: Boolean(s.failed), ms: Math.max(0, s.ms - sum(joined(wait, s.at, s.at + s.ms))) }))
    .filter((s) => s.ms >= 1000)
    .sort((a, b) => b.ms - a.ms)
    .slice(0, MOST);
  const ms = Math.max(0, to - from);
  return { ms, waited, tools, rest: Math.max(0, ms - waited - tools), longest };
}

export function createSpent({ manager, approvals, now = () => Date.now() }) {
  const open = new Map(); // request -> {project, at}
  const waits = []; // {project, from, to}
  approvals.on('show', (r) => {
    if (!open.has(r.id)) open.set(r.id, { project: r.project ?? manager.project(), from: now() });
  });
  approvals.on('clear', ({ id, outcome }) => {
    const w = open.get(id);
    if (!w || outcome === 'asked') return; // it is shown again at once
    open.delete(id);
    waits.push({ ...w, to: now() });
    if (waits.length > KEEP) waits.shift();
  });
  // Of the last turn of a project, or of the one that is running, up to now. Null before the first.
  return (project = manager.project()) => {
    const turn = manager.turnTime(project);
    if (!turn) return null;
    const to = turn.to ?? now();
    const mine = [...waits, ...[...open.values()].map((w) => ({ ...w, to }))].filter((w) => w.project === project).map((w) => [w.from, w.to]);
    return { ...split({ from: turn.from, to }, manager.steps(project), mine), running: turn.to === null };
  };
}

export function lasted(ms) {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 60) return pick(`${s} 秒`, `${s} s`);
  const m = Math.floor(s / 60);
  if (m < 60) return pick(`${m} 分${s % 60 ? ` ${s % 60} 秒` : '钟'}`, `${m} min${s % 60 ? ` ${s % 60} s` : ''}`);
  return pick(`${Math.floor(m / 60)} 小时 ${m % 60} 分`, `${Math.floor(m / 60)} h ${m % 60} min`);
}

export function spentText(s) {
  if (!s) return { voice: pick('这次还没有回答过，没有时间可看。', 'There has been no answer yet, so there is no time to look at.') };
  const parts = [
    s.waited >= 1000 ? pick(`等你回答 ${lasted(s.waited)}`, `${lasted(s.waited)} waiting for you`) : '',
    s.tools >= 1000 ? pick(`跑工具 ${lasted(s.tools)}`, `${lasted(s.tools)} on tools`) : '',
    s.rest >= 1000 ? pick(`想和写 ${lasted(s.rest)}`, `${lasted(s.rest)} thinking and writing`) : '',
  ].filter(Boolean).join(pick('，', ', '));
  const [top] = s.longest;
  const voice = [
    s.running ? pick(`已经做了 ${lasted(s.ms)}`, `${lasted(s.ms)} so far`) : pick(`上一次用了 ${lasted(s.ms)}`, `The last one took ${lasted(s.ms)}`),
    parts ? pick(`：${parts}。`, `: ${parts}.`) : pick('。', '.'),
    top ? pick(`最久的一步是 ${top.summary || top.tool}，${lasted(top.ms)}。`, ` The longest step was ${top.summary || top.tool}, ${lasted(top.ms)}.`) : '',
  ].join('');
  return { voice, screen: [voice, ...(s.longest.length > 1 ? ['', ...s.longest.map((x) => `${lasted(x.ms)}  ${x.summary || x.tool}`)] : [])].join('\n') };
}
