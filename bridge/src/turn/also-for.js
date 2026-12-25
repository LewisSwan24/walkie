// "blog 也做一遍": the last thing they said to Claude here, said to another project too. The words are the same; that project's Claude asks for its own
// yes for whatever it wants to do.
import { findProject } from '../config/projects.js';

const ZH = [
  /^(?:请|帮我)?(?:让|叫)?(.{1,20}?)(?:项目)?(?:里)?也(?:这样|照这样|照样|同样)?(?:做|改|弄|来|跑|说)(?:一遍|一下|一次)$/u,
  /^(?:请|帮我)?(?:把)?(?:刚才|同样|一样)的?(?:那句|这句|话|要求|事)?(?:也)?(?:发给|交给|告诉|说给)(.{1,20}?)(?:项目)?(?:一遍|一下)?$/u,
];
const EN = [/^(?:please )?(?:send|give|say|tell) (?:that|the same|it) to (.{1,30}?)(?: too| as well)?$/i, /^(?:please )?(?:do|say) (?:that|the same) (?:in|for|to) (.{1,30}?)(?: too| as well)?$/i, /^the same (?:in|for) (.{1,30}?)(?: please)?$/i];

// The name of the project, or null.
export function readAlsoFor(text, projects = []) {
  const said = String(text ?? '').trim().replace(/[。.!！]+$/u, '');
  for (const p of [...ZH, ...EN]) {
    const name = p.exec(said)?.[1]?.trim();
    const found = name && findProject(projects, name);
    if (found) return found.name ?? found;
  }
  return null;
}
