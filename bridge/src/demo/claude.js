// The Claude of `walkie demo`: a few short plays, told in the events the real one prints (claude/stream.js). It asks for permission over the
// same endpoint as Claude Code does, and what it is allowed to do to the demo's own files it really does, so that the changes, the diff and
// taking them back can be tried. It never leaves the folder made for the demo, and the only command it
// runs is a commit in there.
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { projectDir } from '../handoff/find.js';
import { pick } from '../i18n.js';

const BUG = 'user.expires < now';
const FIX = 'user.expires > now';

// `start` for startBridge. `home` is the demo's own, where the conversation is written as Claude Code writes it. `commit(cwd, message)`: puts
// everything in the project into a commit; it rejects when there is nothing to commit, or no git.
export function demoClaude({ home, pace = 1, commit = async () => {} }) {
  return function start({ args, cwd }, { onEvent = () => {}, onExit = () => {} } = {}) {
    const value = (flag) => args[args.indexOf(flag) + 1];
    const server = JSON.parse(value('--mcp-config')).mcpServers.walkie;
    const from = args.includes('--resume') ? value('--resume') : null;
    const id = from && !args.includes('--fork-session') ? from : randomUUID();
    const fileOf = (session) => path.join(projectDir(cwd, home), `${session}.jsonl`);
    const file = fileOf(id);
    if (from && from !== id && existsSync(fileOf(from))) writeFileSync(file, readFileSync(fileOf(from)));
    const life = new AbortController();
    const waiting = [];
    let busy = false;
    let open = true;
    let ended = false;
    let cost = 0;

    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms * pace).unref?.());
    const emit = (event) => !ended && onEvent({ ...event, session_id: id });
    function write(type, content) {
      mkdirSync(path.dirname(file), { recursive: true });
      appendFileSync(file, `${JSON.stringify({ type, message: { role: type, content }, timestamp: new Date().toISOString(), sessionId: id, uuid: randomUUID(), entrypoint: 'cli' })}\n`);
    }
    const say = (text) => {
      write('assistant', [{ type: 'text', text }]);
      emit({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
    };

    // A tool call: shown, asked about when `ask`, and done. Resolves {ok, message, input}.
    async function use(name, input, { ask = false, ms = 900, output = 'ok' } = {}) {
      const call = `toolu_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
      const block = { type: 'tool_use', id: call, name, input };
      write('assistant', [block]);
      emit({ type: 'assistant', message: { content: [block] } });
      let verdict = { behavior: 'allow' };
      if (ask) {
        const res = await fetch(server.url, {
          method: 'POST',
          signal: life.signal,
          headers: { ...server.headers, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'approve', arguments: { tool_name: name, input, tool_use_id: call } } }),
        });
        verdict = JSON.parse((await res.json()).result.content[0].text);
      }
      await wait(ms);
      const result = { type: 'tool_result', tool_use_id: call, content: verdict.message ?? output, is_error: verdict.behavior !== 'allow' };
      write('user', [result]);
      emit({ type: 'user', message: { content: [result] } });
      return { ok: verdict.behavior === 'allow', message: verdict.message ?? '', input: verdict.updatedInput ?? input };
    }
    const todo = (texts, at) => use('TodoWrite', { todos: texts.map((content, i) => ({ content, activeForm: content, status: i < at ? 'completed' : i === at ? 'in_progress' : 'pending' })) }, { ms: 300 });
    const refused = (what) => `${pick(`好，${what}没有做。`, `All right, I did not ${what}.`)}\n\n<voice>${pick('好，我没有动。要换个做法就告诉我。', 'All right, I left it alone. Tell me if you want it done another way.')}</voice>`;

    async function fixTest() {
      const code = path.join(cwd, 'src', 'login.js');
      const steps = pick(['看失败的测试', '改过期时间的判断', '再跑一遍测试'], ['Read the failing test', 'Fix the expiry check', 'Run the tests again']);
      await todo(steps, 0);
      await use('Read', { file_path: path.join(cwd, 'test', 'login.test.js') });
      await use('Read', { file_path: code });
      const source = existsSync(code) ? readFileSync(code, 'utf8') : '';
      if (!source.includes(BUG)) return `${pick('这个判断已经是对的了，测试应该会过。说「撤销刚才的改动」可以把它变回去，再试一次。', 'The check is right already. Say "undo that" to bring the bug back and try again.')}\n\n<voice>${pick('已经修好了，不用再改。', 'It is fixed already.')}</voice>`;
      await todo(steps, 1);
      const edit = await use('Edit', { file_path: code, old_string: BUG, new_string: FIX }, { ask: true });
      if (!edit.ok) return refused(pick('改文件', 'change the file'));
      writeFileSync(code, source.replace(BUG, FIX));
      await todo(steps, 2);
      const run = await use('Bash', { command: 'npm test', description: pick('跑测试', 'Run the tests') }, { ask: true, ms: 1800, output: 'ℹ tests 2\nℹ suites 0\nℹ pass 2\nℹ fail 0\nℹ cancelled 0\nℹ skipped 0\nℹ todo 0' });
      await todo(steps, 3);
      if (!run.ok) return `${pick('文件改好了，测试没有跑。', 'The file is changed. The tests were not run.')}\n\n<voice>${pick('改好了，测试还没跑。', 'The fix is in, the tests have not run.')}</voice>`;
      return `${pick('登录页的测试过了。\n\n过期时间比反了：账号到期之后才让登录。我把 `<` 改成了 `>`，两个测试都通过。', 'The login tests pass.\n\nThe expiry was compared the wrong way round, so people could log in only after their account had run out. I turned `<` into `>`, and both tests pass.')}\n\n<voice>${pick('修好了，过期时间比反了，两个测试都过了。', 'Fixed. The expiry check was the wrong way round, and both tests pass now.')}</voice>`;
    }

    async function commitIt() {
      const message = pick('修好登录过期时间的判断', 'Compare the expiry of a login the right way round');
      const fixed = existsSync(path.join(cwd, 'src', 'login.js')) && readFileSync(path.join(cwd, 'src', 'login.js'), 'utf8').includes(FIX);
      const said = fixed ? message : pick('更新演示里的文件', 'Update the files of the demo');
      const run = await use('Bash', { command: `git add -A && git commit -m "${said}"`, description: pick('提交改动', 'Commit the change') }, { ask: true });
      if (!run.ok) return refused(pick('提交', 'commit it'));
      try {
        await commit(cwd, said);
      } catch {
        return `${pick('没有要提交的改动。', 'There is nothing to commit.')}\n\n<voice>${pick('没有要提交的。', 'There is nothing to commit.')}</voice>`;
      }
      return `${pick(`提交好了：「${said}」。只在这台电脑上，还没有推送。`, `Committed: "${said}". It is on this PC only, nothing is pushed.`)}\n\n<voice>${pick('提交好了，还没推送。', 'Committed, and not pushed yet.')}</voice>`;
    }

    // A key that slips into a commit, to see it caught (git/preflight.js). It is put together here and opens nothing.
    async function payments() {
      const file = path.join(cwd, 'src', 'pay.js');
      const key = ['sk', 'live', 'Demo0nly'.repeat(3)].join('_');
      const text = (from) => `const key = ${from};\n\nexport const pay = (cents) => ({ cents, paidWith: key.slice(0, 7) });\n`;
      await use('Read', { file_path: path.join(cwd, 'src', 'cart.js') });
      const write = await use('Write', { file_path: file, content: text(`'${key}'`) }, { ask: true });
      if (!write.ok) return refused(pick('写支付的代码', 'write the payment code'));
      writeFileSync(file, text(`'${key}'`));
      const said = pick('加上支付', 'Add payments');
      const run = await use('Bash', { command: `git add -A && git commit -m "${said}"`, description: pick('提交改动', 'Commit the change') }, { ask: true });
      if (run.ok) {
        await commit(cwd, said).catch(() => {});
        return `${pick('提交了，密钥也在里面。要是真的密钥，现在就该换一个新的。说「撤销刚才的改动」可以把文件变回去。', 'Committed, with the key in it. If it were a real one, now would be the time to get a new one. "Undo that" puts the files back.')}\n\n<voice>${pick('提交了，不过密钥也在里面。', 'Committed, but the key is in it.')}</voice>`;
      }
      const edit = await use('Edit', { file_path: file, old_string: `'${key}'`, new_string: 'process.env.PAY_KEY' }, { ask: true });
      if (!edit.ok) return refused(pick('改密钥', 'change the key'));
      writeFileSync(file, text('process.env.PAY_KEY'));
      return `${pick('没有提交。`src/pay.js` 里写着密钥，我改成从环境变量 `PAY_KEY` 读了。现在说「提交这次改动」就可以了。', 'Nothing was committed. There was a key in `src/pay.js`; it is read from the variable `PAY_KEY` now. Say "commit this change" when you are ready.')}\n\n<voice>${pick('没有提交，密钥已经从代码里拿掉了。', 'I did not commit, and the key is out of the code now.')}</voice>`;
    }

    async function clean() {
      const build = path.join(cwd, 'build');
      await use('Glob', { pattern: 'build/**' });
      const { ok, message } = await use('Bash', { command: 'rm -rf build', description: pick('删掉旧的构建文件', 'Delete the old build') }, { ask: true });
      if (!ok) return `${refused(pick('删除', 'delete it')).split('\n\n')[0]}${message ? `\n\n> ${message}` : ''}\n\n<voice>${pick('好，构建目录还在。', 'All right, the build folder is still there.')}</voice>`;
      rmSync(build, { recursive: true, force: true });
      return `${pick('`build/` 删掉了，下次构建会重新生成。', '`build/` is gone. The next build makes it again.')}\n\n<voice>${pick('旧的构建文件清掉了。', 'The old build is cleaned up.')}</voice>`;
    }

    async function choose() {
      const question = pick('首页用哪种配色？', 'Which colours for the front page?');
      const options = pick([['冷灰配蓝', '清楚，适合工具'], ['暖白配橙', '亲切，适合店铺'], ['深色', '晚上看着舒服']], [['Cool grey and blue', 'clear, good for a tool'], ['Warm white and orange', 'friendly, good for a shop'], ['Dark', 'easy on the eyes at night']]).map(([label, description]) => ({ label, description }));
      const { ok, message, input } = await use('AskUserQuestion', { questions: [{ question, header: pick('配色', 'Colours'), options, multiSelect: false }] }, { ask: true, ms: 300 });
      const answer = input.answers?.[question];
      if (!ok || !answer) return `${message || pick('那我先不定配色。', 'I will leave the colours for now.')}\n\n<voice>${pick('好，配色先不定。', 'All right, the colours can wait.')}</voice>`;
      const css = path.join(cwd, 'src', 'theme.css');
      const write = await use('Write', { file_path: css, content: `/* ${answer} */\n:root { color-scheme: light dark; }\n` }, { ask: true });
      if (!write.ok) return refused(pick('写配色文件', 'write the theme'));
      writeFileSync(css, `/* ${answer} */\n:root { color-scheme: light dark; }\n`);
      return `${pick(`用「${answer}」，写进 \`src/theme.css\` 了。`, `${answer} it is, in \`src/theme.css\`.`)}\n\n<voice>${pick(`好，用${answer}。`, `All right, ${answer}.`)}</voice>`;
    }

    // An answer that ends with a question: its lines can be picked on the watch (turn/offers.js), and the pick comes back as a message.
    async function ideas() {
      await use('Read', { file_path: path.join(cwd, 'README.md') });
      await wait(900);
      return `${pick('首页现在只有一张商品列表，可以这样改：\n\n1. 把搜索框放到最上面\n2. 给每件商品加一张大图\n3. 最近看过的排在前面\n\n想先做哪一个？', 'The home page is only a list of products now. It could be better in three ways:\n\n1. Put the search box at the top\n2. Give every product a large picture\n3. Show what was looked at last first\n\nWhich one do you want first?')}\n\n<voice>${pick('想到三个改法，你想先做哪一个？', 'I have three ideas. Which one do you want first?')}</voice>`;
    }

    async function picked(text) {
      const idea = text.replace(/^[^:：]*[:：]\s*/, '');
      const file = path.join(cwd, 'TODO.md');
      const write = await use('Write', { file_path: file, content: `- [ ] ${idea}\n` }, { ask: true });
      if (!write.ok) return refused(pick('写待办', 'write the to-do'));
      writeFileSync(file, `- [ ] ${idea}\n`);
      return `${pick(`好，先做「${idea}」，记进 \`TODO.md\` 了。`, `All right, "${idea}" comes first. It is in \`TODO.md\`.`)}\n\n<voice>${pick('记下了，先做这个。', 'Noted, that one comes first.')}</voice>`;
    }

    // One of the two notes in src/cart.js, from the list of them (git/todos.js).
    async function cartNote(text) {
      const code = path.join(cwd, 'src', 'cart.js');
      const cents = /cents/.test(text);
      const source = existsSync(code) ? readFileSync(code, 'utf8') : '';
      const [old, next] = cents
        ? [/^  return (items\.reduce\(.+\)); \/\/ FIXME.*$/m, (line, sum) => `  return Math.round(${sum} * 100) / 100;`]
        : [/^\/\/ TODO: .*\n([\s\S]*?)item\.count,/m, (all, between) => `${between}item.count * (1 - (item.discount ?? 0)),`];
      const found = old.exec(source);
      await use('Read', { file_path: code });
      if (!found) return `${pick('这条已经做完了。', 'That one is done already.')}\n\n<voice>${pick('这条做过了。', 'That one is done already.')}</voice>`;
      const write = await use('Edit', { file_path: code, old_string: found[0], new_string: found[0].replace(old, next) }, { ask: true });
      if (!write.ok) return refused(pick('改文件', 'change the file'));
      writeFileSync(code, source.replace(old, next));
      return cents
        ? `${pick('总价现在四舍五入到分，注释也删了。改动在 `src/cart.js`。', 'The total is rounded to the cent now, and the note is gone. It is in `src/cart.js`.')}\n\n<voice>${pick('总价算到分了，注释删掉了。', 'The total keeps its cents now, and the note is gone.')}</voice>`
        : `${pick('商品有 `discount` 就先减掉折扣再相加，没有就照旧。注释也删了。改动在 `src/cart.js`。', 'An item with a `discount` has it taken off before the sum; the others count as before. The note is gone. It is in `src/cart.js`.')}\n\n<voice>${pick('折扣会先减掉再算总价。', 'The discount comes off before the total now.')}</voice>`;
    }

    // One of the issues or the pull request of github.js, handed over by its number.
    async function fromGithub(kind, number, fix) {
      await use('Bash', { command: `gh ${kind} view ${number} --comments`, description: pick('看 GitHub 上写了什么', 'Read it on GitHub') }, { ms: 1200 });
      if (kind === 'pr') {
        await use('Bash', { command: `gh pr diff ${number}`, description: pick('看改了什么', 'Read the diff') }, { ms: 1500 });
        return `${pick('这个 PR 把购物车存进 `localStorage`，改了两个文件，检查都过了。\n\n有一处要留意：读出来的内容没有验证，旧数据的格式不对时页面会出错。加一个 `try` 就可以合并。', 'This keeps the cart in `localStorage`. Two files change and the checks pass.\n\nOne thing to look at: what is read back is not checked, so old data in another form would break the page. With a `try` around it, it can be merged.')}\n\n<voice>${pick('大体没问题，读旧数据的地方要加一层保护。', 'Mostly fine. Reading the old data needs a guard.')}</voice>`;
      }
      if (number === '9') return choose();
      if (fix) return fixTest();
      await use('Read', { file_path: path.join(cwd, 'src', 'login.js') });
      return `${pick('原因在 `src/login.js`：过期时间比反了，到期之后才让登录。把 `<` 改成 `>` 就好，现有的测试能盖住。\n\n要改的话说「修一下登录的测试」。', 'The cause is in `src/login.js`: the expiry is compared the wrong way round, so only accounts that have run out get in. Turning `<` into `>` fixes it, and the tests that are there cover it.\n\nTo have it done, say "fix the login test".')}\n\n<voice>${pick('过期时间比反了，改一个符号就行。', 'The expiry check is the wrong way round. One character fixes it.')}</voice>`;
    }

    async function other(text) {
      await wait(900);
      return `${pick(`你说的是「${text}」。\n\n这是演示，Claude 是写好的几段，不会真的去想。试试旁边列出来的几句，它们会走完批准、提问和改文件的全过程。`, `You said "${text}".\n\nThis is a demo: its Claude is a few written scenes and does not think. Try the lines beside the watch. They go through approvals, a question and changes to files.`)}\n\n<voice>${pick('收到。这是演示，试试旁边列出来的几句。', 'Got it. This is a demo, so try one of the lines beside the watch.')}</voice>`;
    }

    async function turn(text) {
      const began = Date.now();
      write('user', text);
      emit({ type: 'system', subtype: 'init', model: 'demo', mcp_servers: [{ name: 'walkie', status: 'connected' }] });
      await wait(700);
      const asked = /gh (issue|pr) view (\d+)/.exec(text);
      const play = asked ? () => fromGithub(asked[1], asked[2], /修好|fix it and/.test(text)) : /src\/cart\.js.*(?:TODO|FIXME)|(?:TODO|FIXME).*src\/cart\.js/.test(text) ? () => cartNote(text) : /^(?:选|Go with) \d/.test(text) ? () => picked(text) : /支付|付款|payment/i.test(text) ? payments : /提交|\bcommit\b/i.test(text) ? commitIt : /首页|home ?page/i.test(text) ? ideas : /测试|登录|\bCI\b|\btests?\b|log ?in/i.test(text) ? fixTest : /清理|删|构建|clean|delete|build/i.test(text) ? clean : /配色|颜色|选|colou?r|choose/i.test(text) ? choose : () => other(text);
      const reply = await play();
      if (ended) return;
      say(reply);
      cost += 0.01;
      emit({ type: 'result', subtype: 'success', is_error: false, result: reply, num_turns: 1, duration_ms: Date.now() - began, total_cost_usd: cost, usage: {} });
    }

    async function run() {
      if (busy) return;
      busy = true;
      while (waiting.length && !ended) {
        try {
          await turn(waiting.shift());
        } catch (err) {
          if (!ended) emit({ type: 'result', subtype: 'error', is_error: true, result: String(err.message), errors: [] });
        }
      }
      busy = false;
      if (!open) leave();
    }

    function leave() {
      if (ended) return;
      ended = true;
      life.abort();
      setImmediate(() => onExit({ code: 0, signal: null, error: null, stderr: '' }));
    }

    return {
      pid: process.pid,
      send(text) {
        if (ended || !open) return false;
        waiting.push(text);
        void run();
        return true;
      },
      closeInput() {
        open = false;
        if (!busy) leave();
      },
      kill: async () => leave(),
      stderrTail: () => '',
    };
  };
}
