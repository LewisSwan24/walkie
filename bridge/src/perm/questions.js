// What Claude asks them (its AskUserQuestion tool): one to four questions with two to four choices each, answered on the wrist from a list,
// by voice, or on the page. The answers go back inside the tool's input. A question is not an approval: nothing runs because of it. Still
// nobody but them answers one: with no answer in time Claude is told so, and asked to put it into its reply, where it can wait.
//
//   'show' {id, project, questions, at, answers}   this one is being asked, and which of its questions is on now
//   'clear' {id, outcome}                          'answered', 'skipped', 'timeout' or 'aborted'
import { EventEmitter } from 'node:events';
import { pick, spaced, strings } from '../i18n.js';

export const QUESTION_TOOL = 'AskUserQuestion';

// For Claude, so in Chinese like the other denials (approvals.js).
export const LATER = '用户没来得及在手腕上回答。把问题和选项写进你的回答里，然后停下来，等用户开口。';
export const SKIPPED = '用户不想选。按你认为最合适的做，在回答里说明你替用户做了什么决定。';

const T = strings({
  asks: [(name) => `${spaced(name)}想问你`, (name) => `${name} asks`],
  say: [(question, options) => `问你一下：${question}。${options}`, (question, options) => `A question: ${question} ${options}`],
  many: ['可以选几个，选完按“选好了”。', 'You can pick more than one. Then pick Done.'],
  picked: ['已选', 'Picked'],
  done: ['选好了', 'Done'],
  other: ['按住正面键，直接说', 'Hold the front key and say it'],
  skip: ['你来定', 'You decide'],
  again: ['回答 Claude 的问题', "Answer Claude's question"],
  noted: [(answer) => `好，${answer}。`, (answer) => `OK: ${answer}.`],
});

const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

// The questions as Claude sent them, or null when they are not of the shape this can ask.
export function cleanQuestions(input) {
  const list = input?.questions;
  if (!Array.isArray(list) || !list.length || list.length > 8) return null;
  const out = list.map((q) => ({
    question: typeof q?.question === 'string' ? q.question : '',
    header: str(q?.header, 24),
    many: q?.multiSelect === true,
    options: (Array.isArray(q?.options) ? q.options : []).slice(0, 12).map((o) => ({ label: typeof o?.label === 'string' ? o.label : '', about: str(o?.description, 400) })).filter((o) => o.label.trim()),
  }));
  return out.every((q) => q.question.trim() && q.options.length) ? out : null;
}

const NUMBERS = [['1', '一', 'one', 'first'], ['2', '二', '两', 'two', 'second'], ['3', '三', 'three', 'third'], ['4', '四', 'four', 'fourth'], ['5', '五', 'five', 'fifth'], ['6', '六', 'six', 'sixth']];
const bare = (text) => String(text).toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
const NTH = /^(?:我)?(?:选|要|选择|用|就)?(?:第)?(.+?)(?:个|项|种)?(?:吧|好了|就行|就好)?$/u;
const NTH_EN = /^(?:the|option|number|choice)*(.+?)(?:one|option)?$/u;

