<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/hero-zh-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/hero-zh-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/hero-zh-dark.webp"><img src=".github/images/hero-zh-light.webp" width="880" alt="Walkie。用手腕上的手表，和电脑上的 Claude Code 说话。按住 M5StickS3 上的按键说话，请求在真正的 Claude Code 会话里运行，简短的回答会念给你听，Claude 每次要用工具，都先在手表上等你同意或拒绝。按住正面键：说话，松开就发送。短按正面键：同意。短按侧面键：拒绝。"></picture>

<a href="https://github.com/LewisSwan24/walkie/wiki/Home-zh"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/images/btn-wiki-zh-dark.webp"><img src=".github/images/btn-wiki-zh-light.webp" height="44" alt="看 Wiki"></picture></a> <a href="README.md"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/images/btn-lang-zh-dark.webp"><img src=".github/images/btn-lang-zh-light.webp" height="44" alt="English"></picture></a>

<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/turn-zh-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/turn-zh-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/turn-zh-dark.webp"><img src=".github/images/turn-zh-light.webp" width="880" alt="一轮对话：按住正面键说话；识别出的文字在手表上显示一秒，按侧面键可以取消；Claude Code 在你选的项目里运行请求；手表念出一两句回答，完整的回答在电脑上看。语音先交给 OpenAI，失败时改用 Gemini。"></picture>

<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/commands-zh-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/commands-zh-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/commands-zh-dark.webp"><img src=".github/images/commands-zh-light.webp" width="880" alt="说给 Walkie 听的话。每句话都先分类，有六种不会交给 Claude：停下、继续、压缩、新会话、切换项目和查看状态。"></picture>

<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/parts-zh-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/parts-zh-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/parts-zh-dark.webp"><img src=".github/images/parts-zh-light.webp" width="880" alt="三个部分。M5StickS3 上的固件，装在第二个应用分区，第一个留给 On The Beat。电脑上的 Node 桥接程序，处理语音，每个项目跑一个 Claude Code 进程，并把待批准的操作排队。Fly.io 上的小型 Node 中转服务器，只转发加密帧，什么都不保存。"></picture>

<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/sealed-zh-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/sealed-zh-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/sealed-zh-dark.webp"><img src=".github/images/sealed-zh-light.webp" width="880" alt="加密连接。配对之后，除了 HELLO 和 PAIR，每一帧都用 AES-256-GCM 加密，密钥只有手表和这台电脑有。配对要在手表上按正面键确认。中转服务器打不开这些帧。没人回应的批准请求 55 秒后自动拒绝。"></picture>

## 没有手表也能试

```bash
node bridge/bin/walkie.js demo
```

浏览器里会打开一只模拟的手表。电脑上运行的程序是真的，手表画在页面上，Claude 是写好的几段，所以只要有 Node 24 或更新的版本，不用安装别的，也不需要 S3、密钥和 Claude 账号。按 Ctrl+C 结束，用到的临时文件会一起删掉。

## 运行

需要 Node 24、电脑上已登录的 Claude Code、一台 M5StickS3、用来编译固件的 PlatformIO，以及 OpenAI 或 Gemini 的 API 密钥（两个都有的话，一个出问题会换另一个）。然后运行：

```bash
npm --prefix bridge install
node tools/flash.mjs
node bridge/bin/walkie.js setup
node bridge/bin/walkie.js
```

`flash.mjs` 编译固件，写进 S3 的第二个应用分区并从那里启动。刚买来的 S3 要[先多做一步](docs/troubleshooting.zh-CN.md)。`setup` 会一步一步问密钥、项目和配对。桥接程序 `walkie.js` 会先在当前项目里启动 Claude Code，再等 S3 从 USB 连上来。按住正面键说话，松开就发送。在 `bridge` 里运行 `npm link` 之后，直接写 `walkie` 就行。在 Windows 上，`walkie.cmd` 会在 Windows Terminal 里打开桥接程序，程序停止后窗口也不关。

S3 上同时装着 On The Beat 的手环固件。On The Beat 占第一个分区（app0），Walkie 在第二个（app1），所以不要对 S3 运行这个固件的 `pio test`。`pio run -t upload` 会转给 `tools/flash.mjs`，`firmware/guard.py` 会拒绝 `-t erase` 和 `-t uploadfs`。凡是要动 S3 的操作，都用 `tools/flash.mjs` 和 `tools/boot.mjs`。

