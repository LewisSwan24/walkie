// "shop 做完了让 blog 更新依赖", "when shop is done, ask blog to update the package": work for one project that begins when another has given its
// answer. Both names have to be projects of theirs. The waiting itself is the queue's (queue.js).
import { pick } from '../i18n.js';
import { readElsewhere } from './elsewhere.js';

const MAX_TOLD = 1500; // characters of the first one's answer that go along
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const loose = (name) => name.split(/[\s\-_.]+/).filter(Boolean).map(escape).join('[\\s\\-_.]*');
const DONE = '(?:做|弄|跑|干|改|写|忙)?(?:完成|结束|完|好)(?:了)?(?:之后|以后|后)?';

// {after, project, text} or null.
export function readAfter(transcript, projects) {
  const said = String(transcript ?? '').trim().replace(/[。.!！]+$/u, '');
  const names = projects.flatMap((p) => [p.name, ...(p.aliases ?? [])].map((n) => ({ project: p.name, n }))).filter((x) => loose(x.n)).sort((a, b) => b.n.length - a.n.length);
  for (const { project, n } of names) {
    const N = `${loose(n)}(?![A-Za-z0-9])`;
    const m =
      new RegExp(`^(?:请|帮我)?(?:等|等到)?\\s*${N}\\s*(?:这个|那个|的)?(?:项目|工程|事|活)?\\s*(?:都|全)?${DONE}[\\s,，]*(?:就|再|然后)?\\s*((?:让|叫|请|在|去|到).{3,})$`, 'isu').exec(said) ??
      new RegExp(`^(?:please )?(?:when|once|after) ${N}(?: project)?(?:'s| is| has)? (?:done|finished|ready)[\\s,]+(?:then )?(?:please )?(.{5,})$`, 'isu').exec(said);
    const there = m && readElsewhere(m[1].trim(), projects);
    if (there?.kind === 'task' && there.project !== project) return { after: project, project: there.project, text: there.text };
  }
  return null;
}

// What the second one is sent: the work, and what came of the first.
export function withNews(text, after, answer) {
  const told = String(answer ?? '').trim();
  if (!told) return text;
  const short = Array.from(told).length > MAX_TOLD ? `${Array.from(told).slice(0, MAX_TOLD).join('')}…` : told;
  return `${text}\n\n${pick(`（“${after}”项目刚做完，它的回答供你参考：）`, `(The project "${after}" has just finished. Its answer, for your information:)`)}\n${short.split('\n').map((l) => `> ${l}`).join('\n')}`;
}
