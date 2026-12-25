// "让 blog 停下来", "都停下", "stop blog", "stop everything": stopping work in a project that is not the one on the screen, or in all of them. Only a
// sentence that is nothing else counts: "让 blog 停止轮询" is work for Claude.
import { findProject } from '../config/projects.js';

const ZH = '(?:先)?(?:停(?:下来?|止|一下|住|掉)?|暂停(?:一下)?|别(?:再)?(?:做|弄|跑|干|继续)了?|不要(?:再)?(?:做|弄|跑|干|继续)了?)';
const ALL = [
  new RegExp(`^(?:请|帮我)?(?:让|叫|把)?\\s*(?:所有|全部|每个|各个|这?[两二三四五六七八九]个)(?:的)?(?:项目|工程)?(?:里的?)?(?:都|全都|全部|全)?\\s*${ZH}$`, 'u'),
  new RegExp(`^(?:都|全都|全部|大家都?)\\s*${ZH}$`, 'u'),
  /^(?:please )?(?:stop|pause|halt) (?:everything|everyone|all(?: of (?:them|it))?|(?:all|every)(?: of)?(?: the| my)? projects?|both(?: projects| of them)?)$/iu,
];
const ONE = [
  new RegExp(`^(?:请|帮我)?(?:让|叫|把|告诉|跟)?\\s*(.+?)(?:\\s*(?:这个|那个)?(?:项目|工程))?\\s*(?:那边|里面|里)?\\s*(?:的)?\\s*${ZH}$`, 'u'),
  new RegExp(`^(?:停下|停止|停掉|暂停)\\s*(.+?)(?:\\s*(?:这个|那个)?(?:项目|工程))?$`, 'u'),
  /^(?:please )?(?:stop|pause|halt) (?:the )?(.+?)(?: project)?$/iu,
  /^(?:please )?(?:tell|ask|get|have|make) (?:the )?(.+?)(?: project)? (?:to )?(?:stop|pause)$/iu,
];

// {all: true}, {project}, or null.
export function readStopThere(text, projects) {
  const said = String(text ?? '').trim().replace(/[。.!！]+$/u, '').replace(/(?:吧|啊|呀)$/u, '');
  if (ALL.some((p) => p.test(said))) return { all: true };
  for (const p of ONE) {
    const m = p.exec(said);
    const project = m && findProject(projects, m[1]);
    if (project) return { project: project.name };
  }
  return null;
}
