// A sentence that names another project: "让 site 跑一下测试" gives it work without turning to it, "site 怎么样了" asks how it is doing, and
// "读一下 site 的回答" reads its last answer. The name has to be one of their projects, by its name or an alias, or the sentence is Claude's.
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// "on-the-beat" is said "on the beat": what stands between the words of a name does not count.
const loose = (name) => name.split(/[\s\-_.]+/).filter(Boolean).map(escape).join('[\\s\\-_.]*');

// The same sentence without the name of the project it is about: "shop 改了什么" is 改了什么 when they are in shop. Null when it is not named.
export function withoutName(transcript, { name, aliases = [] }) {
  const said = String(transcript ?? '').trim().replace(/[。.!！?？]+$/u, '');
  for (const n of [name, ...aliases].filter((x) => loose(x)).sort((a, b) => b.length - a.length)) {
    const N = `${loose(n)}(?![A-Za-z0-9])`;
    const rest =
      new RegExp(`^(?:在|看看|看一下)?\\s*${N}(?:\\s*(?:这个|那个)?(?:项目|工程))?\\s*(?:的|里面|里|现在)?\\s*[,，:：]?\\s*(.{2,})$`, 'isu').exec(said) ??
      new RegExp(`^(?:in|for) (?:the )?${N}(?: project)?\\s*,?\\s+(.{3,})$`, 'isu').exec(said) ??
      new RegExp(`^(.{3,}?) (?:in|for|of|on) (?:the )?${N}(?: project)?$`, 'isu').exec(said);
    if (rest) return rest[1].trim();
  }
  return null;
}

// "What did blog change" has the name in the middle: the ways walkie may know the sentence without it.
export function namelessWays(transcript, { name, aliases = [] }) {
  const said = String(transcript ?? '').trim().replace(/[.!！?？。]+$/u, '');
  const plain = withoutName(said, { name, aliases });
  const n = [name, ...aliases].filter((x) => loose(x)).sort((a, b) => b.length - a.length).find((x) => new RegExp(`\\s${loose(x)}(?=\\s|$)`, 'iu').test(said));
  const inside = n && /^[a-z]/i.test(said) ? ['it', 'we', 'claude', 'this project'].map((w) => said.replace(new RegExp(`(\\s)${loose(n)}(?=\\s|$)`, 'iu'), `$1${w}`)) : [];
  return [...(plain ? [plain] : []), ...inside];
}

// "换到 blog 然后跑测试", "switch to blog and run the tests": {project, text}, or null. Without a word between the two it is one sentence about something else.
export function readSwitchThen(transcript, projects) {
  const said = String(transcript ?? '').trim();
  const names = projects.flatMap((p) => [p.name, ...(p.aliases ?? [])].map((n) => ({ project: p.name, n }))).filter((x) => loose(x.n)).sort((a, b) => b.n.length - a.n.length);
  for (const { project, n } of names) {
    const N = `${loose(n)}(?![A-Za-z0-9])`;
    const m =
      new RegExp(`^(?:先|帮我)?(?:切换到|切到|切回|换到|换回|回到|转到|打开|去)\\s*${N}(?:\\s*(?:这个|那个)?(?:项目|工程))?\\s*(?:[,，、]\\s*(?:然后|再|接着|之后)?|然后|再|接着|之后)\\s*[,，]?\\s*(.{2,})$`, 'isu').exec(said) ??
      new RegExp(`^(?:switch|change|go|move)(?: back)?(?: over)? to (?:the )?${N}(?: project)?\\s*(?:,\\s*(?:and |then |and then )?|and then |and |then )(.{3,})$`, 'isu').exec(said);
    if (m) return { project, text: m[1].trim() };
  }
  return null;
}

// "明天早上九点让 blog 跑一遍测试", "have blog run the tests tomorrow at nine": {project, text}, where the text says Claude in place of the name, as
// the reminders read it (when.js). Null when no project is given work so.
export function claudeFor(transcript, projects) {
  const said = String(transcript ?? '').trim();
  const names = projects.flatMap((p) => [p.name, ...(p.aliases ?? [])].map((n) => ({ project: p.name, n }))).filter((x) => loose(x.n)).sort((a, b) => b.n.length - a.n.length);
  for (const { project, n } of names) {
    const N = `${loose(n)}(?![A-Za-z0-9])`;
    const text = said
      .replace(new RegExp(`(让|叫)\\s*${N}(?:\\s*(?:这个|那个)?(?:项目|工程))?\\s*(?:那边|里面|里)?\\s*`, 'iu'), '$1 Claude ')
      .replace(new RegExp(`\\b(have|let|get|ask|tell) (?:the )?${N}(?: project)?(?= )`, 'iu'), '$1 Claude');
    if (text !== said) return { project, text };
  }
  return null;
}

// projects: [{name, aliases}]. {kind: 'task' | 'how' | 'read', project, text?} or null.
export function readElsewhere(transcript, projects) {
  const said = String(transcript ?? '').trim().replace(/[。.!！]+$/u, '');
  const names = projects.flatMap((p) => [p.name, ...(p.aliases ?? [])].map((n) => ({ project: p.name, n }))).filter((x) => loose(x.n)).sort((a, b) => b.n.length - a.n.length);
  for (const { project, n } of names) {
    const N = `${loose(n)}(?![A-Za-z0-9])`;
    const M = '(?:\\s*(?:这个|那个)?(?:项目|工程))?';
    if (new RegExp(`^${N}${M}\\s*(?:现在|那边)?\\s*(?:怎么样了?|进展(?:如何|怎么样)|(?:做|跑|弄)到哪(?:里)?了|好了(?:吗|没有?)|(?:做|跑|弄)(?:完|好)了(?:吗|没有?))[?？]*$`, 'iu').test(said)) return { kind: 'how', project };
    if (new RegExp(`^(?:how(?:'s| is) ${N}(?: doing| going| coming along)?|is ${N} (?:done|finished|ready)(?: yet)?)\\?*$`, 'iu').test(said)) return { kind: 'how', project };
    if (new RegExp(`^(?:读一下|读|念一下|念|听一下|听听|说一下)?\\s*${N}${M}\\s*的?\\s*(?:最新的?|最后的?|上一个)?(?:回答|答复)$`, 'iu').test(said)) return { kind: 'read', project };
    if (new RegExp(`^(?:read |say )?(?:the )?(?:last |latest )?answer (?:from|of|in) ${N}$`, 'iu').test(said)) return { kind: 'read', project };
    const task =
      new RegExp(`^(?:让|叫|请)\\s*(?:claude\\s*)?(?:在|去|到)?\\s*${N}${M}\\s*(?:那边|里面|里)?\\s*[,，:：]?\\s*(?:去)?(.{2,})$`, 'isu').exec(said) ??
      new RegExp(`^(?:在|去|到)\\s*${N}${M}\\s*(?:那边|里面|里)\\s*[,，:：]?\\s*(.{2,})$`, 'isu').exec(said) ??
      new RegExp(`^(?:(?:ask|tell) ${N}(?: project)? to|have ${N}(?: project)?) (.{3,})$`, 'isu').exec(said) ??
      new RegExp(`^in (?:the )?${N}(?: project)?\\s*[,:]\\s*(.{3,})$`, 'isu').exec(said);
    if (task) return { kind: 'task', project, text: task[1].trim() };
  }
  return null;
}
