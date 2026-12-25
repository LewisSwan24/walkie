// Small questions with one right answer, without Claude: a sum, a number in hexadecimal or binary, what a Unix time means, and how far off a
// day is. A sentence counts only when all of it is understood; anything else goes on to Claude.
import { pick } from '../i18n.js';
import { readDays } from './days.js';
import { number } from './when.js';

const MOST = 1e15; // beyond this a number is no longer exact here

// ---- sums

const WORDS = [
  [/multiplied by|times|乘以|乘上|乘|×|\bx\b/gi, '*'],
  [/divided by|除以|÷/gi, '/'],
  [/\bplus\b|加上|加/gi, '+'],
  [/\bminus\b|减去|减/gi, '-'],
  [/\bto the power of\b|的 ?(?=[\d零一二两三四五六七八九十]+ ?次方)/gi, '^'],
  [/次方/g, ''],
  [/（/g, '('],
  [/）/g, ')'],
  [/(\d),(?=\d{3}(?!\d))/g, '$1'],
];
const LEAD = /^(?:请|帮我|please |can you )*(?:算一下|算算|计算一下|计算|算|what is|what's|whats|calculate|compute|how much is|work out)[:：，, ]*/i;
const TAIL = /[ ]*(?:等于多少|等于几|是多少|得多少|equals|=)?[ ]*[?？。.!！]*$/i;

// + - * / ^ and brackets, or null for anything else. Nothing of it is run as code.
export function sum(text) {
  const tokens = text.match(/\d+(?:\.\d+)?|[-+*/^()]|\S/g) ?? [];
  let at = 0;
  const fail = () => {
    throw new Error('no sum');
  };
  function atom() {
    const t = tokens[at++];
    if (t === '(') {
      const v = adds();
      return tokens[at++] === ')' ? v : fail();
    }
    if (t === '-') return -power();
    return /^\d/.test(t ?? '') ? Number(t) : fail();
  }
  function power() {
    const base = atom();
    if (tokens[at] !== '^') return base;
    at += 1;
    return base ** power();
  }
  function products() {
    let v = power();
    while (tokens[at] === '*' || tokens[at] === '/') v = tokens[at++] === '*' ? v * power() : v / power();
    return v;
  }
  function adds() {
    let v = products();
    while (tokens[at] === '+' || tokens[at] === '-') v = tokens[at++] === '+' ? v + products() : v - products();
    return v;
  }
  if (tokens.length > 60) return null;
  try {
    const v = adds();
    return at === tokens.length ? v : null;
  } catch {
    return null;
  }
}

const neat = (n) => String(Number(n.toPrecision(12)));

function readSum(said) {
  const asked = LEAD.test(said) || /(?:等于多少|等于几|是多少|得多少|equals|=)[ ]*[?？。.!！]*$/i.test(said);
  if (!asked) return null;
  let text = said.replace(LEAD, '').replace(TAIL, '').trim();
  const part = /^(.+?) ?的 ?(?:百分之 ?([\d.零一二两三四五六七八九十百]+)|([\d.]+) ?%)$/.exec(text) ?? null;
  const of = /^([\d.]+) ?(?:%|percent) of ([\d.,]+)$/i.exec(text);
  if (part) text = `${part[1]}*${number(part[2] ?? part[3])}/100`;
  if (of) text = `${of[2]}*${of[1]}/100`;
  for (const [from, to] of WORDS) text = text.replace(from, to);
  text = text.replace(/[零〇一二两三四五六七八九十百]+/g, (m) => String(number(m)));
  if (!/\d\)?\s*[-+*/^]/.test(text)) return null;
  const v = sum(text);
  if (v === null) return null;
  if (!Number.isFinite(v)) return { say: pick('这个算不出来，除数是零。', 'That cannot be worked out: it divides by zero.'), screen: '' };
  if (Math.abs(v) > MOST) return { say: pick('这个数太大，我算不准。', 'That is too large for me to be exact.'), screen: '' };
  return { say: pick(`等于 ${neat(v)}。`, `It is ${neat(v)}.`), screen: `${text.replace(/\s*([-+*/^])\s*/g, ' $1 ').trim()}\n= ${neat(v)}` };
}

// ---- hexadecimal and binary

function readBase(said) {
  const m =
    /^(?:what is |what's |convert )?(\d{1,15}) ?(?:的|转成?|换成?|用|in(?:to)? |to )(十六进制|16 ?进制|hex(?:adecimal)?|二进制|2 ?进制|binary)(?:是多少|怎么写)?[?？。.]*$/i.exec(said);
  if (m) {
    const n = Number(m[1]);
    if (n > MOST) return null;
    const out = /16|十六|hex/i.test(m[2]) ? `0x${n.toString(16)}` : `0b${n.toString(2)}`;
    return { say: pick(`${n} 是 ${out.slice(2)}。`, `${n} is ${out.slice(2)}.`), screen: `${n}\n= ${out}` };
  }
  const back = /^(?:what is |what's |十六进制(?:的)? ?|二进制(?:的)? ?|hex |binary )?(0x[0-9a-f]{1,12}|0b[01]{1,48})(?: ?(?:是多少|的十进制(?:是多少)?|in decimal))?[?？。.]*$/i.exec(said);
  if (!back) return null;
  const n = Number(back[1].toLowerCase());
  return { say: pick(`是 ${n}。`, `It is ${n}.`), screen: `${back[1]}\n= ${n}` };
}

// ---- Unix time

const full = (at) => at.toLocaleString(pick('zh-CN', 'en-GB'), { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

function readStamp(said, now) {
  if (/^(?:现在的?时间戳(?:是多少)?|当前时间戳(?:是多少)?|(?:what is the )?(?:current )?(?:unix time|unix timestamp|timestamp)(?: now)?)[?？。.]*$/i.test(said)) {
    const s = Math.floor(now.getTime() / 1000);
    return { say: pick('时间戳在屏幕上。', 'The timestamp is on the screen.'), screen: `${s}\n${full(now)}` };
  }
  const m = /^(?:时间戳 ?|(?:what is |what's |when is |what time is )?(?:the )?(?:unix time |unix timestamp |timestamp )?)(\d{10}|\d{13})(?: ?(?:是什么时候|是什么时间|是几点|是哪天))?[?？。.]*$/i.exec(said);
  if (!m || !/[^\d?？。.\s]/.test(said)) return null; // a bare number is no question
  const at = new Date(m[1].length === 13 ? Number(m[1]) : Number(m[1]) * 1000);
  return { say: pick(`是 ${full(at)}。`, `That is ${full(at)}.`), screen: `${m[1]}\n${full(at)}\n${at.toISOString()}` };
}

// {say, screen} for a sentence that asks one of these, or null.
export function readFigure(text, now = new Date()) {
  const said = String(text ?? '').trim();
  if (!said || said.length > 120) return null;
  return readStamp(said, now) ?? readBase(said) ?? readDays(said, now, number) ?? readSum(said);
}
