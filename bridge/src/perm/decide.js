// What becomes of a tool call: a rule they wrote answers it (rules.js), or the wrist is asked (approvals.js). Every answer a rule gives is
// printed and kept in the history, with the rule.
import { looksFirst } from '../git/preflight.js';
import { fileNow } from './file-now.js';
import { previewOf } from './preview.js';
import { QUESTION_TOOL } from './questions.js';
import { ruleText } from './rules.js';

const LOOK_MS = 2500; // this comes on top of the time to answer, and Claude gives up on a call after 60 s

export const denyByRule = (rule) => `用户在电脑上写的规则不允许这个操作（${ruleText(rule)}），不要重试，换个做法或者先问用户。`;

export function createDecide({ folderOf = () => null, rules, approvals, history = null, questions = null, riskOf = () => null, commitRisk = async () => null, commitAbout = async () => '', onPlan = () => {}, project = () => '', log = () => {} }) {
  function settle(request) {
    const said = rules.check(request);
    // A rule can forbid asking, but never answer for them.
    if (request.tool === QUESTION_TOOL && questions && said?.effect !== 'deny') return questions.decide({ ...request, project: request.project ?? project() });
    if (!said || (said.effect === 'allow' && riskOf(request))) { // a risky call is asked about, whatever has been allowed
      const asked = approvals.request(request);
      if (request.tool !== 'ExitPlanMode') return asked;
      return asked.then((verdict) => {
        if (verdict.behavior === 'allow') onPlan(request.project ?? project());
        return verdict;
      });
    }
    const allowed = said.effect === 'allow';
    const where = request.project ?? project();
    log(`[rule] ${where}: ${request.tool} ${allowed ? 'allowed' : 'denied'} by ${ruleText(said.rule)}`);
    history?.add('approval', where, `${request.tool}\n${previewOf(request.tool, request.input, undefined, { folder: folderOf(where), current: fileNow(folderOf(where)) })}`, { tool: request.tool, outcome: allowed ? 'rule-allowed' : 'rule-denied', rule: ruleText(said.rule) });
    return Promise.resolve(allowed ? { behavior: 'allow' } : { behavior: 'deny', message: denyByRule(said.rule) });
  }
  // What is to be committed or pushed is looked over first (git/preflight.js), so that a rule lets no key through. A look that fails or takes too long
  // leaves the request as it was.
  return (request) => {
    if (!looksFirst(request.tool, request.input)) return settle(request);
    let timer;
    const late = new Promise((resolve) => {
      timer = setTimeout(resolve, LOOK_MS, null);
    });
    return Promise.race([Promise.all([commitRisk(request).catch(() => null), commitAbout(request).catch(() => '')]), late]).then((seen) => {
      clearTimeout(timer);
      const [found, about] = seen ?? [null, ''];
      return settle({ ...request, ...(found ? { found } : {}), ...(about ? { about } : {}) });
    });
  };
}
