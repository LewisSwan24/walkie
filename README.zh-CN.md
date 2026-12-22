<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/hero-zh-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/hero-zh-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/hero-zh-dark.webp"><img src=".github/images/hero-zh-light.webp" width="880" alt="Walkie。用手腕上的手表，和电脑上的 Claude Code 说话。按住 M5StickS3 上的按键说话，请求在真正的 Claude Code 会话里运行，简短的回答会念给你听，Claude 每次要用工具，都先在手表上等你同意或拒绝。按住正面键：说话，松开就发送。短按正面键：同意。短按侧面键：拒绝。"></picture>

<a href="https://github.com/LewisSwan24/walkie/wiki/Home-zh"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/images/btn-wiki-zh-dark.webp"><img src=".github/images/btn-wiki-zh-light.webp" height="44" alt="看 Wiki"></picture></a> <a href="README.md"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/images/btn-lang-zh-dark.webp"><img src=".github/images/btn-lang-zh-light.webp" height="44" alt="English"></picture></a>

<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/turn-zh-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/turn-zh-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/turn-zh-dark.webp"><img src=".github/images/turn-zh-light.webp" width="880" alt="一轮对话：按住正面键说话；识别出的文字在手表上显示一秒，按侧面键可以取消；Claude Code 在你选的项目里运行请求；手表念出一两句回答，完整的回答在电脑上看。语音先交给 OpenAI，失败时改用 Gemini。"></picture>

<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/commands-zh-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/commands-zh-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/commands-zh-dark.webp"><img src=".github/images/commands-zh-light.webp" width="880" alt="说给 Walkie 听的话。每句话都先分类，有六种不会交给 Claude：停下、继续、压缩、新会话、切换项目和查看状态。"></picture>

<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/parts-zh-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/parts-zh-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/parts-zh-dark.webp"><img src=".github/images/parts-zh-light.webp" width="880" alt="三个部分。M5StickS3 上的固件，装在第二个应用分区，第一个留给 On The Beat。电脑上的 Node 桥接程序，处理语音，每个项目跑一个 Claude Code 进程，并把待批准的操作排队。Fly.io 上的小型 Node 中转服务器，只转发加密帧，什么都不保存。"></picture>

<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/sealed-zh-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/sealed-zh-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/sealed-zh-dark.webp"><img src=".github/images/sealed-zh-light.webp" width="880" alt="加密连接。配对之后，除了 HELLO 和 PAIR，每一帧都用 AES-256-GCM 加密，密钥只有手表和这台电脑有。配对要在手表上按正面键确认。中转服务器打不开这些帧。没人回应的批准请求 55 秒后自动拒绝。"></picture>

## 运行

需要 Node 24、电脑上已登录的 Claude Code、一台 M5StickS3，以及 OpenAI 和 Gemini 的 API 密钥。先把 `bridge/projects.example.json` 复制成 `bridge/projects.json`，在里面列出你自己的项目（也可以用 `WALKIE_PROJECTS` 指向别处的文件），然后运行：

```bash
npm --prefix bridge install
node tools/flash.mjs
node bridge/bin/walkie.js
```

`flash.mjs` 编译固件，写进 S3 的第二个应用分区并从那里启动。桥接程序 `walkie.js` 会先在当前项目里启动 Claude Code，再等 S3 从 USB 连上来。按住正面键说话，松开就发送。在 Windows 上，`walkie.cmd` 会在 Windows Terminal 里打开桥接程序，程序停止后窗口也不关。

S3 上同时装着 On The Beat 的手环固件。On The Beat 占第一个分区（app0），Walkie 在第二个（app1），所以不要对 S3 运行这个固件的 `pio test`。`pio run -t upload` 会转给 `tools/flash.mjs`，`firmware/guard.py` 会拒绝 `-t erase` 和 `-t uploadfs`。凡是要动 S3 的操作，都用 `tools/flash.mjs` 和 `tools/boot.mjs`。

其余内容都在 Wiki 里（英文）：[需要准备什么](https://github.com/LewisSwan24/walkie/wiki/Setting-up)、[命令](https://github.com/LewisSwan24/walkie/wiki/Commands)、[配对](https://github.com/LewisSwan24/walkie/wiki/Pairing)，以及[离开数据线使用](https://github.com/LewisSwan24/walkie/wiki/Away-from-the-cable)。哪些已经在真机上验证过、哪些还没有，见 [`docs/STATUS.md`](docs/STATUS.md)（英文）。设计文档和实施计划在 `docs/superpowers/`。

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
| `tools/` | writing walkie into app1, choosing which app the S3 boots, and `gate-h.mjs`, the check of the screens and keys on the S3, and `gate-p5.mjs`, the check of pairing, the sealed link and ADPCM on it; `hw-usb.mjs` compares two builds on the S3 over USB, asking before each flash; `link-check.mjs` holds the two checks of the link that it adds |

</details>

## 许可证

MIT，见 [`LICENSE`](LICENSE)。

只有一个文件例外：`firmware/src/HWCDC.cpp` 改自 Espressif 的 Arduino core for ESP32 2.0.17 里的 `cores/esp32/HWCDC.cpp`。这个文件沿用 Espressif 的 Apache 2.0 许可证，全文见 [`LICENSES/Apache-2.0.txt`](LICENSES/Apache-2.0.txt)。改了哪些地方，写在文件开头。
