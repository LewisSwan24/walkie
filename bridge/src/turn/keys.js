// "按键怎么用", "how do the keys work": what the two keys do on each screen, the same table as in docs/guide.md.
import { pick, strings } from '../i18n.js';

const T = strings({
  title: ['两个键怎么用', 'The two keys'],
  voice: [
    '正面键：短按选中或允许，按住说话。侧面键：短按打开菜单或到下一行，按住返回。每个画面的细节在表上。',
    'Front key: a press picks or allows, holding it lets you talk. Side key: a press opens the list or goes to the next row, holding it goes back. The watch has the details for each screen.',
  ],
  front: ['正面键短按', 'Front key'],
  frontHeld: ['正面键按住', 'Front key, held'],
  side: ['侧面键短按', 'Side key'],
  sideHeld: ['侧面键按住', 'Side key, held'],
  ok: ['知道了', 'Got it'],
});
// [the screen, front, front held, side, side held]
const SCREENS = [
  [['时钟', 'Clock'], ['再说一遍上次的回答', 'says the last answer again'], ['说话', 'talk'], ['打开菜单', 'opens the list'], ['你设的快捷', 'your shortcut']],
  [['Claude 在忙', 'Claude at work'], null, ['说话', 'talk'], ['打开菜单', 'opens the list'], ['让 Claude 停下', 'stops Claude']],
  [['回答', 'An answer'], ['打开短回复', 'opens short replies'], ['说话', 'talk'], ['翻页，最后一页关闭', 'next page, then closes'], null],
  [['批准请求', 'A request'], ['允许，红色的要按两下', 'allows it, twice when it is red'], ['拒绝并说明原因', 'says no, with your reason'], ['拒绝', 'says no'], ['翻页', 'next page']],
  [['菜单', 'A list'], ['选中这一行', 'picks the row'], ['说话', 'talk'], ['下一行', 'next row'], ['返回', 'back']],
  [['没连上', 'Not connected'], ['看上一个回答', 'shows the last answer'], ['录一条留言', 'records a note'], ['设置', 'settings'], null],
];
const NAMES = ['front', 'frontHeld', 'side', 'sideHeld'];

// {voice, page} for `offer` in turn/turn.js.
export function keysHelp() {
  const screen = ([title, ...does]) => ({
    label: pick(...title),
    open: () => ({ title: pick(...title), text: does.map((d, i) => d && `${T[NAMES[i]]}${pick('：', ': ')}${pick(...d)}`).filter(Boolean).join('\n'), items: [{ label: T.ok, run: () => {} }] }),
  });
  return { voice: T.voice, page: () => ({ title: T.title, all: true, items: SCREENS.map(screen) }) };
}
