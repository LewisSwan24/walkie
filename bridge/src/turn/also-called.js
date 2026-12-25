// "给 shop 加个叫法叫小店", "shop 也叫小店", "also call shop the store": another name for a project, for when the one it has is hard to say or to hear.
// The same as writing it on the page.
import { findProject } from '../config/projects.js';

const LONGEST = 20;
const NAMES = '(?:叫法|别名|小名|外号|名字)';
const PATTERNS = [
  new RegExp(`^(?:请|帮我)?给\\s*(.+?)\\s*(?:这个项目)?(?:再)?(?:加|起|取)(?:上)?(?:一个|个)?${NAMES}[\\s,，:：]*(?:就)?(?:叫做|叫|是)?\\s*(.+)$`, 'iu'),
  /^(?:以后)?\s*(.+?)\s*(?:这个项目)?(?:以后)?也(?:可以)?叫(?:做)?\s*(.+)$/iu,
  /^(?:please )?also call (?:the )?(.+?)(?: project)? (?:the )?(\S+(?: \S+)?)$/iu,
  /^(?:please )?give (?:the )?(.+?)(?: project)? (?:the|another) name (?:of )?(.+)$/iu,
  /^(?:the )?(.+?)(?: project)? is also called (?:the )?(.+)$/iu,
];

// {project, name}, or null when no project of theirs is named in it.
export function readAlsoCalled(text, projects) {
  const said = String(text ?? '').trim().replace(/[。.!！]+$/u, '');
  for (const p of PATTERNS) {
    const m = p.exec(said);
    const project = m && findProject(projects, m[1]);
    const name = m?.[2].trim().replace(/^[「“"']|[」”"']$/g, '').replace(/(?:吧|了)$/u, '');
    if (project && name && Array.from(name).length <= LONGEST && !/^[不得]|[吗呢？?]$/u.test(name)) return { project: project.name, name };
  }
  return null;
}
