// "Why?" said at an approval is a question and no refusal: they are told what Claude said before the call, and the request stays where it is,
// with the time it had left. It never becomes a yes by itself.
import { stripMarkdown } from '../claude/voice.js';
import { pick } from '../i18n.js';

const ZH = /^(?:这(?:个|是)?)?(?:为什么|为啥|干嘛|干什么用|做什么用|(?:是)?(?:干|做)什么|什么意思|(?:给我)?解释一下|说说原因)/;
const EN = /^(?:why\b|what for\b|what(?:'s| is) (?:this|that|it)\b|what does (?:this|that|it) (?:do|mean)\b|explain\b)/i;
const NO = /不要|不行|不用|为(?:什么|啥)不|别|拒绝|\bwhy not\b|\bno\b|\bdon'?t\b|\bstop\b/i; // "why delete it, don't" and "why not a branch" are refusals with a reason
// "安全吗", "is it safe": a question about the danger, answered from the warning.
const SAFE = /^(?:这(?:个|样|条命令)?|它)?(?:会不会)?(?:有没有|有)?(?:什么)?(?:危险|风险|安全)(?:吗|么|不)?$|^(?:is|are) (?:this|that|it|there) (?:safe|dangerous|risky|(?:any|a) (?:risk|danger))$/i;
const MAX_SAID = 24;
const MAX_WORDS = 40;
const MAX_TOLD = 180;

// "等一下", "let me think": they have not decided. It is no refusal; the time goes on.
const WAITS = /^(?:先)?(?:等一?下|等等|等会(?:儿)?|等一等|别急|慢着|稍等(?:一下)?)$|^(?:让我|我)(?:先)?(?:想|看)(?:想|看|一下|一想|一看)$|^(?:hold on|hang on|wait|wait a (?:second|minute|moment|sec)|one (?:second|moment)|let me (?:think|see|look|read it)|just a (?:second|moment|minute))$/i;
export const asksTime = (text) => WAITS.test(String(text ?? '').trim().replace(/[。.？?！!，,]+$/u, ''));
export const leftText = (ms) => pick(`不急，还有 ${Math.max(1, Math.round(ms / 1000))} 秒。`, `No hurry: ${Math.max(1, Math.round(ms / 1000))} s left.`);

// "可以", "go ahead": meant as a yes, which only a key can give, so that nothing is allowed by a word that was heard wrong. Nor is it a refusal.
const YES = /^(?:嗯+|对|对的|是|是的|好|好的|好吧|行|行的|可以|可以的|可以了|允许|允许吧|同意|批准|通过|没问题|去吧|做吧|改吧|跑吧|执行吧|yes|yeah|yep|yup|ok|okay|sure|fine|go ahead|go for it|do it|allow|allow it|approve|approved|approve it|accept|yes please|sounds good|looks good)$/i;
const YESSES = /^(?:嗯+|对的?|是的|好的?|行的?|可以了?|允许|同意|批准|没问题|去吧|做吧)+$/u; // "好的可以"
// "好的，可以", "可以可以": every piece of it has to be a yes.
export function saysYes(text) {
  const said = String(text ?? '').trim().replace(/[。.？?！!，,]+$/u, '');
  if (!/[\p{L}]/u.test(said)) return false;
  return [/[\s,，、。.!！]+/u, /\s*[,，、。.!！]+\s*/u].some((between) => said.split(between).filter(Boolean).every((p) => YES.test(p) || YESSES.test(p)));
}
export const yesText = (risk) => pick(`要允许，就按${risk ? '两下' : '一下'}正面键。只有按键算数，免得听错。`, `To allow it, press the front key${risk ? ' twice' : ''}. Only the key counts, in case a word is misheard.`);

// "念一下", "再说一遍", "什么命令": what is asked for, read out, for a watch that is hard to read just now.
const WHAT = /^(?:请|帮我|给我)?(?:再)?(?:说|念|读)(?:一下|一遍|出来|给我听)?$|^(?:再说一次|没听清|没看清|看不清)$|^(?:这|它)?(?:是|要(?:做|跑|改))?(?:什么|哪个|哪条|哪些)(?:命令|请求|文件|操作|改动)$|^(?:read (?:it|that)(?: (?:out|to me|aloud))?|say (?:it|that) again|repeat(?: (?:it|that))?|what (?:command|file|request) is (?:it|this|that)|which (?:command|file) is (?:it|this|that)|i can(?:'t|not) (?:see|read) it)$/i;
export const asksWhat = (text) => WHAT.test(String(text ?? '').trim().replace(/[。.？?！!，,]+$/u, ''));
const TOOLS = { Bash: ['要运行', 'It wants to run'], PowerShell: ['要运行', 'It wants to run'], Write: ['要写', 'It wants to write'], Edit: ['要改', 'It wants to edit'], WebFetch: ['要打开', 'It wants to open'] };
export function whatText({ tool, preview, risk = '' }) {
  const [first = '', second = ''] = String(preview ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  const verb = TOOLS[tool] ? pick(...TOOLS[tool]) : pick(`要用 ${tool}`, `It wants ${tool}`);
  const what = first.replace(/ \+(\d+) -(\d+)$/, (_, a, b) => pick(`，加 ${a} 行，删 ${b} 行`, `, ${a} added and ${b} removed`));
  const more = tool === 'Write' && second ? pick(`，${second}`, `, ${second}`) : '';
  const shell = tool === 'Bash' || tool === 'PowerShell';
  // Never as if this were all of it, when it is not.
  const cut = what.length > 160 || (shell && second && !/^[（(]/.test(second)) ? pick('。后面还有，看屏幕', '. There is more of it on the screen') : '';
  return `${verb} ${what.slice(0, 160)}${more.slice(0, 80)}${cut}${pick('。', '.')}${risk ? pick(`要小心：${risk}。`, ` Take care: ${risk}.`) : ''}`;
}

export const asksSafe = (text) => SAFE.test(String(text ?? '').trim().replace(/[。.？?！!]+$/u, ''));

export function asksWhy(text) {
  const said = String(text ?? '').trim();
  if (asksSafe(said)) return true;
  if (NO.test(said)) return false;
  return (ZH.test(said) && said.length <= MAX_SAID) || (EN.test(said) && said.length <= MAX_WORDS);
}

// What there is to say of the danger. No warning is never called safe (perm/risk.js).
export function safeText({ risk, does }) {
  if (risk) return pick(`要小心：${risk}。`, `Take care: ${risk}.`) + (does ? pick(does, ` ${does}`) : '');
  return does
    ? pick(`walkie 没有认出危险。这条命令是：${does}`, `walkie sees no danger it knows. What it does: ${does}`)
    : pick('walkie 没有认出危险，可是也不能保证。拿不准就拒绝，让 Claude 先解释。', 'walkie sees no danger it knows, which is no promise. If in doubt, refuse and have Claude explain.');
}

// said: the last thing Claude wrote before the call. preview: what the S3 shows of the call. risk: its warning. does: the command in plain words.
export function whyText({ said, tool, preview, risk = '', does = '' }) {
  const more = [does, risk && pick(`要小心：${risk}`, `Take care: ${risk}`)].filter(Boolean).map((s) => pick(`。${s}`, `. ${s}`)).join('');
  const words = stripMarkdown(String(said ?? '').replace(/<voice>[\s\S]*?<\/voice>/g, '')).replace(/\s+/g, ' ').trim();
  if (!words) {
    const what = `${tool}: ${String(preview ?? '').split('\n')[0]}`.slice(0, 80);
    return pick(`Claude 没有说原因。它要做的是 ${what}${more}`, `Claude gave no reason. What it wants is ${what}${more}`);
  }
  // The end is the part about this call.
  let told = words;
  while (told.length > MAX_TOLD) {
    const next = told.search(/[。！？!?]|\.\s/);
    if (next < 0 || next + 1 >= told.length) {
      told = told.slice(-MAX_TOLD);
      break;
    }
    told = told.slice(next + 1).trim();
  }
  return pick(`Claude 刚才说：${told}`, `Claude said: ${told}`);
}
