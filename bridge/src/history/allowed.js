// "今天允许了什么": the requests of today and what became of them, said as a count and listed to go through. Picking one shows the whole of it.
import { pick, plural, strings } from '../i18n.js';

const SHOWN = 25;
const T = strings({
  title: ['今天的请求', "Today's requests"],
  none: ['今天还没有要你点头的操作。', 'Nothing has asked for your yes today.'],
  allowed: ['你允许的', 'you allowed it'],
  denied: ['你拒绝的', 'you refused it'],
  rule: ['规则允许的', 'a rule allowed it'],
  ruleNo: ['规则拒绝的', 'a rule refused it'],
  timeout: ['没有回答', 'no answer'],
  aborted: ['没问完就停了', 'stopped before an answer'],
  noNo: ['今天没有拒绝过什么。', 'You refused nothing today.'],
});

const became = (outcome) => T[outcome === 'rule-deny' || outcome === 'rule-denied' ? 'ruleNo' : String(outcome).startsWith('rule-') ? 'rule' : outcome] ?? String(outcome ?? '');

export function allowedText(list) {
  if (!list.length) return T.none;
  const count = (of) => list.filter((e) => of(String(e.outcome))).length;
  const yes = count((o) => o === 'allowed');
  const no = count((o) => o === 'denied');
  const rules = count((o) => o.startsWith('rule-'));
  const late = count((o) => o === 'timeout');
  const risky = list.filter((e) => e.risk && e.outcome === 'allowed').length;
  const facts = [
    yes ? pick(`你允许了 ${yes} 个${risky ? `，其中 ${risky} 个有风险` : ''}`, `you allowed ${yes}${risky ? `, ${risky} of them risky` : ''}`) : '',
    no ? pick(`拒绝了 ${no} 个`, `refused ${no}`) : '',
    rules ? pick(`规则处理了 ${rules} 个`, `rules settled ${rules}`) : '',
    late ? pick(`${late} 个没有回答`, `${late} went unanswered`) : '',
  ].filter(Boolean);
  return `${pick(`今天有 ${list.length} 个请求`, `${plural(list.length, 'request')} today`)}${facts.length ? `${pick('：', ': ')}${facts.join(pick('，', ', '))}` : ''}${pick('。', '.')}`;
}

// "我拒绝了什么" is about the refused ones only, "刚才那个请求是什么" about the last one.
export const aboutRefused = (text) => /拒绝|\b(?:refuse|refused|deny|denied|reject|rejected)\b/i.test(String(text ?? ''));
export const aboutLast = (text) => /(?:刚才|刚刚|上)(?:那|一)个?(?:请求|批准)|\b(?:last|that) request\b|did you just ask/i.test(String(text ?? ''));

// when(date): a short time. tell(text): puts a text on the watch.
export function createAllowed({ history, when, tell, now = () => new Date() }) {
  return (asked = '') => {
    const t = now();
    const list = history.find({ kind: 'approval', since: new Date(t.getFullYear(), t.getMonth(), t.getDate()), limit: 1000 }).filter((e) => !aboutRefused(asked) || /^(?:denied|rule-den)/.test(String(e.outcome)));
    if (!list.length) return { voice: aboutRefused(asked) ? T.noNo : T.none };
    const [last] = list;
    return {
      voice: aboutLast(asked) ? pick(`${when(new Date(last.at))}，${last.text.split('\n').join(' ')}，${became(last.outcome)}。`, `${when(new Date(last.at))}, ${last.text.split('\n').join(' ')}: ${became(last.outcome)}.`) : allowedText(list),
      page: () => ({
        title: T.title,
        items: list.slice(0, SHOWN).map((e) => {
          const [tool, ...rest] = e.text.split('\n');
          return {
            label: `${tool} ${rest.join(' ').trim()}`.slice(0, 160),
            detail: `${when(new Date(e.at))} · ${became(e.outcome)}`,
            run: () => tell(`${e.project} · ${when(new Date(e.at))} · ${became(e.outcome)}\n${e.text}${e.risk ? `\n${e.risk}` : ''}`),
          };
        }),
      }),
    };
  };
}
