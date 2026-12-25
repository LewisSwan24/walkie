// The names of the watch's lists, and "打开代码" or "open code", which opens one without going there key by key. A bare name does nothing: "代码" may as
// well be the answer to something Claude has asked.
import { strings } from '../i18n.js';

const NAMES = {
  home: ['菜单', 'Menu'],
  projects: ['项目', 'Projects'],
  phrases: ['快捷短语', 'Quick phrases'],
  recent: ['最近的回答', 'Recent answers'],
  kept: ['收藏的回答', 'Answers I kept'],
  talk: ['这个对话', 'This conversation'],
  talks: ['以前的对话', 'Earlier conversations'],
  code: ['代码', 'Code'],
  marks: ['存档', 'Checkpoints'],
  lastTurn: ['刚才改的文件', 'Changed just now'],
  branches: ['分支和提交', 'Branches, commits'],
  github: ['GitHub', 'GitHub'],
  look: ['找和看', 'Look around'],
  packages: ['依赖和环境', 'Packages, setup'],
  scripts: ['项目脚本', 'Project scripts'],
  commands: ['项目命令', 'Commands'],
  day: ['今天', 'Today'],
  // Two lists of what is still to come: what Claude is to do, and what only reminds them.
  queue: ['交给 Claude 的', 'For Claude'],
  reminders: ['提醒我的', 'For me'],
  device: ['手表和电脑', 'Walkie and PC'],
  pc: ['这台电脑', 'This PC'],
  safety: ['批准和安全', 'Approvals, safety'],
};
export const LISTS = strings(NAMES);

const plain = (s) => s.toLowerCase().replace(/[\s,，。.!！?？]+/g, '');
const BY_NAME = new Map([
  ...Object.entries(NAMES).flatMap(([key, names]) => names.map((n) => [plain(n), key])),
  ...[['主菜单', 'home'], ['笔记', 'reminders'], ['备忘', 'reminders'], ['提醒', 'reminders'], ['排队的事', 'queue'], ['列表', 'home'], ['短语', 'phrases'], ['分支', 'branches'], ['脚本', 'scripts'], ['命令', 'commands'], ['对话', 'talks'], ['电脑', 'pc'], ['手表', 'device'], ['批准', 'safety'], ['安全', 'safety']],
  ...[['mainmenu', 'home'], ['notes', 'reminders'], ['memos', 'reminders'], ['reminders', 'reminders'], ['linedup', 'queue'], ['list', 'home'], ['phrases', 'phrases'], ['branches', 'branches'], ['packages', 'packages'], ['scripts', 'scripts'], ['conversations', 'talks'], ['safety', 'safety'], ['approvals', 'safety']],
]);

// Which list they want open, or null. "打开 GitHub" is the web page on the PC (desktop/open-web.js), so that list has to be called a list.
const OTHER_PROJECT = /^(?:我要|我想)?(?:换一?个|换别的|切换|选个|选一个|下一个|有哪些)项目$|^(?:switch|change|pick|choose)(?:a|the|to)?(?:another|other|next)?projects?$|^(?:the)?nextproject$/;
const TALKS = /^(?:继续|恢复|接着|回到)(?:昨天|以前|之前|上次|前几天)的?对话$|^(?:continue|resume)(?:the|my)?(?:conversationfromyesterday|yesterdaysconversation|earlierconversation|oldconversation)$|^(?:看看|看一下|打开|找)?(?:以前|之前|过去|昨天|历史|前几天)的?对话(?:有哪些|列表)?$|^有哪些(?:以前的)?对话$|^(?:show|list|open)(?:me)?(?:my|the)?(?:old|earlier|previous|past)(?:conversations|talks|chats)$/;
const PHRASES = /^(?:我)?(?:有哪些|有什么|看看|我的)(?:快捷)?短语$|^(?:show|list)?(?:me)?my(?:quick)?phrases$/;
const SCRIPTS = /^(?:有|看看)(?:哪些|什么)?(?:项目)?脚本$|^能跑(?:哪些|什么)(?:脚本|命令)?$|^(?:what|which)scripts(?:arethere|doeswehave|dowehave|canirun)$|^(?:show|list)(?:me)?(?:the)?scripts$/;
const KEPT = /^(?:(?:我)?(?:有哪些|有什么|看看|看一下|我的)收藏(?:的回答)?|我收藏了(?:什么|哪些)|(?:show)?(?:me)?my(?:starred|kept|bookmarked)answers|(?:the)?answersikept)$/;
const QUEUE = /^(?:看看|清空|清掉)?(?:队列|排队的)(?:里)?(?:还)?(?:有)?(?:什么|哪些|几件)?(?:事|任务)?$|^what'?s?(?:is|are)?queued(?:up)?$|^(?:还)?有?(?:几件|多少)(?:事|活|任务)?(?:还)?(?:在|没)排(?:队|着)的?$|^(?:排队|排着)的?(?:事|活|任务)?(?:有)?(?:哪些|什么|几件|多少)$|^howmany(?:things)?(?:are)?(?:linedup|inthequeue|waitinginthequeue)$|^(?:还)?(?:有)?(?:什么|哪些)(?:事|活|任务)?(?:在|还在)?排(?:队|着)(?:的)?$|^(?:后面)?(?:还)?排着(?:什么|哪些|几件事?)$|^(?:取消|清空|清掉|看看|不要)排队(?:的事?)?$|^(?:后面|排队)的(?:事)?都(?:不做了|取消|不要了)$|^(?:what'?s|whatis|show)(?:me)?(?:linedup|in?thequeue|thequeue)$|^(?:clear|cancel|empty|show)(?:me)?thequeue$/;
const MEMOS = /^(?:(?:我)?(?:有哪些|有什么|看看|看一下|我的)(?:备忘|笔记)|我(?:都)?记了(?:什么|哪些|些什么)|(?:show|read)(?:me)?my(?:notes|memos)|whataremy(?:notes|memos)|my(?:notes|memos)|whatdidinote(?:down)?)$/;

export function readList(text) {
  const said = plain(String(text ?? ''));
  if (MEMOS.test(said)) return 'reminders';
  if (QUEUE.test(said)) return 'queue';
  if (KEPT.test(said)) return 'kept';
  if (SCRIPTS.test(said)) return 'scripts';
  if (PHRASES.test(said)) return 'phrases';
  if (TALKS.test(said)) return 'talks';
  if (OTHER_PROJECT.test(said)) return 'projects';
  const named = /^(?:请|帮我)?(?:打开|看看|回到|去)?(.+?)(?:的)?(?:菜单|列表|这一页)$/.exec(said) ?? /^(?:open|goto|show)?(?:the)?(.+?)(?:list|menu|page)$/.exec(said);
  const opened = /^(?:请|帮我)?(?:打开|回到)(.+)$/.exec(said) ?? /^(?:open|goto)(?:the)?(.+)$/.exec(said);
  const list = named && BY_NAME.get(named[1]);
  if (list) return list;
  const key = opened && BY_NAME.get(opened[1]);
  return key && key !== 'github' ? key : null;
}
