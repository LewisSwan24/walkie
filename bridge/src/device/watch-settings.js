// The watch's own settings, by voice: "屏幕亮一点", "表盘换成指针", "打开抬腕亮屏", "watch letters warm". The names and the values are the ones the watch
// shows (firmware/lib/ui/src/ui/strings.cpp), and the simulated watch takes its lists from here. What could as well be about their code, such as the
// colour of some letters, counts only when they name the watch. The key lock is not here: it is set on the watch alone.
import { pick, strings } from '../i18n.js';

export const NAMES = strings({
  brightness: ['亮度', 'Brightness'],
  sleep: ['自动熄屏', 'Screen off after'],
  sounds: ['提示音', 'Sounds'],
  raise: ['抬腕亮屏', 'Raise to wake'],
  faceDown: ['扣下静音', 'Face down: hush'],
  face: ['表盘', 'Clock face'],
  big: ['大字回答', 'Large answers'],
  dock: ['充电时亮时钟', 'Clock on charge'],
  flip: ['换手戴', 'Other wrist'],
  hour12: ['12 小时制', '12-hour clock'],
  tune: ['提示音样式', 'Sound set'],
  night: ['夜里调暗调轻', 'Softer at night'],
  ink: ['字的颜色', 'Letters'],
});
const LISTS = strings({
  onOff: [['关', '开'], ['Off', 'On']],
  brightness: [['1/5', '2/5', '3/5', '4/5', '5/5'], ['1/5', '2/5', '3/5', '4/5', '5/5']],
  sleep: [['15 秒', '30 秒', '1 分钟', '5 分钟', '不熄'], ['15 s', '30 s', '1 min', '5 min', 'Never']],
  sounds: [['关', '轻', '响'], ['Off', 'Soft', 'Loud']],
  face: [['数字', '指针', '大字', '下个提醒'], ['Figures', 'Hands', 'Large', 'Next up']],
  tune: [['铃声', '木声', '低音'], ['Bell', 'Wood', 'Low']],
  ink: [['白', '暖黄', '绿'], ['White', 'Warm', 'Green']],
});
// The words of each value of a setting, in the order the watch counts them.
export const valuesOf = (name) => LISTS[Object.hasOwn(LISTS, name) ? name : 'onOff'];

// The pages the watch keeps them on (settings.cpp).
export const PAGES = { screen: ['sleep', 'raise', 'big', 'ink', 'night', 'flip'], sound: ['sounds', 'tune', 'faceDown'], clock: ['face', 'hour12', 'dock'] };
export const PAGE_NAMES = strings({ screen: ['屏幕', 'Screen'], sound: ['声音', 'Sound'], clock: ['时钟', 'Clock'] });
// For the page in the browser, which draws whatever it is given: [{title, rows: [{name, label, values}]}]; `values` is null for on and off.
export const settingsList = () =>
  Object.entries(PAGES).map(([page, names]) => ({
    title: PAGE_NAMES[page],
    rows: (page === 'screen' ? ['brightness', ...names] : names).map((name) => ({ name, label: NAMES[name], values: Object.hasOwn(LISTS, name) ? valuesOf(name) : null })),
  }));

const SLEEP_S = [15, 30, 60, 300];
const NUMBERS = { 一: 1, 二: 2, 两: 2, 三: 3, 五: 5, 十: 10, 十五: 15, 三十: 30, 半: 0.5, one: 1, two: 2, five: 5, fifteen: 15, thirty: 30, half: 0.5 };
const count = (s) => (/^\d+$/.test(s) ? Number(s) : NUMBERS[s] ?? NaN);
const sleepFor = (seconds) => (seconds > 0 ? SLEEP_S.reduce((best, s, i) => (Math.abs(s - seconds) < Math.abs(SLEEP_S[best] - seconds) ? i : best), 0) : null);