const core = (label) => bare(label.replace(/[（(][^）)]*[）)]/g, '')) || bare(label); // "先用文件（推荐）" is said 先用文件
// What tells it from the others: "Use SQLite" is said "SQLite".
const key = (label) => {
  const short = core(label).replace(/^(?:use|using|add|go with|gowith|使用|采用|用|选)/, '');
  return short.length > 1 ? short : core(label);
};
const NOT = /不|别|除了|没|\b(?:not|no|don'?t|except|without|neither)\b/i;
const ALL = /^(?:我)?(?:全部?都?|都|两个都|三个都)(?:要|选|可以|用|行)?(?:吧)?$|^(?:allofthem|all|both|bothofthem|everything|allofthese)$/;
const LAST = /^(?:我)?(?:选|要|用|就)?最后(?:那|一|的)?(?:一)?(?:个|项|种)?(?:吧)?$|^(?:the)?lastone$|^(?:the)?last(?:option)?$/;
const SUGGESTED = /^(?:我)?(?:选|要|用|就|按)?(?:你)?推荐的?(?:那|这)?(?:个|项|种)?(?:吧|来)?$|^(?:the|your)?(?:recommended|suggested)(?:one|option)?$|^(?:your)?recommendation$|^whatyourecommend$/;
const LETTER = /^(?:我)?(?:选|要|option)?([a-f])(?:吧)?$/;
const FIRST_FEW = /^(?:我)?(?:选|要)?前([两二三四五])个(?:吧)?$|^(?:the)?first(two|three|four|five)$/;
const FILLER = /我|想|选择?|要|用|就|那个?|这个?|吧|和|跟|与|还有|都|个|可以|好了?|i|want|gowith|letsgowith|letusgowith|lets|pick|take|use|the|and|please|option|one/gi;
const nth = (word) => NUMBERS.findIndex((words) => words.includes(word));

// What they said, as the options it names; [] when it names none, and their own words are the answer. A sentence with a "not" in it is always taken as it was
// said: which one is meant by "不用 Postgres" is for Claude to read. many: whether more than one may be picked.
export function matchOptions(said, options, many = false) {
  const text = bare(said);
  const exact = options.filter((o) => bare(o.label) === text || core(o.label) === text);
  if (exact.length) return exact;
  const held = options.filter((o) => key(o.label).length > 1 && text.includes(key(o.label)));
  const named = held.filter((o) => !held.some((p) => p !== o && key(p.label).length > key(o.label).length && key(p.label).includes(key(o.label)))); // "SQLite with WAL" is not "SQLite"
  const rest = named.reduce((left, o) => left.replace(key(o.label), ' '), text);
  if (NOT.test(named.length ? rest : String(said))) return [];
  // What stands beside the name counts too: "用 Postgres，端口用 5433" goes to Claude whole.
  if (named.length > 1 && !many) return [];
  if (named.length) return rest.replace(FILLER, '').replace(/\s+/g, '').length > 3 ? [] : named;
  if (ALL.test(text)) return many ? [...options] : [];
  if (LAST.test(text)) return options.slice(-1);
  if (SUGGESTED.test(text)) {
    const liked = options.filter((o) => /推荐|recommended/i.test(`${o.label} ${o.about ?? ''}`));
    return liked.length === 1 ? liked : [];
  }
  const letter = LETTER.exec(text)?.[1];
  if (letter && options['abcdef'.indexOf(letter)]) return [options['abcdef'.indexOf(letter)]];
  const few = FIRST_FEW.exec(text);
  if (few && many) return options.slice(0, nth(few[1] ?? few[2]) + 1);
  const listed = many ? [...text.matchAll(/第?([一二两三四五六1-6])(?=和|跟|与|个|第|$)/gu)].map((m) => options[nth(m[1])]).filter(Boolean) : [];
  if (listed.length > 1) return [...new Set(listed)];
  for (const pattern of [NTH, NTH_EN]) {
    const at = nth(pattern.exec(text)?.[1]);
    if (at >= 0 && options[at]) return [options[at]];
  }
  // A part of one label and of no other: "sqlite" for "用 SQLite".
  const part = text.replace(/^(?:我)?(?:选|要|就)?(?:那个)?|(?:那个|的那个|吧|就行|就好)$/gu, '');
  const within = part.length > 1 ? options.filter((o) => core(o.label).includes(part)) : [];
  return within.length === 1 ? within : [];
}

// list(): the S3's lists (createMenu). turn(): for the voice. Both are asked for late, because they are made after this.
export function createQuestions({ list, turn, hasList = () => true, history = null, timeoutMs = 55_000, log = () => {} }) {
  const events = new EventEmitter();
  events.setMaxListeners(40); // each part of walkie listens for itself
  const queue = [];
  let nextId = 1;

  const view = (r) => ({ id: r.id, project: r.project, questions: r.questions, at: r.at, answers: { ...r.answers } });

  function finish(req, result, outcome) {
    const at = queue.indexOf(req);
    if (at < 0) return;
    queue.splice(at, 1);
    clearTimeout(req.timer);
    req.signal?.removeEventListener('abort', req.onAbort);
    if (at === 0) list()?.close();
    const text = req.questions.map((q) => `${q.question}\n→ ${req.answers[q.question] ?? '-'}`).join('\n\n');
    history?.add('approval', req.project, text, { tool: QUESTION_TOOL, outcome });
    req.resolve(result);
    events.emit('clear', { id: req.id, outcome });
    if (at === 0 && queue.length) begin(queue[0]);
  }

  function begin(req) {
    events.emit('show', view(req));
    put(req);
  }
  function put(req) {
    const q = req.questions[req.at];
    turn()?.asks(T.say(q.question.replace(/[?？。.]+$/u, ''), `${q.options.map((o) => o.label).join(pick('，', ', '))}。${q.many ? T.many : ''}`));
    show(req);
  }

  function show(req) {
    list()?.open(() => page(req), { alone: true });
  }

  function page(req) {
    const q = req.questions[req.at];
    const rows = q.options.map((o) =>
      q.many
        ? { label: o.label, detail: req.picked.has(o.label) ? T.picked : '', stay: () => void (req.picked.has(o.label) ? req.picked.delete(o.label) : req.picked.add(o.label)) }
        : { label: o.label, stay: () => settle(req, o.label) },
    );
    if (q.many) rows.push({ label: T.done, stay: () => (req.picked.size ? settle(req, [...req.picked].join(', ')) : undefined) });
    rows.push({ label: T.other, stay: () => {} }, { label: T.skip, stay: () => finish(req, { skipped: true }, 'skipped') });
    const many = req.questions.length > 1 ? ` ${req.at + 1}/${req.questions.length}` : '';
    return { title: `${T.asks(req.project)}${many}`, text: q.question, items: rows };
  }

  // One question has its answer: the next one, or all of them are done.
  function settle(req, answer) {
    if (queue[0] !== req) return;
    turn()?.hush();
    req.answers[req.questions[req.at].question] = answer;
    req.picked.clear();
    if (req.at + 1 < req.questions.length) {
      req.at++;
      begin(req);
    } else finish(req, { answers: { ...req.answers } }, 'answered');
  }

  // Resolves {answers}, {skipped: true}, or {none: 'timeout' | 'aborted' | 'unsupported'}; never rejects.
  function ask({ input, project, signal, timeoutMs: own = timeoutMs }) {
    const questions = cleanQuestions(input);
    if (!questions) return Promise.resolve({ none: 'unsupported' });
    if (signal?.aborted) return Promise.resolve({ none: 'aborted' });
    return new Promise((resolve) => {
      const req = { id: nextId++, project, questions, at: 0, answers: {}, picked: new Set(), resolve, signal };
      req.until = Date.now() + own;
      req.timer = setTimeout(() => finish(req, { none: 'timeout' }, 'timeout'), own);
      req.onAbort = () => finish(req, { none: 'aborted' }, 'aborted');
      signal?.addEventListener('abort', req.onAbort, { once: true });
      queue.push(req);
      log(`[question] ${project}: ${questions.map((q) => q.question).join(' / ')}`);
      if (queue.length === 1) begin(req);
    });
  }

  return {
    ask,
    // The verdict for the permission tool.
    async decide({ input, project, signal }) {
      const got = await ask({ input, project, signal });
      if (got.answers) return { behavior: 'allow', updatedInput: { ...input, answers: got.answers } };
      return { behavior: 'deny', message: got.skipped ? SKIPPED : LATER };
    },
    // Their words, when a question is open: true when they were its answer.
    // plain: the same without an "um" in front, for finding the option.
    say(text, plain = text) {
      const req = queue[0];
      if (!req || !String(text).trim()) return false;
      const q = req.questions[req.at];
      const named = matchOptions(plain, q.options, q.many);
      const answer = named.length ? (q.many ? named : named.slice(0, 1)).map((o) => o.label).join(', ') : String(text).trim();
      settle(req, answer);
      if (queue[0] !== req) turn()?.asks(T.noted(answer));
      return true;
    },
    // From the page: {question: answer} for all of them.
    answer(id, answers) {
      const req = queue[0];
      if (!req || req.id !== id) throw new Error(pick('这个问题已经过去了', 'that question is over'));
      for (const q of req.questions) {
        const a = answers?.[q.question];
        if (typeof a !== 'string' || !a.trim() || a.length > 2000) throw new Error(pick(`还没回答：${q.question}`, `not answered yet: ${q.question}`));
        req.answers[q.question] = a.trim();
      }
      turn()?.hush();
      finish(req, { answers: { ...req.answers } }, 'answered');
    },
    skip(id) {
      if (queue[0]?.id === id) finish(queue[0], { skipped: true }, 'skipped');
    },
    current: () => (queue.length ? view(queue[0]) : null),
    leftMs: () => (queue.length ? Math.max(0, queue[0].until - Date.now()) : 0),
    // The question once more: said and on the screen, or only on the screen. Its time goes on.
    again({ aloud = true } = {}) {
      if (queue.length) (aloud ? put : show)(queue[0]);
    },
    // A row for the first page of the lists, while a question waits: for when its list was put away.
    row: Object.assign(() => (queue.length && hasList() ? { label: T.again, mark: true, open: () => page(queue[0]) } : null), { first: true }),
    abortAll() {
      for (const req of [...queue].reverse()) finish(req, { none: 'aborted' }, 'aborted');
    },
    on: (name, fn) => events.on(name, fn),
  };
}
