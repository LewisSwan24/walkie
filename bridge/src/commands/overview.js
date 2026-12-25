// `walkie help`: every command in a line, by what it is for. `walkie help <command>` has the details (usage.js), and `walkie help --all` the whole text.
import { pick } from '../i18n.js';

const GROUPS = [
  [['开始', 'Getting started'], [
    ['(no command)', '运行 walkie，按 Ctrl+C 结束', 'runs walkie until Ctrl+C'],
    ['demo', '用模拟的手表试一试，不需要硬件和密钥', 'a simulated watch in the browser: no hardware, no keys'],
    ['setup', '第一次使用，一步一步设置', 'the first start, one question at a time'],
    ['doctor', '检查缺什么、怎么补', 'looks for what is missing and says what to do'],
    ['pair', '给手表一把新的配对密钥', 'a new pairing key for the watch'],
    ['wifi', '手表记住的 Wi-Fi', "the watch's Wi-Fi networks"],
    ['relay', '不在同一个网络时用的中继', 'the relay, for when it is on another network'],
    ['autostart', '登录电脑时自动打开', 'opens walkie when you log in'],
    ['update', '看看有什么新的，问过你再更新', 'what is new, and brings it here after your yes'],
  ]],
  [['每天用', 'Every day'], [
    ['open', '打开对话页面', 'the page in your browser'],
    ['status', '每个项目在做什么', 'what every project is doing'],
    ['send', '从终端交给 Claude 一件事', 'gives Claude something to do from the terminal'],
    ['here', '让手表切到当前文件夹的项目', 'the watch goes to the project of this folder'],
    ['checkpoint', '记住所有文件现在的样子', 'keeps how all files are now, to go back to'],
    ['sentences', '能对手表说的话', 'what you can say to the watch'],
  ]],
  [['看项目', 'Looking at a project'], [
    ['checkup', '密钥、分支、依赖和没收尾的事', 'keys, branches, packages and loose ends'],
    ['branch', '这个分支比主分支多了什么，会不会冲突', 'what the branch has over the main one, and what would clash'],
    ['standup', '上个工作日到现在提交了什么', 'what you committed since the last working day'],
    ['report', '最近几天的提交、回答和用时', 'commits, answers and time of the last days'],
  ]],
  [['说过的话', 'What was said'], [
    ['history', '搜索你和 Claude 说过的话', 'searches what was said and answered'],
    ['find', '在 Claude Code 自己保存的对话里找', "searches Claude Code's own conversations"],
    ['export', '把一个项目的对话存成文件', "a project's conversation as a file"],
  ]],
  [['从别的程序里用', 'From other programs'], [
    ['run', '运行一条命令，结束了告诉手表', 'runs a command and tells the wrist when it is over'],
    ['notify', '让手表说一句话', 'says a text on the wrist'],
    ['ask', '在手表上问一个问题，打印答案', 'asks on the wrist and prints the answer'],
    ['hooks', '电脑上的 Claude Code 有消息也告诉手表', 'Claude Code sessions at the PC tell the wrist, too'],
    ['mcp', '让别的智能体也用得上手表', 'for another agent: it can tell or ask on the wrist'],
  ]],
  [['设置和出问题时', 'Settings, and when something is wrong'], [
    ['projects', '加一个项目，或者拿掉', 'adds a project, or takes one out'],
    ['rules', '批准请求的固定回答', 'standing answers to requests'],
    ['config', '页面上没有开关的设置', 'settings that have no switch on the page'],
    ['backup', '备份项目、规则、提醒和设置', 'projects, rules, reminders and choices in one file'],
    ['restore', '从备份恢复', 'brings a backup back'],
    ['log', '什么时候连上、哪里出错', 'what connected and what failed'],
    ['unlock', '忘了按键锁的按法', 'opens the key lock when its pattern is forgotten'],
    ['lost', '手表丢了', 'for a watch that is gone'],
    ['completion', '按 Tab 补全这些命令', 'has Tab complete these commands'],
  ]],
];

export function overview({ colour = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR } = {}) {
  const bold = (s) => (colour ? `\x1b[1m${s}\x1b[0m` : s);
  return [
    pick('用法：walkie <命令>，也可以写成 node bridge/bin/walkie.js <命令>', 'usage: walkie <command>, or node bridge/bin/walkie.js <command>'),
    ...GROUPS.flatMap(([title, rows]) => ['', bold(pick(...title)), ...rows.map(([name, zh, en]) => `  ${(name.startsWith('(') ? pick('（不写）', name) : name).padEnd(name.startsWith('(') ? pick(10, 14) : 14)}${pick(zh, en)}`)]),
    '',
    pick('一个命令的详细用法：walkie help <命令>。全部写在一起的：walkie help --all', 'More about one: walkie help <command>. All of it: walkie help --all'),
  ].join('\n');
}
