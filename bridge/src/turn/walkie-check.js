// "检查一下 walkie", "is walkie OK": the checks of the page and of `walkie doctor` (commands/health.js), said on the watch.
import { pick, plural, strings } from '../i18n.js';

const T = strings({
  title: ['walkie 体检', 'Walkie check'],
  fine: ['walkie 都正常。', 'All is well with walkie.'],
  ok: ['知道了', 'Got it'],
});
const mark = (c) => (c.ok === true ? '✓' : c.ok === false ? '✗' : '·');

// checks: [{name, ok: true, false or null for "not so, but it need not be", say, fix?}]. {voice, page} for `offer`.
export function walkieCheck(checks) {
  const bad = checks.filter((c) => c.ok === false);
  const one = (c) => ({ title: c.name, text: [c.say, c.fix].filter(Boolean).join('\n'), items: [{ label: T.ok, run: () => {} }] });
  const [first] = bad;
  const voice = !first
    ? T.fine
    : pick(`有 ${bad.length} 处不对。${first.name}：${first.say}。${first.fix ?? ''}`, `${plural(bad.length, 'thing')} wrong. ${first.name}: ${first.say}. ${first.fix ?? ''}`).trim();
  const order = [...bad, ...checks.filter((c) => c.ok === null), ...checks.filter((c) => c.ok === true)];
  return { voice, page: () => ({ title: T.title, all: true, items: order.map((c) => ({ label: `${mark(c)} ${c.name}`, detail: c.say, open: () => one(c) })) }) };
}
