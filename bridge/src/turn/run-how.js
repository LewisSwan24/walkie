// "怎么启动", "怎么跑测试", "how do I run this": the command of this project for it, read from its own scripts (config/scripts.js), with a row that has Claude
// run it. When the project says nothing about it, the question is Claude's.
import { runScript } from '../config/scripts.js';
import { pick, strings } from '../i18n.js';

const T = strings({
  title: ['怎么运行', 'How to run it'],
  all: ['全部脚本', 'All scripts'],
});
const WHAT = {
  start: { zh: '(?:启动|运行|跑起来|跑|开起来|用起来)(?:这个)?(?:项目|程序|网站|服务|开发服务器|它|这个)?', en: '(?:start|run|launch)(?: (?:it|this|the)(?: project| app| site| server| dev server| program)?)?', name: /^(?:dev|start|serve|run|preview|watch)(?:$|[:.-])/ },
  test: { zh: '(?:跑|运行|执行|做)(?:一下)?(?:这个项目的)?(?:单元)?测试', en: '(?:run|start) (?:the |my )?(?:unit )?tests?', name: /^(?:tests?|check|verify)(?:$|[:.-])/ },
  build: { zh: '(?:构建|编译|打包|build)(?:这个项目|项目|它)?', en: '(?:build|compile|package)(?: (?:it|this|the)(?: project| app)?)?', name: /^(?:build|compile|dist|bundle)(?:$|[:.-])/ },
};
const ASKS = Object.entries(WHAT).map(([what, { zh, en }]) => [
  what,
  new RegExp(`^(?:这个项目|这个)?(?:要|应该|该)?(?:怎么|怎样|如何)(?:才能)?${zh}(?:呢|啊)?$|^(?:用)?(?:什么|哪个)命令(?:来)?${zh}$|^${zh}(?:用|是)(?:什么|哪个)命令$`, 'iu'),
  new RegExp(`^(?:how (?:do|can|should) (?:i|we|you)|how to) ${en}$|^what(?:'s| is) the command to ${en}$`, 'iu'),
]);

// 'start', 'test', 'build', or null.
export function readRunHow(text) {
  const said = String(text ?? '').trim().replace(/[。.？?！!]+$/u, '');
  return ASKS.find(([, zh, en]) => zh.test(said) || en.test(said))?.[0] ?? null;
}

// scripts: [{name, command}]. ask(text): gives it to Claude. all(): opens the whole list. {voice, page}, or null when there is no such script.
export function runHow(what, scripts, { ask, all }) {
  const fit = scripts.filter((s) => WHAT[what].name.test(s.name));
  if (!fit.length) return null;
  const [first, second] = fit;
  const also = second ? pick(`，也有 ${second.command}`, `, or ${second.command}`) : '';
  return {
    voice: pick(`用 ${first.command}${also}。`, `With ${first.command}${also}.`),
    page: () => ({
      title: T.title,
      all: true,
      items: [
        ...fit.slice(0, 6).map((s) => ({ label: pick(`让 Claude 运行 ${s.name}`, `Have Claude run ${s.name}`), detail: s.command, run: () => ask(runScript(s)) })),
        ...(scripts.length > fit.length ? [{ label: T.all, run: all }] : []),
      ],
    }),
  };
}
