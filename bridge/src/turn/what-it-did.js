// "你刚才跑了什么命令", "你删了什么吗", "which files did you read": what Claude did in its latest turn, from the steps claude/manager.js keeps. Without Claude,
// so that the answer is what happened and not what it remembers of it.
import { pick, plural, strings } from '../i18n.js';
import { lasted } from '../claude/spent.js';

const NAMED = 3;
const SHOWN = 60;
const T = strings({
  title: ['这一轮做的事', 'Done in this turn'],
  none: ['Claude 在这个项目里还没做过事，或者这一轮只是说话，没有用工具。', 'Claude has done nothing here yet, or used no tool in this turn.'],
  noCommands: ['这一轮没有跑命令。', 'It ran no command in this turn.'],
  noFiles: ['这一轮没有改文件。', 'It changed no file in this turn.'],
  noReads: ['这一轮没有读文件。', 'It read no file in this turn.'],
  failed: ['没成功', 'failed'],
  hidden: ['藏在脚本里的我看不出来。', 'What a script does inside I cannot see.'],
});
const WHO = '(?:你|claude)?(?:刚才|刚刚|这一?次|这一?轮|上一?轮|上一?次)?(?:你|claude)?(?:都|一共|总共|又)?';
const ZH = [
  ['commands', `^${WHO}(?:跑|执行|运行)(?:了|过)(?:什么|哪些|几条|多少条?|些什么)(?:命令)$`],
  ['files', '^(?=.*(?:你|claude|刚才|刚刚|轮))' + `${WHO}(?:改|写|动|新建|创建)(?:了|过)(?:什么|哪些|几个|多少个?)文件$`],
  ['read', `^${WHO}(?:读|看|打开)(?:了|过)(?:什么|哪些|几个|多少个?)文件$`],
  ['removed', '^(?=.*(?:你|claude))(?=.*(?:了|过|有没有|没有$))' + `${WHO}(?:有没有)?删(?:除|掉)?(?:了|过)?(?:什么|哪些|几个)?(?:东西|文件)?(?:吗|没有|没)?$`],
  ['installed', '^(?=.*(?:你|claude|刚才|刚刚|轮))(?=.*(?:了|过|有没有|没有$))' + `${WHO}(?:有没有)?(?:安?装)(?:了|过)?(?:什么|哪些|几个|新的?)?(?:东西|包|依赖|库)?(?:吗|没有|没)?$`],
  ['build', '^(?:刚才的?)?(?:编译|构建|打包)(?:过了|成功了?|好了|通过了?|完了)(?:吗|没有|没)$'],
  ['failed', `^${WHO}(?:有没有|有)(?:什么|哪些)?(?:报错|出错|命令失败|命令没成功|失败的命令)(?:了)?(?:吗|没有|没)?$`],
  ['all', `^(?:你|claude)(?:刚才|刚刚)(?:都)?(?:做|干)(?:了|过)(?:什么|哪些事|些什么)$|^(?:刚才|这一?轮|上一?轮)(?:都)?(?:做|走)了哪(?:些|几)步$|^(?:列出|看看)(?:刚才|这一?轮|上一?轮)的步骤$`],
].map(([kind, p]) => [kind, new RegExp(p, 'iu')]);
const EN = [
  ['commands', /^(?:what|which) commands (?:did you|have you|did claude) (?:just )?r[ua]n$/i],
  ['files', /^(?:what|which) files (?:did you|have you|did claude) (?:just )?(?:edit(?:ed)?|writ(?:e|ten)|touch(?:ed)?|created?)$/i],
  ['read', /^(?:what|which) files (?:did you|have you|did claude) (?:just )?(?:read|look(?:ed)? at|open(?:ed)?)$/i],
  ['removed', /^(?:did|have) (?:you|claude) (?:just )?(?:deleted?|removed?) (?:anything|any files?|something)$|^what did (?:you|claude) (?:just )?(?:delete|remove)$/i],
  ['installed', /^(?:did|have) (?:you|claude) (?:just )?install(?:ed)? (?:anything|any packages?|something)$|^what did (?:you|claude) (?:just )?install$/i],
  ['build', /^(?:did the build (?:pass|work|succeed)|did it (?:build|compile)|how did the build go)$/i],
  ['failed', /^(?:刚才)?(?:报错了|成功了|失败了)(?:吗|没有?)$/u],
  ['failed', /^(?:did (?:it|that) (?:work|fail|succeed)|was it successful|any errors|were there (?:any )?errors|did any(?:thing| commands?) fail|which commands failed)$/i],
  ['all', /^what did (?:you|claude) just do$|^what steps did (?:you|claude) take$|^(?:show|list) (?:me )?the steps$/i],
];

