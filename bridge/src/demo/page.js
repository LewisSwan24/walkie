// The demo's page: draws the simulated S3's screen, presses its keys, types for its microphone and is its loudspeaker.
const $ = (id) => document.getElementById(id);
const inPage = globalThis.walkieDemo ?? null; // {post, events}: the bridge runs in this very page (site/), and nothing is on a PC
const token = document.querySelector('meta[name="walkie"]')?.content;
const HOLD_MS = 600;

const WORDS = {
  zh: {
    inPage: {
      title: '在浏览器里试试 Walkie',
      what: 'Walkie 让你抬手就能和电脑上的 Claude Code 说话，要不要批准也在手腕上决定。这里的手表是模拟的，Claude 是写好的几段；处理你的话、排队和批准的，是和真的一样的程序。全部都在这个网页里运行，不会发出任何内容，关掉就没了。',
      how: '一句话是怎么走的',
      how1: '按住说话', how1what: '按住手表的正面键说一句。电脑把声音变成文字，先在手表上显示一秒，听错了按侧面键取消。',
      how2: 'Claude Code 开始做', how2what: '用的就是你电脑上装好的 Claude Code，在你选的项目文件夹里做，同一段对话回到电脑前还能接着聊。',
      how3: '动手之前先问你', how3what: '改文件、跑命令之前，手表会显示具体要做什么。正面键允许，侧面键拒绝，55 秒没有回答就算拒绝。',
      how4: '做完说一声', how4what: '手表用一两句话说结果，完整的回答留在电脑上。',
      keeps: '它守着的几件事',
      keeps1: '要你点头的操作，只有手表上的按键能允许。电脑页面和手机都能看到请求，但都不能替你回答。',
      keeps2: '配对以后，手表和电脑之间的内容用 AES-256-GCM 加密，钥匙只有这两头有。不在同一个地方时经过的中转服务器打不开。',
      keeps3: '可能造成损失的操作会变红，要按两下。自动允许的规则一开始是关着的，也不会用在这类操作上。',
      needs: '自己装一个要什么',
      needs1: '一个 M5StickS3', needs2: '一台装了 Node 24 的电脑，Claude Code 已经登录', needs3: 'OpenAI 和 Gemini 的密钥，用来听和说',
      start: '看安装步骤', startDocs: '看使用说明',
      pcPage: '电脑上的页面',
      pcPageWhat: '同一段对话在电脑浏览器里的样子，和手表同时更新。在这里也能打字、看历史和改设置，但批准只能在手表上按。',
    },
    title: 'walkie 演示', what: '手表是模拟的，Claude 是写好的几段，不需要硬件，也不需要密钥。电脑上运行的程序和真的一样。用到的文件都在临时文件夹里，结束时会删掉。',
    watch: '手表', front: '正面键', side: '侧面键', keysHow: '短按和按住不一样。键盘上可以用 F 和 S。说话请用旁边的输入框，真的手表是按住正面键说。',
    sound: '用浏览器的声音读出回答', sayTitle: '说一句话', sayLabel: '打出来的字会当成你说的话', say: '说', tryTitle: '可以试这些', talkPage: '打开电脑上的对话页面',
    now: {
      idle: '说一句话，或者点一句现成的。按侧面键打开菜单。', listening: '在听…', hearing: '在听写…', confirm: '听成了这样。不对就按侧面键取消。',
      working: 'Claude 在做。按住侧面键可以停下。', approval: 'Claude 想动手，先问你：正面键允许，侧面键拒绝。不回答就算拒绝。', risky: '这一步可能丢东西，所以要按两下正面键。侧面键拒绝。', armed: '再按一下正面键就允许。',
      reply: '做完了。正面键回一句，侧面键翻页或关闭。', menu: '侧面键往下，正面键选，按住侧面键退出。', error: '出错了。再说一次，或者按侧面键。',
    },
    mic: '用麦克风说', micOn: '在听，说完会自动停', micHow: '用的是浏览器自带的语音识别。有的浏览器（比如 Chrome）会把声音交给它的厂商去识别；点了才会开始录。', micNo: '没有听到话，或者浏览器不让用麦克风。',
    scene: { risky: '清理构建目录', commit: '提交这次改动', next: '接下来做什么', commitRow: '提交改动' },
    tour: '演示一遍', tourStop: '停下，我自己来',
    steps: { ask: '说一句：修好登录页的测试', allow: '改文件之前先问你。看过改动，按正面键允许', test: '跑测试也问一次，再允许', done: '做完了，用一句话告诉你', next: '问一句：接下来做什么。剩下的事排成一列，先做的在最上面', commit: '侧面键往下，正面键选「提交改动」。提交也要你同意', risky: '再来一件危险的：清理构建目录', twice: '标题变红，要按两下正面键', end: '轮到你了，点一句试试' },
    tries: [
      ['让 Claude 做事', [
        ['修好登录页的测试', '改文件和跑测试都会先问你，按正面键允许'],
        ['提交这次改动', '测试过了，下一步就是提交，也要你同意'],
        ['清理构建目录', '危险的操作，要按两下正面键'],
        ['把支付加上', '第二个请求会变红：要提交的代码里有密钥。按侧面键拒绝'],
        ['帮我选一个配色', 'Claude 会反过来问你，用侧面键往下选'],
        ['首页还能怎么改', '回答以问题结尾。按正面键，选项排在最上面'],
        ['不对，我说的是首页还能怎么改', '听错的那句会换掉，还会问要不要记住那个词'],
      ]],
      ['手表自己就能答', [
        ['改了什么', '还没提交的改动，选一个文件看改了哪几行'],
        ['测试过了吗', '直接看测试打印的结果，不问 Claude'],
        ['在哪个分支', '分支上还有什么没收尾，接着能做什么'],
        ['项目体检', '密钥、分支、TODO 和没收尾的事，一次看完'],
        ['代码里有哪些 TODO', '选一条，让 Claude 去做'],
        ['在代码里找 total', '列出有这个词的行，选一行看前后'],
        ['读一下 README', '不经过 Claude，直接读项目里的文档'],
        ['有哪些 issue', '选一个，让 Claude 说说怎么改，或者动手修'],
        ['刚才为什么这么久', '上一次回答的时间花在哪了'],
        ['撤销刚才的改动', '把刚才改的文件变回去'],
      ]],
      ['时间和手表', [
        ['计时一分钟', '手表自己倒数'],
        ['一分钟后提醒我喝水', '到时间手表会响'],
        ['今天做了什么', '听一下今天的总结'],
        ['表盘换成指针', '手表的设置都能用嘴改，也试试「手表用 12 小时制」'],
        ['打开手表设置', '和真的手表一样的几页，表盘、字和声音会跟着变'],
        ['我能说什么', '按类别列出能说的话'],
      ]],
    ],
  },
  en: {
    inPage: {
      title: 'Try Walkie in your browser',
      what: 'Walkie lets you talk to Claude Code on your PC from your wrist, and say yes or no to what it wants to do. Here the watch is simulated and its Claude is a few written scenes; the program between them is the real one. All of it runs inside this page. Nothing is sent anywhere, and closing the page ends it.',
      how: 'What happens to a sentence',
      how1: 'Hold and talk', how1what: 'Hold the front key of the watch and say it. The PC turns the sound into words, which stand on the watch for a second: the side key takes them back when they are wrong.',
      how2: 'Claude Code goes to work', how2what: 'It is the Claude Code you have on your PC, in the project folder you picked, and you can go on with the same conversation at the desk.',
      how3: 'It asks before it acts', how3what: 'Before a file is changed or a command is run, the watch shows exactly what it would do. Front key to allow, side key to refuse. No answer in 55 seconds is a no.',
      how4: 'It tells you when it is done', how4what: 'The watch says the result in a sentence or two. The whole answer is on the PC.',
      keeps: 'What it holds to',
      keeps1: 'What needs your yes gets it from a key on the watch and from nowhere else. The page on the PC and your phone show the request, and cannot answer it for you.',
      keeps2: 'Once paired, everything between the watch and the PC is sealed with AES-256-GCM under a key that only those two hold. The relay in between, for when you are elsewhere, cannot open it.',
      keeps3: 'What could do damage turns red and takes two presses. Rules that allow things by themselves start switched off, and never cover such a step.',
      needs: 'What you need for your own',
      needs1: 'An M5StickS3', needs2: 'A PC with Node 24, and Claude Code logged in', needs3: 'Keys for OpenAI and Gemini, for hearing and speaking',
      start: 'How to set it up', startDocs: 'Read the guide',
      pcPage: 'The page on your PC',
      pcPageWhat: 'The same conversation as a browser on the PC shows it, live with the watch. You can type, look back and change settings here too. Saying yes to a request is for the keys of the watch alone.',
    },
    title: 'walkie demo', what: 'The walkie is simulated and its Claude is a few written scenes, so this needs no hardware and no keys. The program on the PC is the real one. Its files are in a temporary folder that is deleted at the end.',
    watch: 'The walkie', front: 'Front key', side: 'Side key', keysHow: 'A short press and a hold do different things. F and S on the keyboard work too. To talk, use the line beside it; on the real one you hold the front key and speak.',
    sound: "Read answers out with the browser's voice", sayTitle: 'Say something', sayLabel: 'What you type counts as what you said', say: 'Say it', tryTitle: 'Things to try', talkPage: 'Open the conversation page on the PC',
    now: {
      idle: 'Say something, or pick one of the lines. The side key opens the menu.', listening: 'Listening…', hearing: 'Writing down what you said…', confirm: 'This is what it heard. If it is wrong, press the side key.',
      working: 'Claude is at work. Hold the side key to stop it.', approval: 'Claude asks before it acts: front key to allow, side key to refuse. No answer is a no.', risky: 'This one could lose something, so it takes two presses of the front key. Side key to refuse.', armed: 'Once more on the front key to allow it.',
      reply: 'Done. Front key to answer, side key to turn the page or close.', menu: 'Side key goes down, front key picks, hold the side key to leave.', error: 'Something went wrong. Say it again, or press the side key.',
    },
    mic: 'Use the microphone', micOn: 'Listening; it stops when you do', micHow: 'This is the speech recognition of your browser. Some, such as Chrome, send the sound to their maker for it. Nothing is recorded before you press this.', micNo: 'Nothing was heard, or the browser does not allow the microphone.',
    scene: { risky: 'Clean up the build folder', commit: 'Commit this change', next: 'What next', commitRow: 'Commit the changes' },
    tour: 'Show me', tourStop: 'Stop, let me try',
    steps: { ask: 'Say: fix the login test', allow: 'It asks before it changes a file. Look at the change, then press the front key', test: 'Running the tests is asked about too. Allow it', done: 'Done, and told in one sentence', next: 'Ask what next: what is left comes as a list, the first step on top', commit: 'Side key down, front key on "Commit the changes". That needs your yes as well', risky: 'Now a risky one: clean up the build folder', twice: 'The title is red, and it takes two presses', end: 'Your turn: pick a line' },
    tries: [
      ['Work for Claude', [
        ['Fix the login test', 'It asks before it changes the file and before it runs the tests: front key to allow'],
        ['Commit this change', 'What usually comes next, and it needs your yes as well'],
        ['Clean up the build folder', 'A risky one, so it takes two presses of the front key'],
        ['Add payments', 'The second request is red: there is a key in what would be committed. Say no with the side key'],
        ['Help me choose colours', 'Claude asks you: go down the list with the side key'],
        ['Ideas for the home page', 'The answer ends with a question. Press the front key and its choices are on top'],
        ['No, I said ideas for the home page', 'Takes the place of a sentence that was misheard'],
      ]],
      ['What the watch answers itself', [
        ['What changed', 'What is not committed. Pick a file to see its lines'],
        ['Did the tests pass', 'Read from what the test program printed, without asking Claude'],
        ['Which branch', 'What is still open on it, and what comes next'],
        ['Project check-up', 'Keys, branches, TODOs and loose ends, all at once'],
        ['Any todos', 'Pick one, and Claude does it'],
        ['Find total in the code', 'The lines with that word. Pick one to see the ones around it'],
        ['Read the README', 'Reads a document of the project, without Claude'],
        ['What issues are open', 'Pick one, and have Claude explain it or fix it'],
        ['Why did that take so long', 'Where the time of the last answer went'],
        ['Undo that', 'Puts the files back as they were'],
      ]],
      ['Time, and the watch', [
        ['Set a timer for 1 minute', 'The walkie counts down by itself'],
        ['Remind me in one minute to drink water', 'The walkie rings when it is time'],
        ['What was done today', 'The day in a sentence or two'],
        ['Watch face hands', 'Every setting of the watch can be said. Try "12-hour clock on the watch" too'],
        ['Watch settings', 'The pages of the real watch: its clock, letters and sounds follow them'],
        ['What can I say', 'What walkie understands, by subject'],
      ]],
    ],
  },
};
let w = WORDS.zh;
let view = null;
let volume = 0.8;
let tour = null; // the controller of "Show me" while it runs

