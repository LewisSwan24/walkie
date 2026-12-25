// The hours of a day that they set by voice: "每天九点给我早报", "morning brief at nine", "晚上十一点到早上七点不要出声", "quiet hours from 11 pm to 7 am",
// and which voice reads. The same settings as on the page.
import { strings } from '../i18n.js';
import { parseReminder } from './when.js';

const T = strings({
  briefSet: [(at) => `好，每天 ${at} 说早报。`, (at) => `OK, a brief every day at ${at}.`],
  briefOff: ['好，不说早报了。', 'OK, no more morning brief.'],
  briefIs: [(at) => (at ? `早报在每天 ${at}。` : '现在没有开早报。说“每天九点给我早报”就能开。'), (at) => (at ? `The brief is at ${at} every day.` : 'There is no morning brief. Say “morning brief at nine” for one.')],
  quietSet: [(a, b) => `好，每天 ${a} 到 ${b} 不出声。请求照样会显示。`, (a, b) => `OK, quiet every day from ${a} to ${b}. Requests still show.`],
  quietOff: ['好，安静时段关了。', 'OK, no more quiet hours.'],
  quietIs: [(q) => (q.on ? `安静时段是 ${q.from} 到 ${q.to}。` : `安静时段关着，设的是 ${q.from} 到 ${q.to}。`), (q) => (q.on ? `Quiet hours are from ${q.from} to ${q.to}.` : `Quiet hours are off. They are set from ${q.from} to ${q.to}.`)],
  title: ['用哪个声音', 'Which voice'],
  style: ['语气', 'Manner'],
  names: [(who) => `${who} 的声音`, (who) => `Voices of ${who}`],
  ask: ['选一个，马上读一句给你听。', 'Pick one and hear a sentence at once.'],
});

// The time of day in a few words, as "7:30", or null. ref: the hour after which a bare "seven" is looked for.
function clock(words, ref) {
  const from = new Date(2026, 0, 5, ref, 0);
  const at = /[a-z]|^\d{1,2}$/i.test(words) ? parseReminder(`remind me at ${words.replace(/^at /i, '')} x`, from) : parseReminder(`${words}提醒我x`, from);
  return at && !at.every && at.about === 'x' ? `${at.at.getHours()}:${String(at.at.getMinutes()).padStart(2, '0')}` : null;
}

const HUSHED = '(?:不要出声|别出声|不出声|不要响|别响|安静|静音|别吵我|不要吵我)';
const BRIEF = [
  /^(?:以后)?每天(.{2,8}?)(?:给我|跟我)?(?:说|播|播报|报|来|做)?(?:一下|一份|个)?早报$/u,
  /^(?:把)?早报(?:时间)?(?:改到|改成|设在|设成|定在|换到|放在)(.{2,8})$/u,
  /^(?:give me |set )?(?:a |the |my )?(?:daily |morning )brief(?:ing)? (?:every (?:day|morning) )?(?:at|to|for) (.{1,12})$/i,
  /^(?:move|change) the (?:morning )?brief(?:ing)? to (.{1,12})$/i,
];
const BRIEF_OFF = /^(?:以后)?(?:关掉|取消|停掉|不要|不用)(?:每天的)?(?:说)?早报(?:了)?$|^(?:turn off|stop|cancel|no more) (?:the |my )?(?:daily |morning )?briefs?(?:ings?)?$/iu;
const BRIEF_ASK = /^早报(?:是|在|设在)?(?:几点|什么时候)$|^(?:when|what time) is (?:the|my) (?:morning )?brief(?:ing)?$/iu;
const QUIET = [
  new RegExp(`^(?=以后|每天|晚上|夜里)(?:以后)?(?:每天)?(?:从)?(.{2,8}?)(?:到|至)(?:第二天)?(.{2,8}?)(?:都|就)?(?:是)?(?:${HUSHED}|安静时段)$`, 'u'),
  /^(?:把)?安静时段(?:改成|改到|设成|设为|设在|是|从|定在)*(.{2,8}?)(?:到|至)(?:第二天)?(.{2,8})$/u,
  /^(?:set |change )?(?:the |my )?quiet hours (?:to |from |are )*(.{1,12}?) (?:to|until|till) (.{1,12})$/i,
  /^(?:be |stay )?quiet every (?:day|night) from (.{1,12}?) (?:to|until|till) (.{1,12})$/i,
];
const QUIET_FROM = [new RegExp(`^(?:以后|每天)+(.{2,8}?)(?:以后|之后|开始|后)(?:都|就)?${HUSHED}$`, 'u'), /^quiet hours from (.{1,12})$/i];
const QUIET_ON = /^(?:打开|开启|开)安静时段$|^(?:turn on|switch on|start) (?:the |my )?quiet hours$/iu;
const QUIET_OFF = /^(?:关掉|关闭|取消|不要)安静时段(?:了)?$|^(?:turn off|switch off|cancel|stop|no) (?:the |my )?quiet hours$/iu;
const QUIET_ASK = /^安静时段(?:是|从)?(?:几点|什么时候)(?:到几点)?$|^几点(?:开始)?(?:安静|静音)$|^(?:when|what) are (?:the|my) quiet hours$/iu;
const VOICES = /^(?:换|选)(?:一)?(?:个|种)?(?:别的|其他)?(?:声音|嗓音|音色)$|^(?:有哪些|有什么)(?:声音|嗓音|音色)$|^换个(?:男|女)(?:声|的声音)$|^(?:change|pick|choose|switch) (?:the |your |a |another )*voice$|^(?:which|what) voices (?:are there|do you have)$|^(?:use )?(?:a |another )different voice$/iu;