// 'commands', 'files', 'read', 'removed', 'installed', 'build', 'failed' or 'all'; or null.
export function readDid(text) {
  const said = String(text ?? '').trim().replace(/[。.？?！!]+$/u, '');
  const zh = said.replace(/\s+/g, '');
  return ZH.find(([, p]) => p.test(zh))?.[0] ?? EN.find(([, p]) => p.test(said))?.[0] ?? null;
}

const SHELL = new Set(['Bash', 'PowerShell']);
const WRITES = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const REMOVES = /(?:^|[\s;&|(])(?:rm|del|erase|rmdir|rd|unlink|rimraf|remove-item|ri)\s|\bgit\s+(?:rm|clean)\b|\s-delete\b|\brmtree\b/i;
const INSTALLS = /\b(?:npm|pnpm|yarn|bun)\s+(?:\S+\s+)*?(?:i|install|add|ci)\b|\b(?:pip3?|uv|pipx|poetry|cargo|gem|go|brew|apt(?:-get)?|winget|choco|scoop|dotnet)\s+(?:\S+\s+)*?(?:install|add|get)\b/i;
const BUILDS = /\b(?:tsc|vite\s+build|webpack|rollup|esbuild|next\s+build|make|cmake|cargo\s+(?:build|check)|go\s+build|gradlew?|mvn|dotnet\s+build|pio\s+run|msbuild)\b|\b(?:npm|pnpm|yarn|bun)\s+(?:\S+\s+)*?(?:build|compile|typecheck)\b/i;
const commandOf = (s) => s.command || s.summary || s.tool;
const first = (s, most = 80) => commandOf(s).split('\n')[0].slice(0, most);

// steps: manager.steps(). null when the steps do not tell, and Claude has to be asked. tell(text) puts a text on the watch, open(file) shows a file of the project. {voice, page?} for `offer`.
export function didText(kind, steps, { tell, open }) {
  const over = steps.filter((s) => SHELL.has(s.tool) && s.ms !== undefined);
  if (kind === 'build' && !over.some((s) => BUILDS.test(commandOf(s)))) return null;
  if (kind === 'failed' && !over.length) return null;
  if (!steps.length) return { voice: T.none };
  const commands = steps.filter((s) => SHELL.has(s.tool));
  const failed = commands.filter((s) => s.failed).length;
  const row = (s) => ({
    label: SHELL.has(s.tool) ? first(s) : s.file || s.summary || s.tool,
    detail: [s.tool, s.failed ? T.failed : '', s.ms >= 1000 ? lasted(s.ms) : ''].filter(Boolean).join(' · '),
    run: () => (s.file && !SHELL.has(s.tool) ? open(s.file) : tell(`${s.tool}\n${commandOf(s)}${s.failed ? `\n\n${T.failed}` : ''}`)),
  });
  const page = (list) => () => ({ title: T.title, all: true, items: list.slice(-SHOWN).reverse().map(row) });
  const names = (files) => files.slice(0, NAMED).map((f) => f.split('/').at(-1)).join(pick('、', ', ')) + (files.length > NAMED ? pick(' 等', ' and more') : '');
  const of = (list) => [...new Map(list.map((s) => [s.file || s.summary, s])).values()];

  if (kind === 'build') {
    const last = over.findLast((s) => BUILDS.test(commandOf(s)));
    return { voice: last.failed ? pick(`最近一次没成功：${first(last)}。`, `The latest one failed: ${first(last)}.`) : pick(`最近一次成功了：${first(last)}，用了 ${lasted(last.ms)}。`, `The latest one worked: ${first(last)}, in ${lasted(last.ms)}.`), page: page([last]) };
  }
  if (kind === 'failed') {
    const bad = over.filter((s) => s.failed);
    if (!bad.length) return { voice: pick(`这一轮的 ${over.length} 条命令都没报错。`, `None of the ${plural(over.length, 'command')} of this turn failed.`) };
    return { voice: pick(`这一轮有 ${bad.length} 条命令没成功。最近一条：${first(bad.at(-1))}。`, `${plural(bad.length, 'command')} failed in this turn. The latest: ${first(bad.at(-1))}.`), page: page(bad) };
  }
  if (kind === 'commands') {
    if (!commands.length) return { voice: T.noCommands };
    return {
      voice: pick(`这一轮跑了 ${commands.length} 条命令${failed ? `，${failed} 条没成功` : ''}。最近一条：${first(commands.at(-1))}。`, `It ran ${plural(commands.length, 'command')} in this turn${failed ? `, ${failed} of them failed` : ''}. The latest: ${first(commands.at(-1))}.`),
      page: page(commands),
    };
  }
  if (kind === 'files' || kind === 'read') {
    const list = of(steps.filter((s) => (kind === 'read' ? s.tool === 'Read' : WRITES.has(s.tool))));
    if (!list.length) return { voice: kind === 'read' ? T.noReads : T.noFiles };
    const said = names(list.map((s) => s.file || s.summary));
    return { voice: kind === 'read' ? pick(`这一轮读了 ${list.length} 个文件：${said}。`, `It read ${plural(list.length, 'file')} in this turn: ${said}.`) : pick(`这一轮改了 ${list.length} 个文件：${said}。`, `It changed ${plural(list.length, 'file')} in this turn: ${said}.`), page: page(list) };
  }
  if (kind === 'removed' || kind === 'installed') {
    const gone = kind === 'removed';
    const list = commands.filter((s) => (gone ? REMOVES : INSTALLS).test(commandOf(s)));
    // Only what a command says can be known: that is said, so that "nothing" is not taken for a promise.
    if (!list.length) return { voice: !commands.length ? pick(`这一轮没有跑命令，所以没有${gone ? '删' : '装'}东西。`, `It ran no command in this turn, so nothing was ${gone ? 'deleted' : 'installed'}.`) : `${pick(`这一轮的 ${commands.length} 条命令里没看到${gone ? '删除' : '安装'}。`, `None of the ${plural(commands.length, 'command')} of this turn says so. `)}${T.hidden}` };
    return { voice: pick(`有 ${list.length} 条命令${gone ? '会删' : '会装'}东西。最近一条：${first(list.at(-1))}。`, `${plural(list.length, 'command')} that ${gone ? 'delete' : 'install'} things. The latest: ${first(list.at(-1))}.`), page: page(list) };
  }
  const wrote = of(steps.filter((s) => WRITES.has(s.tool))).length;
  const read = of(steps.filter((s) => s.tool === 'Read')).length;
  const parts = [
    commands.length ? pick(`跑了 ${commands.length} 条命令`, `ran ${plural(commands.length, 'command')}`) : '',
    wrote ? pick(`改了 ${wrote} 个文件`, `changed ${plural(wrote, 'file')}`) : '',
    read ? pick(`读了 ${read} 个文件`, `read ${plural(read, 'file')}`) : '',
  ].filter(Boolean);
  return { voice: parts.length ? pick(`这一轮${parts.join('，')}。`, `In this turn it ${parts.join(', ')}.`) : pick(`这一轮有 ${steps.length} 步。`, `${plural(steps.length, 'step')} in this turn.`), page: page(steps) };
}