async function post(route, body) {
  if (inPage) return void (await inPage.post(route, body));
  const res = await fetch(route, { method: 'POST', headers: { 'content-type': 'application/json', 'x-walkie': token }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(String(res.status));
}

// ---- the screen: 240 by 135, drawn four times as large

const COLOURS = { navy: '#18306a', amber: '#a86400', red: '#a01818', green: '#0c6c2c', teal: '#0b5560', purple: '#4b2a7b', brown: '#5c3a1e', grey: '#3c4450', olive: '#465214' };
const ctx = $('screen').getContext('2d');
const FONT = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';

function put(text, x, y, { size = 15, colour = '#fff', align = 'left', weight = 400, room = 0 } = {}) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  let shown = text;
  if (room) while (shown && ctx.measureText(shown).width > room) shown = shown.slice(0, -1);
  ctx.fillText(shown === text ? text : `${shown.slice(0, -1)}…`, x, y);
}
const count = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// The simulated microphone hears words that are typed, so the voice is made up: louder and quieter as syllables are.
const still = matchMedia('(prefers-reduced-motion: reduce)');
const wave = new Array(58).fill(0);
function hear() {
  const t = Date.now();
  if (view?.screen !== 'listening') return void wave.fill(0);
  wave.push(Math.max(0, Math.sin(t / 95) * 0.5 + 0.5) * (0.35 + 0.65 * Math.abs(Math.sin(t / 410))) * (0.7 + Math.random() * 0.3));
  wave.shift();
}
function battery(percent) {
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1;
  ctx.strokeRect(218.5, 5.5, 15, 8);
  ctx.fillStyle = '#fff';
  ctx.fillRect(234, 8, 2, 3);
  ctx.fillRect(220, 7, Math.max(1, (12 * percent) / 100), 5);
}

// The face with hands, as dial() in firmware/src/screen.cpp draws it.
function dial(ink) {
  const [cx, cy, r] = [62, 65, 35];
  const line = (turn, from, to, width, colour) => {
    const [x, y] = [Math.sin(turn * 2 * Math.PI), -Math.cos(turn * 2 * Math.PI)];
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + x * from, cy + y * from);
    ctx.lineTo(cx + x * to, cy + y * to);
    ctx.stroke();
  };
  ctx.strokeStyle = '#9a9a9a';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, 2 * Math.PI);
  ctx.stroke();
  for (let i = 0; i < 12; i++) line(i / 12, i % 3 ? r - 4 : r - 7, r - 2, 1, i % 3 ? '#9a9a9a' : ink);
  const [h, m] = view.hands;
  line(((h % 12) + m / 60) / 12, 0, 18, 3, ink);
  line(m / 60, 0, 28, 2, ink);
  ctx.fillStyle = '#ffb400';
  ctx.beginPath();
  ctx.arc(cx, cy, 2.5, 0, 2 * Math.PI);
  ctx.fill();
  put(view.date, 116, 42, { size: 14, colour: ink, room: 120 });
  put(view.alarm ? '' : view.small, 116, 62, { size: 14, colour: '#9a9a9a', room: 120 });
  const left = view.alarm ? view.small : view.timerEnd ? count(view.timerEnd - Date.now()) : view.stopwatch ? count(view.stopwatch.had + (view.stopwatch.from ? Date.now() - view.stopwatch.from : 0)) : '';
  put(left, 116, 82, { size: 14, colour: view.alarm ? '#ff5050' : '#ffb400', room: 120 });
  put(view.note, 120, 109, { size: 13, colour: '#ffb400', align: 'center', room: 232 });
}

