// How often each tool was allowed and refused lately, by hand and by a rule: [{tool, allowed, denied, byRule, unanswered}], the most asked first.
const DAYS = 30;

export function approvalCounts(history, now = Date.now()) {
  const tools = new Map();
  for (const e of history.find({ kind: 'approval', since: new Date(now - DAYS * 86_400_000), limit: 5000 })) {
    const t = tools.get(e.tool) ?? { tool: e.tool, allowed: 0, denied: 0, byRule: 0, unanswered: 0 };
    if (e.outcome === 'allowed') t.allowed++;
    else if (e.outcome === 'denied') t.denied++;
    else if (String(e.outcome).startsWith('rule-')) t.byRule++;
    else t.unanswered++;
    tools.set(e.tool, t);
  }
  const total = (t) => t.allowed + t.denied + t.byRule + t.unanswered;
  return [...tools.values()].sort((a, b) => total(b) - total(a)).slice(0, 12);
}
