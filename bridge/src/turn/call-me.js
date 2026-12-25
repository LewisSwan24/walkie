// "做完了叫我": one loud word when Claude is done, once, in quiet hours and with the voice off too. They asked for it, so it is not kept quiet.
import { findProject } from '../config/projects.js';

const DONE = '(?:做|弄|跑|干|改|写)?(?:完成|完|好)(?:了|之后|以后|后)?';
const CALL = '(?:就|再)?(?:叫|喊|通知|告诉|提醒)我(?:一声|一下)?';
const ZH = new RegExp(`^(?:等|等到)?(?:(.{1,20}?)的?(?:事|任务|活)?(?:都|全)?)??${DONE}[\\s,，]*${CALL}$`, 'u');
const EN = /^(?:please )?(?:call|ring|tell|alert|notify|let|remind) me (?:know )?when (?:(it|you|claude|that|this)|(.{1,30}?))(?:'s|'re| is| are) (?:done|finished|ready)$/i;

const ALL = new RegExp(`^(?:等|等到)?(?:两个|几个|所有|全部|大家)?(?:的)?(?:项目|活|事|任务)?(?:全都|全部|都|全)${DONE}[\\s,，]*${CALL}$`, 'u');
const EN_ALL = /^(?:please )?(?:call|ring|tell|alert|notify|let) me (?:know )?when (?:they(?:'re| are) all|everything(?:'s| is)|all (?:of them |the projects )?are|every(?: project|one) is) (?:done|finished|ready)$/i;

// {all: true} for all that are at work now, or {project}: a project's name, or null for the one they are in. null when that is not what they say, or when the name is of no project.
export function readCallMe(text, projects = []) {
  const said = String(text ?? '').trim().replace(/[。.!！]+$/u, '');
  if (ALL.test(said) || EN_ALL.test(said)) return { project: null, all: true };
  const zh = ZH.exec(said);
  const en = zh ? null : EN.exec(said);
  if (!zh && !en) return null;
  const name = (zh ? zh[1] : en[2])?.trim();
  if (!name || /^(?:你|它|这个|那个|现在这个|全部|claude|it|(?:the )?(?:tests?|build)|测试|编译|构建|打包)$/i.test(name)) return { project: null };
  const p = findProject(projects, name);
  return p ? { project: p.name ?? p } : null;
}

// ring(): the sound. say(text): aloud, whatever the hour.
export function createCallMe({ manager, ring, say, times = 3, everyMs = 1000, keepMs = 3000 }) {
  const waiting = new Set();
  let together = null; // {left: the projects that are still at work, words}: one call when the last of them is done
  function tell(project, words) {
    if (!waiting.delete(project)) return done(project);
    done(project, false);
    return call(words);
  }
  function done(project, aloud = true) {
    if (!together?.left.delete(project) || together.left.size) return false;
    const { words } = together;
    together = null;
    return aloud ? call(words) : false;
  }
  function call(words) {
    for (let i = 0; i < times; i++) setTimeout(ring, i * everyMs).unref?.();
    setTimeout(() => say(words), times * everyMs).unref?.();
    return true;
  }
  // Ended without an answer: they stopped it, and there is nothing to be called for.
  manager.on('idle', ({ project } = {}) => {
    const name = project ?? manager.project();
    if (waiting.has(name) || together?.left.has(name)) setTimeout(() => manager.overview().some((p) => p.name === name && p.busy) || (waiting.delete(name), done(name)), keepMs).unref?.();
  });
  return {
    // False when nothing is being done there.
    want(project) {
      if (!manager.overview().some((p) => p.name === project && p.busy)) return false;
      waiting.add(project);
      return true;
    },
    // One call when all that are at work now are done; how many those are.
    wantAll(words) {
      const left = new Set(manager.overview().filter((p) => p.busy).map((p) => p.name));
      together = left.size ? { left, words } : null;
      return left.size;
    },
    waits: (project) => waiting.has(project),
    tell,
  };
}
