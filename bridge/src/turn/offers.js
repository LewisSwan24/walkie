// The answers Claude's own question asks for, to pick with a key: "用 A 还是 B？" gives two, a numbered list with a question gives each of its
// lines, and "要我继续吗？" a yes and a no. Read from the words of an answer, so only what clearly is a question counts. A pick is sent as a
// message like any other; it is no answer to a request for approval.
import { pick } from '../i18n.js';

const MAX = 6;
const LONGEST = 80;
const ITEM = /^\s*(?:[-*]\s+)?(?:\*\*)?(?:(?:方案|选项|option|plan)\s*)?([1-9]|[A-F]|[一二三四五六])(?:\*\*)?\s*[.)、：:）]\s*(.+)$/iu;
const plain = (s) => s.replace(/[*_`#]+/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();
const cut = (s) => (Array.from(s).length > LONGEST ? `${Array.from(s).slice(0, LONGEST - 1).join('')}…` : s);
const CHOOSES = /哪(?:个|一个|一种|种|项|条|边)|选|怎么(?:做|走|选)|which|prefer|choose|pick|what would you/iu;
const YES_NO = /(?:吗|么|行不行|好不好|可不可以|对不对)\s*[?？]$|(?:要不要|需不需要|是否|能不能|可不可以).*[?？]$|^(?:should|shall|may|can|do|does|is|are|would|want)\b.*\?$/iu;

// The last question of the answer and the lines before it, or null when it does not end with one.
function lastQuestion(text) {
  const lines = String(text ?? '').replace(/```[\s\S]*?(?:```|$)/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean);
  // A question may stand above its list, or be followed by one short line.
  for (let i = lines.length - 1, passed = 0; i >= 0 && passed < 2; i--) {
    if (ITEM.test(lines[i])) continue;
    if (/[?？]["”）)*_]*$/u.test(lines[i])) {
      const line = plain(lines[i]);
      return { question: /[^。！!?？.；;]*[?？]["”）)]*$/u.exec(line)?.[0].trim().replace(/["”）)]+$/u, '') ?? line, lines, at: i };
    }
    passed++;
  }
  return null;
}

// The numbered lines next to it: right before it, or after it.
function listed({ lines, at }) {
  const run = (from, step) => {
    const out = [];
    for (let i = from; i >= 0 && i < lines.length; i += step) {
      const m = ITEM.exec(lines[i]);
      if (m) out.push({ mark: m[1], text: plain(m[2]) });
      else if (out.length && !/^[-*]\s/.test(lines[i])) break;
      else if (!out.length && Math.abs(i - from) > 1) break;
    }
    return step < 0 ? out.reverse() : out;
  };
  const after = run(at + 1, 1);
  const found = after.length > 1 ? after : run(at - 1, -1);
  return found.length > 1 && found.length <= MAX ? found : null;
}

function either(question) {
  const zh = /^(?:.*[，,：:]\s*)?(?:那|那么)?(?:你|您)?(?:是)?(?:想|希望|觉得|打算)?(?:让我|我)?(?:是)?(?:要)?(?:先)?\s*(.{1,30}?)[，,]?\s*还是\s*(.{1,30}?)(?:呢|好|比较好|更好)?[?？]$/u.exec(question);
  if (zh) return /先/.test(question.slice(0, question.lastIndexOf(zh[1]))) ? null : [zh[1], zh[2]]; // "先做 A，再做 B，还是反过来？" has more to it
  const en = /^(?:.*, )?(?:should i|shall i|do you want(?: me)? to|do you want|would you like(?: me)? to|would you prefer(?: to)?|would you like|do you prefer|is it)\s+(.{1,60}?),? or (?:should i |to )?(.{1,60}?)\?$/i.exec(question);
  return en && !/^not$/i.test(en[2]) ? [en[1], en[2]] : null;
}

// [{label, text}]: what the S3 or the page shows, and what is sent.
export function readOffers(text) {
  const q = lastQuestion(text);
  if (!q) return [];
  const list = CHOOSES.test(q.question) || CHOOSES.test(q.lines[q.at]) ? listed(q) : null;
  if (list) return list.map((o) => ({ label: cut(`${o.mark}. ${o.text}`), text: pick(`选 ${o.mark}：${cut(o.text)}`, `Go with ${o.mark}: ${cut(o.text)}`) }));
  const two = either(q.question);
  if (two) return two.map((t) => ({ label: cut(t.trim()), text: cut(t.trim()) }));
  if (YES_NO.test(q.question)) return [pick('好，就这样做', 'Yes, do that'), pick('不用了', 'No, leave it')].map((t) => ({ label: t, text: t }));
  return [];
}