const ZH_ON = '打开|开启|启用|开';
const ZH_OFF = '关掉|关闭|关上|停用|关';
// A setting that is on or off: the names nobody would use for anything else, then the ones that need "手表" with them.
const ZH_FLAGS = [
  ['raise', '抬腕亮屏|抬手亮屏|抬腕唤醒', ''],
  ['faceDown', '扣下静音|翻面静音|扣着静音', ''],
  ['big', '大字回答', '大字|大字模式|大字显示'],
  ['dock', '充电时亮时钟|充电时亮着时钟', '充电时钟|床头时钟'],
  ['flip', '换手戴', ''],
  ['hour12', '', '12小时制|十二小时制'],
  ['night', '夜里调暗调轻', '夜间模式|夜里调暗'],
];
const EN_FLAGS = [
  ['raise', 'raise to wake', ''],
  ['faceDown', 'face[- ]down (?:hush|mute)', ''],
  ['big', 'large answers|big answers', 'large letters|big letters|large text'],
  ['dock', 'clock on charge', ''],
  ['flip', 'other wrist', ''],
  ['hour12', '', '12[- ]hour clock|twelve[- ]hour clock'],
  ['night', 'softer at night', 'night mode'],
];
const either = (own, shared, watch) => [own && `(?:${watch})?(?:${own})`, shared && `(?:${watch})(?:${shared})`].filter(Boolean).join('|');
const FLAGS = [
  ...ZH_FLAGS.flatMap(([name, own, shared]) => {
    const it = either(own, shared, '手表(?:上)?的?');
    return [...(own ? [[new RegExp(`^(?:${own})$`), name, 1]] : []), ...[[ZH_ON, 1], [ZH_OFF, 0]].flatMap(([verb, value]) => [[new RegExp(`^(?:${verb})(?:${it})$`), name, value], [new RegExp(`^把?(?:${it})(?:${verb})(?:了|吧)?$`), name, value]])];
  }),
  ...EN_FLAGS.flatMap(([name, own, shared]) => {
    const it = either(own, shared, "(?:the |my )?watch(?:'s)? ");
    return [['on', 1], ['off', 0]].flatMap(([verb, value]) => [[new RegExp(`^(?:turn|switch) ${verb} (?:${it})$`), name, value], [new RegExp(`^(?:turn |switch )?(?:${it}) ${verb}$`), name, value]]);
  }),
];

