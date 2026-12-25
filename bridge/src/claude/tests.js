// How the tests went, read from what the test program printed and never from what Claude says about it: "12 passed, 1 failed", and whether a file
// was changed after they ran. Only the output of a command that looks like a test run is read, and only a summary line known here counts.
import { pick, plural, strings } from '../i18n.js';

const RUNS_TESTS = /\b(?:tests?|jest|vitest|pytest|unittest|mocha|ava|playwright|rspec|phpunit|check|verify|spec)\b|:tests?\b|\bcargo t\b/i;
const GIT = String.raw`\bgit(?:\s+-[cC]\s+\S+|\s+--?[\w-]+(?:=\S+)?)*\s+`; // with options of its own before the verb
const COMMITS = new RegExp(`${GIT}commit\\b`);
const PUSHES = new RegExp(`${GIT}push\\b`);
// A command without what it only quotes: the message of a commit may speak of tests.
const bare = (command) => command.replace(/<<-?\s*['"]?(\w+)['"]?[\s\S]*?\n\s*\1\b/g, '').replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '""');
const EDITS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const MAX_READ = 24_000; // the end of a long output: that is where a summary is

const num = (m, i = 1) => (m ? Number(m[i]) : 0);
const all = (text, pattern) => [...text.matchAll(pattern)];

// Each gives {passed, failed, skipped, unit?} or null. The last summary in the text counts, except where a run prints one for each part.
const READERS = [
  // node --test: "ℹ pass 12" or "# pass 12"
  (t) => {
    const of = (word) => all(t, new RegExp(`^[#ℹ] ${word} (\\d+)\\s*$`, 'gmu')).at(-1);
    return of('pass') && of('fail') ? { passed: num(of('pass')), failed: num(of('fail')) + num(of('cancelled')), skipped: num(of('skipped')) } : null;
  },
  // vitest "Tests  1 failed | 12 passed (13)", jest "Tests:       1 failed, 12 passed, 13 total"
  (t) => {
    const line = all(t, /^[ \t]*Tests:?[ \t]+(.*\d+ (?:passed|failed|skipped|todo).*)$/gm).at(-1)?.[1];
    return line ? counts(line) : null;
  },
  // cargo prints one line for each program of tests
  (t) => {
    const lines = all(t, /^test result: \w+\. (\d+) passed; (\d+) failed; (\d+) ignored/gm);
    return lines.length ? lines.reduce((a, m) => ({ passed: a.passed + num(m), failed: a.failed + num(m, 2), skipped: a.skipped + num(m, 3) }), { passed: 0, failed: 0, skipped: 0 }) : null;
  },
  // pytest "=== 1 failed, 12 passed in 0.12s ==="
  (t) => {
    const line = all(t, /^=*[ \t]*((?:\d+ (?:passed|failed|errors?|skipped|deselected|xfailed|xpassed|warnings?)(?:, )?)+) in [\d.]+s\b/gm).at(-1)?.[1];
    return line ? counts(line) : null;
  },
  // mocha "12 passing (30ms)" and "1 failing"
  (t) => {
    const passed = all(t, /^[ \t]*(\d+) passing\b/gm).at(-1);
    return passed ? { passed: num(passed), failed: num(all(t, /^[ \t]*(\d+) failing\b/gm).at(-1)), skipped: num(all(t, /^[ \t]*(\d+) pending\b/gm).at(-1)) } : null;
  },
  // Playwright "  1 failed" and "  12 passed (3.1s)", each on its own line
  (t) => {
    const passed = all(t, /^[ \t]*(\d+) passed \([\d.]+m?s?\)[ \t]*$/gm).at(-1);
    const failed = all(t, /^[ \t]*(\d+) failed[ \t]*$/gm).at(-1);
    return passed || failed ? { passed: num(passed), failed: num(failed), skipped: num(all(t, /^[ \t]*(\d+) skipped[ \t]*$/gm).at(-1)) } : null;
  },
  // unittest "Ran 12 tests in 0.1s", then "OK" or "FAILED (failures=1, errors=1)"
  (t) => {
    const ran = all(t, /^Ran (\d+) tests? in [\d.]+s\s+(OK|FAILED)(?: \((.*)\))?/gm).at(-1);
    if (!ran) return null;
    const of = (word) => num(new RegExp(`\\b${word}=(\\d+)`).exec(ran[3] ?? ''));
    const failed = of('failures') + of('errors');
    return { passed: Math.max(0, num(ran) - failed - of('skipped')), failed, skipped: of('skipped') };
  },
  // go test: a line for each package
  (t) => {
    const ok = all(t, /^ok[ \t]+\S+[ \t]+(?:[\d.]+s|\(cached\))/gm).length;
    const bad = all(t, /^FAIL[ \t]+\S+[ \t]+(?:[\d.]+s|\[(?:build|setup) failed\])/gm).length;
    return ok + bad ? { passed: ok, failed: bad, skipped: 0, unit: 'package' } : null;
  },
];

// The names of tests that failed, as each program marks them. A name is only shown, so a line that is taken wrongly does no harm.
const FAILED = [
  /^[ \t]*[✖✗×][ \t]+(?!failing tests)(.+?)(?:[ \t]+\(?[\d.]+ ?m?s\)?)?[ \t]*$/gmu, // node, vitest, ava
  /^not ok \d+ - (.+?)(?: # .*)?$/gm, // TAP
  /^[ \t]*●[ \t]+(.+ › .+?)[ \t]*$/gmu, // jest
  /^FAILED ([^\s]+::[^\s]+)/gm, // pytest
  /^test (\S+) \.\.\. FAILED$/gm, // cargo
  /^[ \t]*--- FAIL: (\S+)/gm, // go
  /^(?:FAIL|ERROR): (\w+ \([\w.]+\))$/gm, // unittest
  /^[ \t]*\[\w+\] › (.+?)[ \t]*$/gmu, // Playwright
];
const MAX_NAMES = 8;
function failedNames(text) {
  const found = new Set();
  for (const pattern of FAILED) for (const [, name] of text.matchAll(pattern)) if (found.size < MAX_NAMES) found.add(name.replace(/[\s─]+/gu, ' ').trim().slice(0, 120));
  return [...found];
}

function counts(line) {
  const of = (word) => num(new RegExp(`(\\d+) ${word}\\b`).exec(line));
  return { passed: of('passed') + of('xpassed'), failed: of('failed') + of('errors?'), skipped: of('skipped') + of('todo') + of('xfailed') };
}

export function readTests(output) {
  // eslint-disable-next-line no-control-regex
  const text = String(output ?? '').slice(-MAX_READ).replace(/\u001b\[[\d;]*m/g, '').replace(/\r\n?/g, '\n');
  for (const read of READERS) {
    const found = read(text);
    if (found && found.passed + found.failed + found.skipped > 0) return { ...found, names: found.failed ? failedNames(text) : [] };
  }
  return null;
}

const T = strings({
  none: ['还没看到跑过测试。', 'I have not seen any tests run yet.'],
  stale: ['之后又改过文件，还没有再跑。', 'Files were changed after that, and the tests have not run again.'],
});

// "12 passed, 1 failed", for a line under an answer.
export function testsLine(t) {
  const n = (count) => (t.unit === 'package' ? pick(`${count} 个包`, plural(count, 'package')) : pick(`${count} 项`, String(count)));
  const said = [t.failed ? pick(`${n(t.failed)}没过`, `${n(t.failed)} failed`) : '', t.passed ? pick(`${n(t.passed)}通过`, `${n(t.passed)} passed`) : '', t.skipped ? pick(`${n(t.skipped)}跳过`, `${n(t.skipped)} skipped`) : ''].filter(Boolean);
  return `${pick('测试：', 'Tests: ')}${said.join(pick('，', ', '))}${t.stale ? pick('（之后又改过文件）', ' (files changed since)') : ''}`;
}

// Said after Claude's own words when the last run had failures and those words do not mention any.
const TELLS = /没(?:有)?(?:过|通过)|失败|不通过|\bfail|\bred\b|\bbroke/i;
export function testsWarning(t, voice) {
  if (!t.failed || TELLS.test(voice)) return '';
  return t.unit === 'package' ? pick(`注意，最后一次测试有 ${t.failed} 个包没过。`, `Note: ${plural(t.failed, 'package')} failed in the last test run.`) : pick(`注意，最后一次测试有 ${t.failed} 项没过。`, `Note: ${plural(t.failed, 'test')} failed in the last run.`);
}

export function testsSpoken(t, ago = '') {
  if (!t) return T.none;
  return `${testsLine({ ...t, stale: false })}${pick('。', '. ')}${ago}${t.stale ? T.stale : ''}`.trim();
}

// The same with the tests that failed under it, for a screen.
export const testsList = (t) => [testsLine(t), ...(t.names ?? []).map((name) => `- ${name}`)].join('\n');

// Follows one project's tools. tool(ev): one is called; output({callId, text, failed}): it has answered; turn(): a new turn begins.
export function createTestWatch({ now = Date.now } = {}) {
  const calls = new Map(); // tool call -> what it does: 'tests', 'edit', 'commit', 'push', while it runs
  let last = null; // {passed, failed, skipped, at, stale, unit?}
  let inTurn = false;
  let edited = false; // in this turn
  let committed = false; // in this turn, and not pushed
  return {
    turn() {
      inTurn = false;
      edited = false;
      committed = false;
      calls.clear();
    },
    tool({ id, name, input }) {
      if (EDITS.has(name)) calls.set(id, ['edit']);
      if (name !== 'Bash' && name !== 'PowerShell') return;
      const command = bare(String(input?.command ?? ''));
      calls.set(id, [RUNS_TESTS.test(command) ? 'tests' : '', COMMITS.test(command) ? 'commit' : '', PUSHES.test(command) ? 'push' : '']);
    },
    output({ callId, text, failed = false }) {
      const what = calls.get(callId) ?? [];
      calls.delete(callId);
      if (what.includes('commit') && !failed) committed = true;
      if (what.includes('push') && !failed) committed = false;
      if (what.includes('edit') && !failed) { // one that was turned down changed nothing
        edited = true;
        if (last) last = { ...last, stale: true };
      }
      if (!what.includes('tests')) return;
      const found = readTests(text);
      if (!found) return;
      last = { ...found, at: now(), stale: false };
      inTurn = true;
    },
    last: () => last,
    ofTurn: () => (inTurn ? last : null),
    did: () => ({ edited, committed, tests: inTurn ? last : null }),
  };
}