// The chosen row moves along to its end when it is longer than its place, and begins again: roll() in firmware/lib/ui/src/ui/machine.cpp.
let rolling = { row: '', since: 0 };
function rolled(label, room, row) {
  if (rolling.row !== row) rolling = { row, since: Date.now() };
  if (still.matches) return label;
  ctx.font = `400 14px ${FONT}`;
  const chars = Array.from(label);
  let steps = 0;
  while (steps < chars.length && ctx.measureText(chars.slice(steps).join('')).width > room) steps++;
  const at = (Date.now() - rolling.since) % (1000 + steps * 220 + 1500);
  return chars.slice(at < 1000 ? 0 : Math.min(steps, Math.floor((at - 1000) / 220) + 1)).join('');
}

function draw() {
  if (!view) return;
  ctx.setTransform(4, 0, 0, 4, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 240, 135);
  ctx.fillStyle = COLOURS[view.bar] ?? COLOURS.navy;
  ctx.fillRect(0, 0, 240, 19);
  // The thin line under the title: the time a request has left, or how much of Claude's list is done.
  const share = view.left ? Math.max(0, (view.left.until - Date.now()) / (view.left.until - view.left.from)) : view.screen === 'clock' && view.timerEnd && view.timerMs ? Math.max(0, (view.timerEnd - Date.now()) / view.timerMs) : view.done;
  if (Number.isFinite(share)) {
    ctx.fillStyle = '#222';
    ctx.fillRect(0, 19, 240, 2);
    ctx.fillStyle = view.left ? '#fff' : view.screen === 'clock' ? '#ffb400' : '#2fae57';
    ctx.fillRect(0, 19, 240 * share, 2);
  }
  else if (view.elapsedFrom) {
    // Nobody knows how long it takes: a light that goes along shows that it is at work.
    ctx.fillStyle = '#222';
    ctx.fillRect(0, 19, 240, 2);
    ctx.fillStyle = '#2fae57';
    const at = still.matches ? 96 : ((Date.now() / 200) * 12) % 288 - 48;
    ctx.fillRect(at, 19, 48, 2);
  }
  const right = view.elapsedFrom ? count(Date.now() - view.elapsedFrom) : view.right;
  put(view.head, 4, 10, { size: 14, room: 180 });
  const power = /^(\d+)%$/.exec(right ?? '');
  put(power ? power[1] : right, power ? 214 : 236, 10, { size: 13, align: 'right' });
  if (power) battery(Number(power[1]));
  const ink = ['#fff', '#ffd090', '#a0ffa0'][view.ink] ?? '#fff';
  $('screen').style.filter = view.light < 4 ? `brightness(${[0.45, 0.6, 0.75, 0.9][view.light]})` : '';
  if (view.screen === 'clock' && view.face === 1) dial(ink);
  else if (view.screen === 'clock') {
    const busy = view.timerEnd || view.stopwatch || view.alarm;
    const large = view.face === 2 && !busy;
    put(view.big, 120, large ? 60 : 52, { size: large ? 66 : 40, align: 'center', weight: 700, colour: ink });
    if (view.timerEnd) put(count(view.timerEnd - Date.now()), 120, 82, { colour: '#ffb400', align: 'center' });
    else if (view.stopwatch && !view.alarm) put(count(view.stopwatch.had + (view.stopwatch.from ? Date.now() - view.stopwatch.from : 0)), 120, 82, { colour: '#ffb400', align: 'center' });
    else if (view.alarm) put(view.small, 120, 82, { colour: '#ff5050', align: 'center' });
    else if (view.face === 3 && view.next) put(view.next, 120, 82, { colour: ink, align: 'center', room: 232 });
    else if (!large) put(`${view.date}  ${view.small}`, 120, 82, { colour: '#9a9a9a', align: 'center', room: 232 });
    put(view.note, 120, 101, { size: 13, colour: '#ffb400', align: 'center', room: 232 });
  } else if (view.screen === 'big') put(view.big, 120, 66, { size: 26, align: 'center', colour: ink });
  else if (view.screen === 'listening') {
    ctx.fillStyle = ink;
    wave.forEach((level, i) => {
      const half = 1 + level * 32;
      ctx.fillRect(4 + i * 4, 64 - half, 3, half * 2);
    });
  } else if (view.rows) {
    // Where in a longer list this is.
    const [, at, of] = (/^(\d+)\/(\d+)$/.exec(right ?? '') ?? []).map(Number);
    if (of > view.rows.length) {
      const area = view.rows.length * 16;
      const tall = Math.max(10, (area * view.rows.length) / of);
      ctx.fillStyle = '#222';
      ctx.fillRect(238, 21, 2, area);
      ctx.fillStyle = '#9a9a9a';
      ctx.fillRect(238, 21 + ((area - tall) * (at - 1)) / (of - 1), 2, tall);
    }
    view.rows.forEach((r, i) => {
      const y = 29 + i * 16;
      if (r.on) {
        ctx.fillStyle = '#18306a';
        ctx.fillRect(0, y - 8, 237, 16);
      }
      if (r.mark) put('•', 3, y, { colour: '#ffb400' });
      ctx.font = `400 12px ${FONT}`;
      const room = 223 - (r.detail ? Math.min(88, ctx.measureText(r.detail).width) + 8 : 0);
      put(r.on ? rolled(r.label, room, `${view.head} ${right} ${r.label}`) : r.label, 11, y, { size: 14, colour: r.text ? '#ffb400' : ink, room });
      if (r.detail) put(r.detail, 234, y, { size: 12, colour: r.on ? ink : '#9a9a9a', align: 'right', room: 88 });
    });
  } else {
    if (view.large) view.lines.forEach((line, i) => put(line, 2, 33 + i * 24, { size: 21, room: 238, colour: ink }));
    else view.lines.forEach((line, i) => put(line, 2, 29 + i * 16, { size: 14, room: 238, colour: view.edit && line.startsWith('- ') ? '#ff7575' : view.edit && line.startsWith('+ ') ? '#7ce38b' : ink }));
    if (view.note && view.lines.length < 6) put(view.note, 2, 109, { size: 13, colour: '#ffb400', room: 236 });
  }
  put(view.foot, 120, 127, { size: 11, colour: '#9a9a9a', align: 'center', room: 238 });
}
let beat = 0;
setInterval(() => {
  hear();
  if (view?.screen === 'listening' || ++beat % 4 === 0) draw();
}, 50); // the clock, the time spent and the timer go on between two views