const ZH_END = /(?:表盘|色|样式|的|了|吧)+$/;
const EN_END = / (?:figures|ones|reminder|please)$/;
const ZH_VALUES = [
  [/^把?(?:手表的?)?表盘(?:换成|改成|变成|改用|用|选)(.+)$/, 'face', [/^数字$/, /^指针$/, /^大数?字$/, /^下一?个提醒$/]],
  [/^把?手表(?:上)?的?字(?:的?颜色)?(?:换成|改成|变成|调成|改用|用)(.+)$/, 'ink', [/^白$/, /^暖?黄$/, /^绿$/]],
  [/^把?(?:手表的?)?提示音(?:样式)?(?:换成|改成|改用|用)(.+)$/, 'tune', [/^铃声?$/, /^木声?$/, /^低音?$/]],
  [/^把?手表的?提示音(?:调|弄|开|改成?)?(.+)$/, 'sounds', [/^(?:关掉|关闭|关上|关|没有)$/, /^(?:轻|小)(?:一?点|一?些|声)?$/, /^(?:响|大)(?:一?点|一?些|声)?$/]],
];
const EN_VALUES = [
  [/^(?:change |set |switch |turn )?(?:the |my )?(?:watch|clock) face (?:to )?(?:the )?(.+)$/, 'face', [/^(?:figures|numbers|digital)$/, /^(?:hands|analogu?e?)$/, /^(?:large|big)$/, /^next(?: up)?$/]],
  [/^(?:make |change |set |turn )?(?:the |my )?(?:watch(?:'s)? letters|letters on (?:the|my) watch) (?:to )?(.+)$/, 'ink', [/^white$/, /^warm$|^yellow$/, /^green$/]],
  [/^(?:change |set |switch )?(?:the |my )?watch(?:'s)? sound set (?:to )?(.+)$/, 'tune', [/^bells?$/, /^wood$/, /^low$/]],
  [/^(?:make |set |turn )?(?:the |my )?watch(?:'s)? sounds (?:to )?(.+)$/, 'sounds', [/^off$/, /^soft(?:er)?$|^quiet(?:er)?$/, /^loud(?:er)?$/]],
];

// "音量调到三", "音量开到最大", "volume to 50 percent", "现在音量多少": the watch has five steps of volume. {to} is 0 to 4, or 'ask'. Only a sentence
// that says volume, since "声音" may be a sound in the app they are making.
const LEVEL = { ...NUMBERS, 四: 4, three: 3, four: 4 };
const VOLUME = [
  /^把?(?:手表的?)?音量(?:调|开|设|改|弄)?(?:到|成|为)?(?:第)?(百分之)?([\d一二三四五六七八九十]+)(%|[档格级])?$/,
  /^(?:set |turn |put )?(?:the )?volume (?:to |at )?()(\d+|one|two|three|four|five)( ?%| percent)?$/,
];
const HAN = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const numberIn = (s) => (/^\d+$/.test(s) ? Number(s) : LEVEL[s] ?? (/十/.test(s) ? (HAN[s.split('十')[0]] ?? 1) * 10 + (HAN[s.split('十')[1]] ?? 0) : NaN));
function readVolume(said, en) {
  if (/^(?:现在的?|手表的?)*音量(?:是)?(?:多少|多大|几档?|第几档)$/.test(said) || /^(?:what is|what's|how loud is) (?:the )?volume(?: at)?$/.test(en)) return { name: 'volume', to: 'ask' };
  const most = /^把?(?:手表的?)?(?:音量)(?:调|开|设|放)?(?:到|成)?最(大|高|响|小|低|轻)(?:声)?$/.exec(said)?.[1] ?? /^(?:turn |set |put )?(?:the )?volume (?:to |at )?(?:the )?(max|maximum|full|min|minimum|lowest)$/.exec(en)?.[1];
  if (most) return { name: 'volume', to: /^(?:[大高响]|max|maximum|full)$/.test(most) ? 4 : 0 };
  const m = VOLUME[0].exec(said) ?? VOLUME[1].exec(en);
  if (!m) return null;
  const n = numberIn(m[2]);
  const percent = Boolean(m[1]) || /%|percent/.test(m[3] ?? '') || n > 5;
  if (!(n >= 0) || n > 100) return null;
  return { name: 'volume', to: percent ? Math.round(n / 25) : Math.max(0, n - 1) };
}

// What they ask of the watch itself: {open: 'settings' | 'status'}, {name, to} with a value, 'up', 'down' or 'other', or null when it is about
// something else.
export function readWatchSetting(text) {
  const whole = String(text ?? '').trim().replace(/[。！!.,，、?？]+$/, '').toLowerCase();
  const said = whole.replace(/\s+/g, '').replace(/^(?:请你?|麻烦|帮我|给我)+/, '');
  const en = whole.replace(/\s+/g, ' ').replace(/^please /, '').replace(/ please$/, '');
  if (!said || said.length > 40) return null;

  const volume = readVolume(said, en);
  if (volume) return volume;
  if (/^(?:打开|看看|看一?下|进入?)?手表的?设置$/.test(said) || /^(?:open |show |go to )?(?:the |my )?watch(?:'s)? settings$/.test(en)) return { open: 'settings' };
  if (/^(?:手表|设备)(?:还)?(?:连着|连上了?|在线|连接)(?:没有|没|吗|了吗|正常吗)?$/.test(said) || /^(?:is )?(?:the |my )?watch (?:still )?connected$/.test(en)) return { open: 'status' };
  if (/^(?:打开|看看|看一?下)?(?:手表|设备)的?状态$/.test(said) || /^(?:open |show )?(?:the |my )?watch(?:'s)? status$/.test(en)) return { open: 'status' };

  if (/^(?:让|把)?(?:手表的?屏幕|手表|屏幕|亮度|手表的?亮度|屏幕的?亮度)(?:再|稍微|调|变|弄|更)*(?:亮|高)(?:一?点儿?|一?些|一[格档])$/.test(said) || /^(?:make )?(?:the |my )?(?:watch|watch screen|screen)(?: a (?:bit|little))? brighter$/.test(en)) return { name: 'brightness', to: 'up' };
  if (/^(?:让|把)?(?:手表的?屏幕|手表|屏幕|亮度|手表的?亮度|屏幕的?亮度)(?:再|稍微|调|变|弄|更)*(?:暗|低)(?:一?点儿?|一?些|一[格档])$/.test(said) || /^(?:(?:make )?(?:the |my )?(?:watch|watch screen|screen)(?: a (?:bit|little))? (?:dimmer|darker)|dim (?:the |my )?(?:watch|screen))$/.test(en)) return { name: 'brightness', to: 'down' };
  // As a complaint: "手表太暗了", "my watch is too bright".
  const wrong = /^(?:手表(?:的?屏幕)?|屏幕)(?:太|有点儿?|好)(暗|亮)(?:了|了点)?$/.exec(said)?.[1] ?? /^(?:the |my )?(?:watch(?: screen)?|screen)(?: is|'s)? too (dark|dim|bright)$/.exec(en)?.[1];
  if (wrong) return { name: 'brightness', to: /^(?:暗|dark|dim)$/.test(wrong) ? 'up' : 'down' };
  if (/^手表(?:的?(?:屏幕|画面))?(?:戴|是)?(?:反了|倒了|倒过来了|是反的|是倒的|上下颠倒了?)$/.test(said) || /^手表(?:反过来|倒过来|换(?:到|成)?(?:左手|右手|另一只手))戴?$/.test(said) || /^(?:the |my )?watch(?: screen)? is upside down$/.test(en)) return { name: 'flip', to: 'other' };
  const most = /^把?(?:手表的?|屏幕的?)?(?:屏幕|亮度)?(?:调|开|变)(?:到|成)?最(亮|高|暗|低)$/.exec(said);
  if (most && /手表|屏幕|亮度/.test(said)) return { name: 'brightness', to: /[亮高]/.test(most[1]) ? 4 : 0 };

  if (/^(?:我)?(?:要|想)?(?:换(?:到|成)?(?:另一只手|左手|右手)(?:上)?戴|戴(?:到|在)?(?:另一只手|左手|右手)(?:上)?)(?:了)?$/.test(said) || /^(?:i am wearing it on |i wear it on |switch to )(?:my |the )?(?:other|left|right) (?:wrist|hand)$/.test(en)) return { name: 'flip', to: 'other' };
  if (/^把?手表的?(?:时间|时钟)?(?:用|换成|改成)(?:24|二十四)小时制$/.test(said) || /^(?:use )?(?:a |the )?24[- ]hour clock on (?:the|my) watch$/.test(en)) return { name: 'hour12', to: 0 };
  if (/^把?手表的?(?:时间|时钟)?(?:用|换成|改成)(?:12|十二)小时制$/.test(said) || /^(?:use )?(?:a |the )?12[- ]hour clock on (?:the|my) watch$/.test(en)) return { name: 'hour12', to: 1 };

  // "手表字大一点", "make the letters on my watch bigger": there are two sizes.
  const size = /^(?:让|把)?手表(?:上)?的?字(?:体|号)?(?:再|稍微|调|放|变|弄|改|更|太)*([大小])(?:一?点儿?|一?些|了)?$/.exec(said)?.[1] ?? /^(?:make )?(?:the |my )?(?:watch(?:'s)? (?:letters|text)|(?:letters|text) on (?:the|my) watch) (bigger|larger|smaller)$/.exec(en)?.[1];
  if (size) return { name: 'big', to: Number(/太/.test(said) ? size === '小' : /^(?:大|bigger|larger)$/.test(size)) };

  const zhSleep = /^(?:让|把)?(?:手表的?)?(?:屏幕)?(?:在)?(\d+|十五|三十|[一二两三五十半])(秒钟?|分钟)(?:以后|之后|后)?(?:再|就)?(?:自动)?(?:熄屏|黑屏|熄灭|关屏)$/.exec(said);
  const enSleep = /^(?:turn |switch )?(?:the |my )?watch(?: screen)? off after (\d+|[a-z]+)(?: a)? (seconds?|minutes?)$/.exec(en);
  const sleep = zhSleep ?? enSleep;
  if (sleep) {
    const to = sleepFor(count(sleep[1]) * (/^分|^min/.test(sleep[2]) ? 60 : 1));
    return to === null ? null : { name: 'sleep', to };
  }
  if (/^(?:让)?(?:手表|手表的?屏幕|屏幕)(?:不要|别|不)(?:自动)?(?:熄屏|黑屏|熄灭|熄|关)(?:了)?$/.test(said) || /^(?:让)?(?:手表|手表的?屏幕|屏幕)一直亮着$/.test(said) || /^keep (?:the |my )?watch(?: screen)? on$/.test(en)) return { name: 'sleep', to: 4 };

  const stay = /^(?:手表的?)?屏幕(?:关|熄|黑)得?(?:有点儿?)?太(快|慢)(?:了)?$/.exec(said)?.[1] ?? /^(?:让|把)?(?:手表的?)?(?:屏幕)?(?:亮|熄屏|关屏|亮屏)(?:的)?(?:时间)?(?:再|调|稍微)*(长|久|短)(?:一?点儿?|一?些)$/.exec(said)?.[1] ?? (/^(?:手表的?)?屏幕(?:别|不要)(?:那么|这么)快(?:就)?(?:关|熄|黑)(?:掉|屏)?$/.test(said) ? '长' : null) ?? /^(?:keep )?(?:the |my )?(?:watch |watch's )?screen (?:on|goes off|turns off) (?:too (fast|soon)|(?:for )?(longer))$/.exec(en)?.slice(1).find(Boolean);
  if (stay) return { name: 'sleep', to: /^(?:慢|短)$/.test(stay) ? 'down' : 'up' };

  if (/^(?:关掉|关闭|关上)手表的?提示音$/.test(said) || /^(?:turn|switch) off (?:the |my )?watch(?:'s)? sounds$/.test(en)) return { name: 'sounds', to: 0 };
  if (/^(?:打开|开启)手表的?提示音$/.test(said) || /^(?:turn|switch) on (?:the |my )?watch(?:'s)? sounds$/.test(en)) return { name: 'sounds', to: 1 };
  for (const [list, words, end] of [[ZH_VALUES, said, ZH_END], [EN_VALUES, en, EN_END]]) {
    for (const [pattern, name, values] of list) {
      const wanted = pattern.exec(words)?.[1].replace(end, '');
      const to = wanted === undefined ? -1 : values.findIndex((v) => v.test(wanted));
      if (to >= 0) return { name, to };
    }
  }
  const flag = FLAGS.find(([pattern]) => pattern.test(said) || pattern.test(en));
  return flag ? { name: flag[1], to: flag[2] } : null;
}

// Does it, and gives the sentence for it. device: createDevice.
export function changeWatch({ name, to }, device) {
  if (name === 'volume') {
    const now = device?.state().volume;
    if (now === undefined) return pick('手表没连上。', 'The watch is not connected.');
    if (to === 'ask') return pick(`音量 ${now + 1}，最大是 5。`, `The volume is ${now + 1} of 5.`);
    device.volume(to);
    return pick(`好，音量 ${to + 1}，最大是 5。`, `OK, the volume is ${to + 1} of 5.`);
  }
  const now = device?.state().settings?.[name];
  const values = valuesOf(name);
  if (now === undefined) return pick('手表没连上，或者固件太旧，改不了。', 'The watch is not connected, or its firmware is too old for that.');
  const next = to === 'up' ? now + 1 : to === 'down' ? now - 1 : to === 'other' ? 1 - now : to;
  if (name === 'sleep' && (next < 0 || next >= values.length)) return next < 0 ? pick('已经是最短的 15 秒了。', 'It is at the shortest already: 15 seconds.') : pick('屏幕已经设成不熄了。', 'The screen stays on already.');
  if (next >= values.length) return pick('已经是最亮了。', 'That is as bright as it goes.');
  if (next < 0) return pick('已经是最暗了。', 'That is as dim as it goes.');
  if (next === now) return pick(`${NAMES[name]}本来就是“${values[next]}”。`, `${NAMES[name]} is at "${values[next]}" already.`);
  device.setting(name, next);
  return pick(`好，${NAMES[name]}：${values[next]}。`, `OK. ${NAMES[name]}: ${values[next]}.`);
}
