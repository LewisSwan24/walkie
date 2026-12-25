// A sum for the day, set on the page: when what Claude Code reports for today goes over it, that is said once. It stops nothing.
import { strings } from '../i18n.js';

const T = strings({
  over: [(sum, limit) => `今天的费用到了 ${sum} 美元，超过你定的 ${limit} 美元。`, (sum, limit) => `Today's cost has reached $${sum}, over the $${limit} you set.`],
});
export const MAX_BUDGET = 10_000;

export function createBudget({ history, store, tell, now = () => new Date() }) {
  let told = ''; // the day it was said
  const get = () => {
    const n = store.pref?.('budgetUsd');
    return typeof n === 'number' && n > 0 ? n : null;
  };
  return {
    get,
    set(value) {
      const n = value === null || value === '' ? null : Number(value);
      if (n !== null && !(n > 0 && n <= MAX_BUDGET)) throw new Error(`1 to ${MAX_BUDGET}`);
      told = '';
      store.setPref?.('budgetUsd', n === null ? 0 : Math.round(n * 100) / 100);
    },
    // After every answer.
    look() {
      const limit = get();
      const day = now().toDateString();
      if (limit === null || told === day) return;
      const sum = history.today().reduce((n, s) => n + s.costUsd, 0);
      if (sum <= limit) return;
      told = day;
      tell(T.over(sum.toFixed(2), limit));
    },
  };
}