function show(v) {
  view = v;
  draw();
  const said = [v.head, v.big, ...v.lines, ...(v.rows ?? []).filter((r) => r.on || r.text).map((r) => r.label), v.foot].filter(Boolean).join('. ');
  $('screen').setAttribute('aria-label', said);
  if ($('spoken').textContent !== said) $('spoken').textContent = said;
  $('say').querySelector('button').disabled = v.screen === 'listening';
  if (!tour) $('now').textContent = w.now[v.now] ?? '';
}

// ---- its sounds

// The three sets of the watch, bell, wood and low, as firmware/src/audio.cpp has them: [Hz, ms], 0 Hz for a rest.
const NOTES = [
  [[], [[880, 90], [0, 40], [1175, 90], [1480, 130]], [[988, 80], [1319, 120]], [[440, 120], [0, 30], [330, 200]], [[1175, 60], [0, 60], [1175, 60]], [[1319, 40]], [[523, 120], [0, 60], [392, 180]]],
  [[], [[1047, 28], [0, 90], [1047, 28], [1397, 34]], [[784, 28], [1047, 34]], [[698, 34], [0, 70], [466, 60]], [[1047, 26], [0, 70], [1047, 26]], [[1397, 18]], [[587, 34], [0, 90], [440, 50]]],
  [[], [[392, 150], [0, 30], [523, 150], [587, 200]], [[440, 130], [587, 180]], [[349, 180], [0, 30], [262, 260]], [[523, 100], [0, 70], [523, 100]], [[587, 60]], [[392, 160], [0, 60], [294, 240]]],
];
const LOUD = [0, 0.06, 0.14]; // the setting "Sounds": off, soft, loud
let audio = null;
function chime(which) {
  const loud = LOUD[view?.sounds ?? 1];
  if (!$('sound').checked || !audio || !loud) return;
  let at = audio.currentTime;
  for (const [hz, ms] of NOTES[view?.tune ?? 0][which] ?? []) {
    const sec = ms / 1000;
    if (!hz) {
      at += sec;
      continue;
    }
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(loud, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + sec);
    osc.connect(gain).connect(audio.destination);
    osc.start(at);
    osc.stop(at + sec);
    at += sec;
  }
}
function speak({ text, language }) {
  if (!$('sound').checked || !('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = language === 'en' ? 'en-GB' : 'zh-CN';
  u.volume = volume;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}
const hush = () => 'speechSynthesis' in window && speechSynthesis.cancel();
addEventListener('pointerdown', () => (audio ??= new AudioContext()), { once: true }); // a browser makes no sound before a click

// ---- what the person does

function words(language) {
  w = WORDS[language] ?? WORDS.zh;
  document.documentElement.lang = language === 'en' ? 'en' : 'zh-CN';
  for (const e of document.querySelectorAll('[data-w]')) e.textContent = (inPage && w.inPage[e.dataset.w]) || w[e.dataset.w];
  $('front').textContent = w.front;
  $('tour').textContent = tour ? w.tourStop : w.tour;
  $('mic').textContent = w.mic;
  $('mic-said').textContent = w.micHow;
  $('side').textContent = w.side;
  $('tries').replaceChildren(...w.tries.flatMap(([title, rows]) => {
    const list = Object.assign(document.createElement('ul'), { className: 'cards' });
    list.append(...rows.map(([text, about]) => {
      const li = document.createElement('li');
      const button = Object.assign(document.createElement('button'), { type: 'button', className: 'quiet', textContent: text });
      button.append(Object.assign(document.createElement('small'), { textContent: about }));
      button.addEventListener('click', () => {
        endTour();
        void post('/say', { text });
      });
      li.append(button);
      return li;
    }));
    return [Object.assign(document.createElement('h3'), { textContent: title }), list];
  }));
}

// Down, then up before HOLD_MS: a short press. Still down after it: a hold.
function key(name) {
  const button = $(name);
  let timer = null;
  const down = () => {
    if (timer) return;
    endTour();
    button.classList.add('down');
    timer = setTimeout(() => {
      timer = 'held';
      void post('/key', { key: name, held: true });
    }, HOLD_MS);
  };
  const up = (counts) => {
    if (!timer) return;
    button.classList.remove('down');
    if (timer !== 'held') {
      clearTimeout(timer);
      if (counts) void post('/key', { key: name, held: false });
    }
    timer = null;
  };
  button.addEventListener('pointerdown', down);
  button.addEventListener('pointerup', () => up(true));
  button.addEventListener('pointerleave', () => up(false));
  button.addEventListener('pointercancel', () => up(false));
  button.addEventListener('contextmenu', (e) => e.preventDefault());
  button.addEventListener('keydown', (e) => (e.key === ' ' || e.key === 'Enter') && (e.preventDefault(), down()));
  button.addEventListener('keyup', (e) => (e.key === ' ' || e.key === 'Enter') && up(true));
  return { down, up };
}
const keys = { f: key('front'), s: key('side') };
const typing = (e) => e.target instanceof HTMLInputElement && e.target.type !== 'checkbox';
addEventListener('keydown', (e) => !typing(e) && !e.ctrlKey && !e.metaKey && !e.altKey && keys[e.key.toLowerCase()]?.down());
addEventListener('keyup', (e) => !typing(e) && keys[e.key.toLowerCase()]?.up(true));

// "Show me": it says a line and presses the keys by itself, with a word on each step. Whatever the person does ends it.
function endTour() {
  tour?.abort();
}
async function runTour(signal) {
  const pause = (ms) =>
    new Promise((resolve, reject) => {
      const t = setTimeout(resolve, ms);
      signal.addEventListener('abort', () => (clearTimeout(t), reject(signal.reason)), { once: true });
    });
  const tell = (step) => ($('now').textContent = w.steps[step]);
  const until = async (...states) => {
    for (let i = 0; i < 150; i++) {
      if (states.includes(view?.now)) return;
      await pause(100);
    }
    throw new Error('the scene did not come');
  };
  const press = async (key = 'front', held = false) => {
    $(key).classList.add('down');
    try {
      await pause(held ? HOLD_MS : 250);
      await post('/key', { key, held });
    } finally {
      $(key).classList.remove('down');
    }
  };
  tell('ask');
  await pause(1200);
  await post('/say', { text: w.tries[0][1][0][0] });
  await until('working');
  for (const step of ['allow', 'test']) {
    await until('approval', 'reply'); // a reply: the file was put right before
    if (view.now === 'reply') break;
    tell(step);
    await pause(3500);
    await press();
    await until('working', 'reply');
  }
  await until('reply');
  tell('done');
  await pause(5000);
  tell('next');
  await pause(1500);
  await post('/say', { text: w.scene.next });
  await until('menu');
  await pause(3000);
  // Down to the row that commits; when that was done before, the sentence for it does as well.
  for (let i = 0; i < 4 && view.rows?.some((r) => r.label === w.scene.commitRow) && !view.rows.some((r) => r.on && r.label === w.scene.commitRow); i++) {
    await press('side');
    await pause(600);
  }
  tell('commit');
  await pause(1500);
  if (view.rows?.some((r) => r.on && r.label === w.scene.commitRow)) await press();
  else {
    await press('side', true);
    await post('/say', { text: w.scene.commit });
  }
  await until('working');
  await until('approval', 'reply');
  if (view.now === 'approval') {
    await pause(2500);
    await press();
    await until('working', 'reply');
    await until('reply');
  }
  await pause(4000);
  tell('risky');
  await pause(1500);
  await post('/say', { text: w.scene.risky });
  await until('risky');
  tell('twice');
  await pause(3000);
  await press();
  await pause(900);
  await press();
  await until('reply');
  tell('end');
  await pause(4000);
}
$('tour').addEventListener('click', async () => {
  if (tour) return endTour();
  const mine = (tour = new AbortController());
  $('tour').textContent = w.tourStop;
  try {
    await runTour(mine.signal);
  } catch {
    // stopped, or a scene that did not come
  }
  tour = null;
  $('tour').textContent = w.tour;
  $('now').textContent = w.now[view?.now] ?? '';
  return undefined;
});

$('say').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('text').value.trim();
  if (!text) return;
  $('text').value = '';
  endTour();
  void post('/say', { text });
});
// The browser's own speech recognition, where it has one: the words go into the box as they are heard, and are said when the person is done.
const Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
$('mic-row').hidden = !Recognition;
let hearing = null;
$('mic').addEventListener('click', () => {
  if (hearing) return hearing.stop();
  endTour();
  hush();
  const r = (hearing = new Recognition());
  r.lang = document.documentElement.lang === 'en' ? 'en-US' : 'zh-CN';
  r.interimResults = true;
  let whole = '';
  r.onresult = (e) => {
    const heard = [...e.results];
    $('text').value = heard.map((x) => x[0].transcript).join('');
    whole = heard.filter((x) => x.isFinal).map((x) => x[0].transcript).join('');
  };
  r.onend = () => {
    hearing = null;
    const text = whole.trim().replace(/[。.]$/, '');
    $('mic').textContent = w.mic;
    $('mic-said').textContent = text ? w.micHow : w.micNo;
    $('text').value = '';
    if (text) void post('/say', { text });
  };
  $('mic').textContent = w.micOn;
  r.start();
  return undefined;
});
$('sound').addEventListener('change', () => $('sound').checked || hush());

words('zh');
const events = inPage?.events ?? new EventSource('/events');
const on = (name, fn) => events.addEventListener(name, (e) => fn(JSON.parse(e.data)));
on('about', ({ language, talkPage }) => {
  words(language);
  for (const a of document.querySelectorAll('a[data-zh]')) a.href = language === 'en' ? a.dataset.en : a.dataset.zh;
  if (talkPage) $('talk-page').href = talkPage;
  $('talk-page').hidden = !talkPage;
});
on('view', show);
on('chime', chime);
on('speak', speak);
on('hush', hush);
on('volume', (v) => (volume = v));
