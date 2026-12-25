// The whole help of `walkie`: how each command is written, and what it does in both languages. usage.js cuts the part of one command out of it,
// which is why a name stands after two spaces and what goes on about it after ten or more.
import { pick } from '../i18n.js';

const LINES = `usage: node bridge/bin/walkie.js [--port COMx] [--command json] [--clean-env] [--inject file.wav] [--codec pcm|adpcm]
       node bridge/bin/walkie.js pair [--forget] [--port COMx]
       node bridge/bin/walkie.js relay [<host> | --forget | --room] [--pc-only] [--port COMx]
       node bridge/bin/walkie.js wifi add <ssid> | list | remove <ssid> [--port COMx]
       node bridge/bin/walkie.js lost | unlock [--port COMx]
       node bridge/bin/walkie.js setup | doctor | update | autostart [on | off]
       node bridge/bin/walkie.js projects [add <folder> [--name x] [--alias a,b] | remove <name>]
       node bridge/bin/walkie.js history [words] [--project x] [--kind reply] [--days 7] [--last 20] [--starred] [--save file.md] [--follow]
       node bridge/bin/walkie.js demo [--lang en] [--no-open]
       node bridge/bin/walkie.js status [--live | --json | --short] | export <project> [file]
       node bridge/bin/walkie.js report [--days N] [--project name] [--save file]
       node bridge/bin/walkie.js standup
       node bridge/bin/walkie.js branch [--files] [--json]
       node bridge/bin/walkie.js checkup [--staged] [--json]
       node bridge/bin/walkie.js log [--last N] [--follow]
       node bridge/bin/walkie.js sentences [words]
       node bridge/bin/walkie.js find <words> [--project x]
       node bridge/bin/walkie.js completion powershell | bash | zsh
       node bridge/bin/walkie.js help [command | --all]
       node bridge/bin/walkie.js open
       node bridge/bin/walkie.js checkpoint [name]
       node bridge/bin/walkie.js run [--ask] <command> ...
       node bridge/bin/walkie.js config [--all] | config get <name> | config set <name> <value> | config unset <name>
       node bridge/bin/walkie.js backup <file> | restore <file>
       node bridge/bin/walkie.js hooks [install [--approvals] | remove] | notify "text" [--project x]
       node bridge/bin/walkie.js mcp   (for another agent to run: it can say or ask something on the wrist)
       node bridge/bin/walkie.js ask "Deploy now?" yes no [--wait 60]
       node bridge/bin/walkie.js send "text" [--project x] [--file shot.png] [--wait]   (takes piped input too) | here
       node bridge/bin/walkie.js rules [allow | deny <tool> [command] ... | remove <number> | on | off]`;