其余内容都在 Wiki 里（英文）：[需要准备什么](https://github.com/LewisSwan24/walkie/wiki/Setting-up)、[命令](https://github.com/LewisSwan24/walkie/wiki/Commands)、[配对](https://github.com/LewisSwan24/walkie/wiki/Pairing)，以及[离开数据线使用](https://github.com/LewisSwan24/walkie/wiki/Away-from-the-cable)。哪些已经在真机上验证过、哪些还没有，见 [`docs/STATUS.md`](docs/STATUS.md)（英文）。设计文档和实施计划在 `docs/superpowers/`。

## 除了说一句、答一句

在时钟画面按一下侧面键会打开菜单：项目、常用短语、最近的回答、当前对话、代码、今天，还有手表和电脑。侧面键往下移，正面键选中，长按侧面键返回。

- **几个项目同时做。** 切走以后，原来的项目会继续做，做完了手表响一声，时钟下面也会显示一行提示。最多同时跑几个，由 `bridge/config.json` 的 `claude.maxSessions` 决定，默认 3 个。
- **历史记录。** 说过的话和 Claude 的回答在电脑上保存 30 天，可以在页面上搜索，也可以在手表上重新看。
- **用手机看。** 页面上有个开关，打开后，同一个网络里的手机能用带密钥的链接看对话。手机不能回答批准请求，能不能打字要另外打开。
- **审批规则。** 用 `walkie rules` 按工具、命令和文件夹写好固定的回答。没有规则时，所有请求都在手表上问你，只有你自己的 Claude Code 允许列表里的普通命令例外。自动允许的规则默认关着。
- **电脑上的 Claude Code。** 运行 `walkie hooks install` 之后，你离开电脑时，桌面应用或终端里的会话做完了，手表会告诉你。加上 `--approvals`，还能在手表上回答那边的批准请求。
- **撤回改动。** 能看到上一个回答改了什么，在手腕上就能撤掉。
- **改之前存档，提交前看一眼。** 说「存个档」，改坏了能让所有文件一起回来。Claude 要提交时，walkie 先找密钥和没解决的冲突，找到了请求就变红，就算有自动允许的规则也会问你。
- **不用问 Claude 的事。** 「在代码里找 login」「有哪些 TODO」「在哪个分支」「PR 怎么样了」「3000 端口被谁占了」「你删了什么吗」「站会说什么」，这些 walkie 自己就能答。说「项目体检」，它会把整个项目看一遍。
- **写代码的时候。** VS Code 扩展可以把选中的代码或者报错交给 Claude，手腕上有请求在等也会显示。回答里提到的文件能在页面上点开，再从页面打开到编辑器里。
- **测试和下一步。** 问一句就知道测试过没过，也可以让 Claude 每次改完都跑一遍；做完以后，从一个短列表里选提交或推送。说「接下来做什么」，剩下的事会按先后排好。每一步照样要你同意。
- **一天里的其他事。** 会重复的提醒、记事、今天有什么、GitHub 的检查结果，还有写成 Markdown 的一周报告。
- **电脑不在的时候。** 说「我要出门了」，会告诉你在外面连不连得上，也可以让电脑一直醒着等你回来。手表上还能看 Claude 最近的回答，到点提醒会自己响，能倒计时、开秒表，也能先录一段话留着。手表连不上又有事在等你的时候，电脑可以往手机发一行消息。
- **说过的话先留着。** 话说到一半断了连接，或者连不上语音识别，录音会先留着，之后由你决定要不要发给 Claude。电脑重启打断的事，下次打开会告诉你。问一句「我错过了什么」，等着你的事都会列出来。
- **不用背说明书。** 说「我能说什么」，手表就按主题把能说的都列出来；页面、使用说明和 `walkie sentences` 用的是同一份分法。列表里的每一行都能直接说出来选，页面上按 Ctrl+K 什么都能找到。
- **给它看。** 说「看一下屏幕，这个报错是什么意思」，在手表上同意后，会发一张屏幕截图过去。
- **中文或英文。** 在手表或页面上都能换。

按键、能说的话、页面和命令都写在[使用说明](docs/guide.zh-CN.md)里。想读代码可以看[结构说明](docs/architecture.md)（英文）。想把命令拼起来用，看[用法小抄](docs/recipes.zh-CN.md)。出了问题先看[遇到问题时](docs/troubleshooting.zh-CN.md)。第一次用可以运行 `walkie setup`，要准备的东西会一项一项问你。`walkie doctor` 会检查还缺什么。

## 接上电脑上的对话

在手表上说「接上电脑」（或「接着电脑上的对话」），就能接着 Claude 桌面应用 Code 标签页里当前项目最新的那段对话往下聊。手表用的是一份副本（`--fork-session`），Code 标签页自己的会话不会被改动。那段对话还在回答时，手表会拒绝接上；在 git worktree 里运行的 Code 标签页会话也找不到。

桥接程序运行期间，`http://127.0.0.1:8787/` 会实时显示手表上的对话（控制台会打印实际地址；在 `bridge/config.json` 里写 `"web": { "port": 9000 }` 可以换端口）。回到电脑前，在这个页面上按「复制交接记录」，再粘贴到 Code 标签页的会话里。记录里有接上之后在手表上说过的话，以及 Claude 改过的文件。

## 代码放在哪里

<details>
<summary><b>各个文件夹（英文）</b></summary>
<br>

| Folder | What it holds |
|---|---|
| `protocol/` | the USB wire format (`frames.md`), its Python reference and the shared test vectors |
| `firmware/` | the S3 firmware (PlatformIO). `lib/proto` (frames and payloads) and `lib/ui` (key gestures, key scripts, text paging, the state machine) are portable C++ that `host/run.mjs` also builds and tests on the PC; `src/` holds what needs the hardware: the USB link, audio, the screen |
| `bridge/` | the PC side (Node 24): `src/link` is the USB link; `src/speech` talks to OpenAI and Gemini; `src/intent` and `src/config` decide what was said and read the settings; `src/claude` runs Claude Code, one process per project, resumed, stopped and switched, and `src/perm` is the permission endpoint it asks and the queue of approvals waiting for the wrist; `src/turn` takes a recording through speech and Claude and back (approvals, replies, the take that is a reason for a deny), `src/handoff` finds the Code tab's newest conversation and writes the handoff transcript, `src/web` is the live page of the watch's conversation, `src/ui` decides what the S3 shows, `src/console.js` is the log and `src/main.js` wires it all together; `bin/walkie.js` is the bridge itself, `bin/walkie-dev.js` and `src/dev` are developer commands |
| `editors/vscode/` | the extension for VS Code, plain JavaScript with nothing to build |
| `site/` | the demo that runs in a browser alone |
| `tools/` | writing walkie into app1, choosing which app the S3 boots, and `gate-h.mjs`, the check of the screens and keys on the S3, and `gate-p5.mjs`, the check of pairing, the sealed link and ADPCM on it; `hw-usb.mjs` compares two builds on the S3 over USB, asking before each flash |

</details>

## 许可证

MIT，见 [`LICENSE`](LICENSE)。
