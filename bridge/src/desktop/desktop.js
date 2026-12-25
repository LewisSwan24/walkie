// Claude Code sessions that run at the PC, in the desktop app or a terminal: what they say through the hooks of `walkie hooks install`
// reaches the wrist once nobody is at the PC. A finished answer is told and read out; a tool that waits for a yes can be answered here.
//
// A request from there is only ever answered by a key on the wrist, and Claude's questions by a choice there or in words. When nobody
// answers, no answer goes back, and it stays open at the PC.
import { DENY_ABORTED, DENY_SHUTDOWN, DENY_TIMEOUT } from '../perm/approvals.js';
import { extractVoice } from '../claude/voice.js';
import { amid, strings } from '../i18n.js';
import { QUESTION_TOOL } from '../perm/questions.js';
import { idleMs } from './away.js';

const T = strings({
  script: ['电脑上的脚本', 'A script on the PC'],
  pc: [(name) => `电脑 ${name}`, (name) => `PC ${name}`],
  done: [(name, voice) => `电脑上的${amid(name)}做完了：${voice}`, (name, voice) => `${name} on the PC is done: ${voice}`],
  failed: [(name, voice) => `电脑上的${amid(name)}停下来了：${voice}`, (name, voice) => `${name} on the PC has stopped: ${voice}`],
  waiting: [(name) => `电脑上的${amid(name)}在等你批准。`, (name) => `${name} on the PC needs your approval.`],
  note: [(name, voice) => (name ? `${name}：${voice}` : voice), (name, voice) => (name ? `${name}: ${voice}` : voice)],
});

const LOOK_AGAIN_MS = 20_000;
const NO_ANSWER = new Set([DENY_TIMEOUT, DENY_ABORTED, DENY_SHUTDOWN]);

const word = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

// config: {onlyWhenAway, awaySeconds, askSeconds}. idle: how long the PC has not been touched.
export function createDesktop({ config, turn, approvals, questions, history, idle = idleMs, log = () => {}, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms).unref?.()) }) {
  async function away() {
    if (!config.onlyWhenAway) return true;
    const ms = await idle();
    return ms === null || ms >= config.awaySeconds * 1000;
  }

  return {
    // {kind: 'done' | 'failed' | 'waiting' | 'note', project, text}. 'note' is `walkie notify`: they asked for it, so it always comes.
    async notify({ kind = 'note', project = '', text = '' }) {
      if (!['done', 'failed', 'waiting', 'note'].includes(kind)) throw new Error('kind must be done, failed, waiting or note');
      const name = word(project, 40);
      const full = typeof text === 'string' ? text.trim().slice(0, 20_000) : '';
      if (!full && kind !== 'waiting') throw new Error('there is nothing to say');
      if (kind !== 'note' && !(await away())) return { ok: true, told: false };
      const { voice, screen } = extractVoice(full);
      const said = T[kind](name, voice || screen.slice(0, 60));
      history.add('outside', name || 'PC', full || said, { voice: said });
      turn.outside({ name: T.pc(name), voice: said, screen: full ? `${T.pc(name)}\n${screen || voice}` : said });
      return { ok: true, told: true };
    },

    // `walkie ask`: a question of a script's own, {question, options, project?, seconds?}. Resolves {answer}, null when nobody chose. It is
    // answered like Claude's questions; it allows nothing by itself.
    async question({ question, options, project = '', seconds = config.askSeconds }, signal) {
      const labels = (Array.isArray(options) ? options : []).map((o) => word(o, 80)).filter(Boolean);
      const asked = word(question, 400);
      if (!asked || labels.length < 2 || labels.length > 12) throw new Error('send a question and 2 to 12 answers');
      const got = await questions.ask({ input: { questions: [{ question: asked, options: labels.map((label) => ({ label })) }] }, project: word(project, 40) || T.script, signal, timeoutMs: Math.min(280, Math.max(5, Number(seconds) || 0)) * 1000 });
      return { ok: true, answer: got.answers?.[asked] ?? null };
    },

    // {tool, input, project}: resolves {decision: 'allow' | 'deny' | null, message?, updatedInput?}. `signal` aborts when the question was answered at the PC.
    async ask({ tool, input, project = '' }, signal) {
      if (typeof tool !== 'string' || !tool || typeof input !== 'object' || input === null) throw new Error('send tool and input');
      while (!signal.aborted && !(await away())) await sleep(LOOK_AGAIN_MS);
      if (signal.aborted) return { decision: null };
      const name = word(project, 40);
      log(`[desktop] ${name} asks about ${tool}`);
      if (tool === QUESTION_TOOL) {
        const got = await questions.ask({ input, project: T.pc(name), signal, timeoutMs: config.askSeconds * 1000 });
        return got.answers ? { decision: 'allow', updatedInput: { ...input, answers: got.answers } } : { decision: null };
      }
      const verdict = await approvals.request({ tool, input, project: T.pc(name), signal, timeoutMs: config.askSeconds * 1000 });
      if (verdict.behavior === 'allow') return { decision: 'allow', updatedInput: input };
      return NO_ANSWER.has(verdict.message) ? { decision: null } : { decision: 'deny', message: verdict.message };
    },
  };
}