const ABOUT_ZH = `  运行 walkie，按 Ctrl+C 结束。用 USB 连手表，在 bridge/projects.json 里的项目中运行 Claude Code，语音的 key 在
  %APPDATA%\\walkie\\keys.env 里。没插线就等着，插上会自己连。配对过又设了中继（walkie relay）的话，没插线时走中继。
  --port COMx       手表的串口（不写就找 USB 编号是 303A:1001 的那个）
  --command json    换一个程序来代替 claude，写成 JSON 数组：'["node","fake-claude.js"]'
  --clean-env       不把 CLAUDE* 和 ANTHROPIC* 环境变量传给 claude。在 Claude 应用自己的终端里运行时要加上，
                    不然里面的 claude 会连到应用，用不上你的登录
  --codec adpcm     来回的声音都压缩成 ADPCM（平时是 pcm，插线时带宽够用）
  pair              插着线，给手表一把新的配对密钥。在手表上按正面键同意，按侧键拒绝。
                    密钥存在 %APPDATA%\\walkie\\pair.key，之后和手表的连接都加密。
                    pair --forget 让手表忘掉密钥，这台电脑也删掉自己的那份。
  relay             看这台电脑用的中继。relay <host> 设一个，比如 walkie-relay.fly.dev。relay --forget 清掉。
                    配对过的话会先告诉手表（走线或者正在用的中继），手表记住了才改这台电脑。--pc-only 只改这台电脑。
                    --room 显示要填进你自己中继的 ROOMS 的内容，别人就用不了。
                    没有配对就不会用中继，加了 --port 也不会用。
  wifi              手表记住的 Wi-Fi，存在手表上，最多 4 个，按加入的先后来试。add 会问密码，输入时不显示，
                    也不能写在命令里。list 只列名字和中继，不显示密码。
                    要先配对，手表要插着线或者连着中继。先关掉 walkie，线和中继都被占着。
  lost              手表丢了用这个。连得上就清掉手表里的密钥、Wi-Fi 密码、中继和设置，连不上也会让这台电脑忘掉密钥。
                    动手之前要你输入一个词。先关掉 walkie。
  unlock            忘了按键锁的按法时，打开手表的锁，并且把锁关掉。先关掉 walkie。
  setup             第一次使用，一次问一件事：语言、语音的 key、项目、配对
  doctor            检查 walkie 需要的东西，告诉你缺什么、怎么补
  update            看这个分支有什么新的，你同意了再更新
  autostart         登录电脑时自动打开 walkie，靠你自己账号里的一个小文件
  projects          可以切换的项目。--alias 是你平时的叫法
  history           说过的话和回答，最新的在最后。--save 把找到的都存成 Markdown，
                    --follow 一直开着，说一句显示一句
  demo              浏览器里的模拟手表，Claude 是写好的几段。不需要硬件和密钥
  status            正在运行的 walkie 在做什么，一个项目一行
  export            把一个项目的对话存成 Markdown 文件
  find              在 Claude Code 给你的项目保存的对话里找，并告诉你怎么接着聊
  branch            这个分支比主分支多了什么，合并会不会冲突，有什么做到一半
  checkup           检查当前文件夹：密钥、分支、环境变量和没收尾的事。--staged 给 Git 钩子用
  sentences         能对手表说的话，加上词就只列有关的
  log               什么时候连上、哪里出错。没开窗口时的也有
  report            最近几天的提交、回答和用时，--save 存成文件
  standup           上个工作日到现在提交了什么，还有什么没收尾
  open              在浏览器里打开正在运行的 walkie 的页面
  checkpoint        记住这个项目所有文件现在的样子，以后可以在手表或页面上回来
  run               在这里运行一条命令，结束了告诉手表。加 --ask 的话，失败时可以在手表上交给 Claude
  config            页面上没有开关的设置。config 列出你改过的，--all 列出全部，config set claude.maxSessions 4 改一个
  backup, restore   把项目、规则、常用回复、提醒和设置放进一个文件。不含密钥、配对和说过的话
  completion        打印一段脚本，放进终端的配置文件，就能按 Tab 补全这些命令
  hooks             install 让电脑上的 Claude Code（桌面应用、终端）在你离开后，做完了告诉手表。
                    加 --approvals 的话，它们要批准的也能在手表上回答。会写入 ~/.claude/settings.json。
  ask               在手表上问一个问题，打印选了什么。没人回答时退出码是 1
  send              从终端交给 Claude 一件事，--file 附上图片或文件，--wait 等到回答再打印出来
  here              让手表切到当前文件夹的项目
  mcp               给别的智能体用，可以在手表上说一句话、问一个问题
  notify            让手表说一句话，可以用在脚本里，或者编译完的时候
  rules             对请求的固定回答。没有规则时，Claude 的每个请求都会在手表上问。拒绝的规则一直有效。
                    允许的规则要先运行 rules on，而且带特殊符号的命令和 walkie 自己的设置永远不会自动允许。例子：
                    rules allow Bash "npm test" | rules allow Edit --folder C:\\code\\site --for 2h | rules deny Bash "git push"
  --inject wav      手表连上以后，把这段 16 kHz 的录音当成对它说的话，等整个过程走完（识别、Claude、读出回答）
                    就结束。会用到语音服务和真的 claude。Claude 回答了，或者那句话是给 walkie 的，退出码就是 0。`;

