// "复制那条命令", "show me the code in the answer": the code of the last answer by itself, for the PC's clipboard or to read on the watch. "复制回答" takes
// the whole answer, which is no use to a terminal.
import { pick, plural, strings } from '../i18n.js';

const T = strings({
  title: ['哪一段', 'Which one'],
  noCode: ['刚才的回答里没有代码。', 'There is no code in the last answer.'],
  noCommand: ['刚才的回答里没有命令。', 'There is no command in the last answer.'],
});
const SHELL = /^(?:bash|sh|shell|zsh|console|terminal|powershell|pwsh|ps1|cmd|bat)$/i;
const RUNS = /^(?:npm|npx|pnpm|yarn|bun|node|deno|git|gh|python3?|py|pip3?|uv|cargo|go|make|docker|kubectl|pio|curl|cd|ls|mkdir|cp|mv|rm|brew|winget|code|walkie)\s+\S/;
const WHICH = '(?:(?:刚才|刚刚|上面|回答里|里面)(?:的)?)?(?:那|这)?(?:一)?(?:段|条|个|行|句)?(?:的)?';
const ASKS = [
  [new RegExp(`^(?:帮我)?(?:把)?${WHICH}(?:代码|命令)(?:复制|拷贝)(?:一下|到(?:电脑|剪贴板)(?:上|里)?)?$`, 'u'), 'copy'],
  [new RegExp(`^(?:帮我)?(?:复制|拷贝)(?:一下)?${WHICH}(?:代码|命令)$`, 'u'), 'copy'],
  [/^(?:please )?copy (?:just |only )?(?:the |that |this )(?:code|command|snippet)(?: block)?(?: (?:in|from) (?:the|that|your) (?:last )?answer)?(?: to the (?:pc|clipboard))?$/i, 'copy'],
  [/^(?:给我)?(?:看看|看一下|显示)?(?:刚才|刚刚|回答里|上面)(?:的)?(?:那)?(?:段|条|个)?(?:的)?(?:代码|命令)(?:给我看看?)?(?:是什么)?$/u, 'show'],
  [/^(?:please )?(?:show me |what (?:is|was) )?(?:the |that )(?:code|command|snippet) (?:in|from) (?:the|that|your) (?:last )?answer$/i, 'show'],
  [/^what was (?:the|that) command(?: again)?$/i, 'show'],
];

// {what: 'code' | 'command', copy}, or null.
export function readCodeBlock(text) {
  const said = String(text ?? '').trim().replace(/[。.？?！!]+$/u, '');
  const to = ASKS.find(([p]) => p.test(said))?.[1];
  return to ? { what: /命令|command/i.test(said) ? 'command' : 'code', copy: to === 'copy' } : null;
}

// [{code, command}]: the fenced blocks, and what stands in backquotes in a sentence when it is a command. A block's last line break is left out, so that
// the last line waits for Enter when it is pasted into a terminal.
export function codeOf(text) {
  const all = [];
  const rest = String(text ?? '').replace(/^ {0,3}(`{3,}|~{3,})[ \t]*([\w+#.-]*)[^\n]*\n([\s\S]*?)^ {0,3}\1[ \t]*$/gm, (_, fence, lang, code) => {
    const plain = code.replace(/\s+$/, '').replace(/^(?:[ \t]*\n)+/, '');
    const command = SHELL.test(lang) || (!lang && RUNS.test(plain.replace(/^[$>] /, '')));
    if (plain) all.push({ code: command ? plain.replace(/^[$>] /gm, '') : plain, command });
    return '\n';
  });
  for (const [, code] of rest.matchAll(/`([^`\n]{3,300})`/g)) if (RUNS.test(code.trim()) && !all.some((b) => b.code === code.trim())) all.push({ code: code.trim(), command: true });
  return all;
}

// copy(text): onto the PC's clipboard. show(text): on the watch. {voice, page?}, or {run} when there is one only.
export function codeBlock({ what, copy: toPc }, text, { copy, show }) {
  const every = codeOf(text);
  const list = what === 'command' ? every.filter((b) => b.command) : every.some((b) => !b.command) ? every.filter((b) => !b.command) : every;
  if (!list.length) return { voice: what === 'command' ? T.noCommand : T.noCode };
  const give = (b) => (toPc ? copy(b.code) : show(b.code));
  if (list.length === 1) return { run: () => give(list[0]) };
  return {
    voice: what === 'command' ? pick(`有 ${list.length} 条命令，要哪条？`, `There are ${list.length} commands. Which one?`) : pick(`有 ${list.length} 段代码，要哪段？`, `There are ${list.length} pieces of code. Which one?`),
    page: () => ({ title: T.title, items: list.slice(0, 20).map((b) => ({ label: b.code.split('\n').find((l) => l.trim()).trim().slice(0, 80), detail: b.code.includes('\n') ? pick(`${b.code.split('\n').length} 行`, plural(b.code.split('\n').length, 'line')) : '', run: () => give(b) })) }),
  };
}
