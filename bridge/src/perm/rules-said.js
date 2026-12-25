// "哪些会自动允许", "what is allowed automatically": the rules that answer in their place, read from what counts now, and the one thing that may be done
// about them by voice, which is to stop them. "暂停规则" does that at once: it only ever means being asked more.
import { pick, plural, strings } from '../i18n.js';
import { ruleText } from './rules.js';

const T = strings({
  title: ['自动允许', 'Allow rules'],
  none: ['没有会自动允许的规则，每一步都会问你。', 'No rule allows anything by itself: every step asks you.'],
  paused: ['自动允许已经停用，每一步都会问你。在电脑上重新保存规则，或者重启 walkie，就会再用。', 'The allow rules are stopped, so every step asks you. They count again once you save the rules at the PC or walkie starts again.'],
  off: ['写了允许规则，但没有打开，所以每一步都会问你。', 'There are allow rules, but they are switched off, so every step asks you.'],
  stop: ['停用，全部问我', 'Stop, ask me all'],
  stopped: ['停用了，每一步都会问你。重启 walkie 以后会再用。', 'Stopped. Every step asks you, until walkie starts again.'],
  nothing: ['本来就没有自动允许，每一步都会问你。', 'Nothing was allowed by itself anyway: every step asks you.'],
  never: ['总是拒绝', 'always refused'],
  always: ['自动允许', 'allowed'],
});
const PAUSE = /^(?:先)?(?:暂停|停用|停掉|关掉|关闭|取消)(?:所有|全部)?(?:的)?(?:自动允许|自动批准|(?:允许|批准|审批)?规则|自动允许的?规则)$|^(?:以后)?(?:全部|全都|每一步|什么)?都(?:要)?(?:先)?问我$|^(?:please )?(?:pause|stop|turn off|disable) (?:all )?(?:the |my )?(?:allow |approval )?rules$|^(?:from now on )?ask me (?:about )?(?:everything|every time|every step)$/iu;
const ASK = /^(?:现在)?(?:开了|有|设了|写了)?(?:哪些|什么|几条)(?:自动允许的?|自动批准的?|批准|审批|允许)?规则$|^(?:看看|看一下)?(?:我的)?(?:批准|审批|允许|自动允许的?)规则$|^(?:现在)?(?:哪些|什么)(?:操作|命令|事)?(?:会|是|能)?(?:被)?自动(?:允许|批准|通过)(?:的)?$|^(?:what|which) (?:approval |allow )?rules (?:do i have|are on|are there|are active)$|^(?:show (?:me )?)?my (?:approval |allow )?rules$|^what(?:'s| is| gets) (?:allowed|approved) (?:automatically|by itself|without asking(?: me)?)$/iu;

// 'pause', 'ask', or null.
export function readRulesAsked(text) {
  const said = String(text ?? '').trim().replace(/[。.？?！!]+$/u, '');
  return PAUSE.test(said) ? 'pause' : ASK.test(said) ? 'ask' : null;
}

// rules: loadRules' own. announce(text): says what was done. {voice, page?}
export function rulesSaid(rules, { announce, now = () => Date.now() }) {
  const r = rules.all();
  const allow = r.allow.filter((x) => !x.until || Date.parse(x.until) > now());
  const deny = r.deny ?? [];
  const also = deny.length ? pick(`另外有 ${deny.length} 条总是拒绝。`, ` ${plural(deny.length, 'other rule')} always refuse${deny.length === 1 ? 's' : ''}.`) : '';
  const items = [...allow.map((x) => ({ label: ruleText(x), detail: rules.active() ? T.always : pick('没有在用', 'not in use') })), ...deny.map((x) => ({ label: ruleText(x), detail: T.never }))];
  if (!rules.active()) return { voice: `${!allow.length ? T.none : r.paused ? T.paused : T.off}${also}`, ...(items.length && { page: () => ({ title: T.title, all: true, items }) }) };
  const some = allow.slice(0, 3).map(ruleText).join(pick('、', ', '));
  return {
    voice: `${pick(`有 ${allow.length} 条规则会自动允许：${some}${allow.length > 3 ? ' 等' : ''}。`, `${plural(allow.length, 'rule')} allow${allow.length === 1 ? 's' : ''} by ${allow.length === 1 ? 'itself' : 'themselves'}: ${some}${allow.length > 3 ? ' and more' : ''}.`)}${also}`,
    page: () => ({ title: T.title, all: true, items: [...items.slice(0, 20), { label: T.stop, run: () => announce(stopRules(rules)) }] }),
  };
}
export function stopRules(rules) {
  if (!rules.active()) return T.nothing;
  rules.pause();
  return T.stopped;
}