const ABOUT_EN = `  Runs the bridge until Ctrl+C: the S3 on USB, Claude Code in the projects of bridge/projects.json, and the speech providers
  whose keys are in %APPDATA%\\walkie\\keys.env. With no S3 plugged in it waits and connects when one appears; with a pairing key and a
  relay set (walkie relay), it goes by the relay while there is no cable.
  --port COMx       the S3's serial port (default: the one with USB id 303A:1001)
  --command json    the program and its leading arguments as a JSON array, for a stand-in for claude: '["node","fake-claude.js"]'
  --clean-env       claude is given the environment without CLAUDE* and ANTHROPIC* variables; needed inside the Claude app's
                    own shell, whose variables point a nested claude at the app instead of at the login
  --codec adpcm     send replies as ADPCM and ask the S3 for ADPCM takes (default pcm: over the cable there is bandwidth to spare)
  pair              put a new pairing key on the S3 over the cable. Press the front key on the S3 to accept (the side key refuses).
                    The key is kept in %APPDATA%\\walkie\\pair.key and the bridge then talks to the S3 only in sealed frames.
                    pair --forget makes the S3 forget its key and this PC delete its own.
  relay             show the relay host of this PC; relay <host> sets it (a name such as walkie-relay.fly.dev); relay --forget clears it.
                    With a pairing key it tells the S3 first (over the cable, or over the relay it is on now) and changes this PC only once the
                    S3 has it; --pc-only changes this PC alone.
                    --room shows what to give a relay of your own as ROOMS, so that it serves nobody else.
                    The relay is used only with a pairing key, which names the room, and never with --port.
  wifi              the S3's Wi-Fi networks, kept on the S3 (at most 4, tried in the order they were added). add asks for the password
                    at the prompt, typing hidden, never on the command line; list shows the names and the relay, never a password.
                    Needs a pairing key, and the S3 on the cable or on the relay. Stop walkie first: it holds the cable and the relay.
  lost              for a walkie that is gone: erases the key, Wi-Fi passwords, relay and settings on it when it can be reached, and this PC
                    forgets its key in any case. Asks you to type a word first. Stop walkie first.
  unlock            opens the S3's key lock and switches it off, when the pattern is forgotten. Stop walkie first.
  setup             the first start, asked one thing at a time: language, speech keys, projects, pairing
  doctor            looks at everything walkie needs and says what to do about what is missing
  update            shows what is new in this checkout's branch, and brings it here after your yes
  autostart         open walkie when you log in, by one small file of your own
  projects          the projects to switch between; --alias is what they are called when spoken
  history           what was said and answered, the newest last; --save writes all that fits as Markdown,
                    --follow goes on showing it as it is said
  demo              walkie with a simulated watch in the browser and a written Claude: no hardware, no keys
  status            what the running bridge is doing, project by project
  export            walkie's conversation in a project, as a Markdown file
  find              words in the conversations Claude Code keeps for your projects, and how to go on with one
  branch            what this branch has over the main one, what would clash, and what was left half done
  checkup           keys, branches, variables and loose ends of the folder you are in; --staged for a Git hook
  sentences         what you can say to the watch, or only what has to do with some words
  log               what connected and what failed, also when walkie was opened without a window
  report            the commits, answers and time of the last days; --save puts it in a file
  standup           what you committed since the last working day, and what is still open
  open              the page of the walkie that runs, in your browser
  checkpoint        keeps how all files of this project are now, to go back to from the watch or the page
  run               runs a command here and tells the wrist when it is over; with --ask a failure can be handed to Claude from the watch
  config            settings that have no switch on the page: config lists what you changed, --all lists every one, config set claude.maxSessions 4
  backup, restore   projects, rules, phrases, reminders and choices in one file; no keys, no pairing, nothing that was said
  completion        prints a script for your shell's profile that has Tab complete these commands
  hooks             install lets Claude Code sessions at this PC (the desktop app, a terminal) tell the wrist when they are done, once
                    you have left the PC; with --approvals the wrist can answer what they ask, too. It writes ~/.claude/settings.json.
  ask               ask on the wrist and print what was chosen; exit code 1 when nobody answers
  send              gives Claude something to do from the terminal; --file adds a picture or a file, --wait prints the answer
  here              the watch goes to the project of the folder you are in
  mcp               for another agent: it can tell something or ask a question on the wrist
  notify            say a text on the wrist, from a script or at the end of a build
  rules             standing answers to tool calls. Without one everything Claude asks about is asked on the wrist. deny rules always count;
                    allow rules count after rules on, and never for a command with shell characters or for walkie's own settings. Examples:
                    rules allow Bash "npm test" | rules allow Edit --folder C:\\code\\site --for 2h | rules deny Bash "git push"
  --inject wav      once the S3 is up, feed this 16 kHz recording to it as its microphone, as if the front key were held while
                    it was said, wait for the whole turn (speech, Claude, the reply spoken) and stop. Calls the speech APIs
                    and runs the real claude. Exit code 0 when Claude replied or the words were a command for walkie.`;

// The forms of the commands, the same in both languages but for a few words around them.
export const how = () => pick(LINES.replace('usage: ', '用法：').replaceAll('(takes piped input too)', '（也能接管道输入）').replace('(for another agent to run: it can say or ask something on the wrist)', '（给别的智能体运行：能在手表上说话或提问）'), LINES);
export const usage = () => `${how()}\n${pick(ABOUT_ZH, ABOUT_EN)}`;