// {kind: 'brief', at} with '' for off, {kind: 'quiet', set}, {kind: 'voices'}, either with `ask` for how it is now; or null.
export function readDaily(text) {
  const said = String(text ?? '').trim().replace(/[。.？?！!]+$/u, '');
  if (VOICES.test(said)) return { kind: 'voices' };
  if (BRIEF_ASK.test(said)) return { kind: 'brief', ask: true };
  if (BRIEF_OFF.test(said)) return { kind: 'brief', at: '' };
  if (QUIET_ASK.test(said)) return { kind: 'quiet', ask: true };
  if (QUIET_ON.test(said)) return { kind: 'quiet', set: { on: true } };
  if (QUIET_OFF.test(said)) return { kind: 'quiet', set: { on: false } };
  for (const p of BRIEF) {
    const at = p.exec(said)?.[1];
    if (at) return clock(at, 4) ? { kind: 'brief', at: clock(at, 4) } : null;
  }
  for (const p of QUIET) {
    const m = p.exec(said);
    if (!m) continue;
    const from = clock(m[1], 12);
    const to = from && clock(m[2], Number(from.split(':')[0])); // the first such time after it begins
    return from && to && !/周|星期|礼拜/.test(said) ? { kind: 'quiet', set: { on: true, from, to } } : null;
  }
  for (const p of QUIET_FROM) {
    const from = clock(p.exec(said)?.[1] ?? '', 12);
    if (from) return { kind: 'quiet', set: { on: true, from } };
  }
  return null;
}

// {voice, page?} for `offer`. say(text): reads a sentence with the voice of now.
export function setDaily(wanted, { brief, quiet, voices, say }) {
  if (wanted.kind === 'brief') {
    if (wanted.ask) return { voice: T.briefIs(brief.get()) };
    brief.set(wanted.at);
    return { voice: wanted.at ? T.briefSet(wanted.at) : T.briefOff };
  }
  if (wanted.kind === 'quiet') {
    if (wanted.ask) return { voice: T.quietIs(quiet.get()) };
    quiet.set(wanted.set);
    const q = quiet.get();
    return { voice: q.on ? T.quietSet(q.from, q.to) : T.quietOff };
  }
  const { openai, gemini, styles } = voices.choices();
  const row = (key, value, label) => ({ label, mark: voices.get()[key] === value, run: () => (voices.set({ [key]: value }), say(voices.sample())) });
  const list = (title, items) => ({ label: title, open: () => ({ title, items: items() }) });
  return {
    voice: T.ask,
    page: () => ({
      title: T.title,
      items: [
        list(T.style, () => styles.map((s) => row('style', s.id, s.name))),
        list(T.names('OpenAI'), () => openai.map((v) => row('openai', v, v))),
        list(T.names('Gemini'), () => gemini.map((v) => row('gemini', v, v))),
      ],
    }),
  };
}
