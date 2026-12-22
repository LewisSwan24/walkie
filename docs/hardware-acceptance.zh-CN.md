# 硬件验收：只剩要动手的部分

能自动跑的检查都交给了测试和脚本，这里只留下要你动手、看屏幕或者听声音的步骤。还没在 S3 上跑过的项目见 `docs/STATUS.md`。

- 第一部分只要 S3 和 USB 线，不花钱，主要由一个脚本完成。
- 第二部分仍走 USB，会调用语音 API 和真正的 `claude`，要花钱。
- 第三部分要一个已经部署的中继。**中继还没部署，这部分先不做。**

时间都是估计值，没有实测。命令在 PowerShell 里、仓库根目录下运行。

## 第一部分：USB，不花钱（约 1 小时）

### 1. 准备

1. 准备好公开仓和依赖：

   ```powershell
   git clone https://github.com/LewisSwan24/walkie.git walkie-hw
   ```

   ```powershell
   cd walkie-hw; npm --prefix bridge install
   ```

2. 确认 PlatformIO 装在 `%USERPROFILE%\.platformio`。
3. 用 USB 线接上 S3，关掉正在运行的 `walkie.js`。
4. 如果 S3 以前配对过，先运行 `node bridge/bin/walkie.js pair --forget`，在 S3 上按正面键确认。门 P5 只能在没有配对的 S3 上跑。

### 2. 跑脚本

```powershell
git fetch origin; node tools/hw-usb.mjs --test origin/fw/usb-tail-and-tw-font --gate-h --gate-p5
```

默认端口是 COM8，不同的话加 `--port COMx`。

脚本会先编译 main 和草稿 PR [#10](https://github.com/LewisSwan24/walkie/pull/10) 两个版本，再备份 S3 里现有的 walkie 固件和启动选择。然后依次刷入这两个版本，每个版本都跑自检、链路检查、20 次上行和繁体字截图。门 H 和门 P5 只在 main 上跑。on-the-beat 所在的 app0 不会被写入。

**要你做的：**

- 每次刷机前脚本会问一次，输入 `y` 才会刷。
- 跑门 P5 时，看 S3 屏幕的提示按两次键：先按侧面键，最后按正面键。每次最多等 35 秒。
- 打开脚本最后列出的两张截图。`tw-main.png` 里应该有方框，`tw-test.png` 里每个字都应该显示出来。
- 最后脚本会问留下 #10 还是恢复原来的固件。结果是 PASS、截图也没问题，就输入 `k` 留下；直接按回车会恢复原样。

**看结果：**

| 最后一行 | 意思 |
|---|---|
| `PASS` | 全部通过，上行失败的次数也说明 #10 的 USB 修复有效 |
| `INCONCLUSIVE` | 没有失败，但上行失败的次数太少，看不出修复有没有用。加上 `--rounds 100` 再跑一次 |
| `FAIL` | 有检查没通过，具体是哪一项写在 `summary.txt` 里 |

证据都在 `hw-results` 下以时间命名的文件夹里。中途断了也能恢复原来的固件：

```powershell
node tools/hw-usb.mjs restore <那个文件夹>
```

恢复的只有固件和启动选择。门 P5 会改动 S3 里存的配对信息，这部分不会还原。

## 第二部分：USB，调用真实 API（约 25 分钟，要花钱）

每一轮对话都会调用 OpenAI，失败时再调 Gemini，还会运行真正的 `claude`。按以前的记录，一个进程的第一轮大约 0.4 美元，后面每轮更少。

开始前确认三件事：

- `%APPDATA%\walkie\keys.env` 里有 `OPENAI_API_KEY` 和 `GEMINI_API_KEY`；
- `claude` 已经登录；
- `bridge/projects.json` 里填好了自己的项目，可以从 `projects.example.json` 复制。

### 3. 配对

```powershell
node bridge/bin/walkie.js pair
```

S3 弹出确认画面后按正面键。命令应该报告配对成功。

### 4. 一轮对话，带批准

```powershell
node bridge/bin/walkie.js
```

1. 按住说话键，说一个会让 Claude 写文件的请求，然后松开。
2. 出现批准请求后，按住正面键说一句拒绝的理由，再松开。
3. 再说一次同样的请求，这次短按正面键批准。

听一听回复念得清不清楚，看一看拒绝的理由有没有交给 Claude。记下控制台里的 `[heard]`、`[reply]` 行和费用。

### 5. 「接上电脑」和对话页

1. 在 Claude 桌面应用的 Code 标签里，对 `projects.json` 中的当前项目开一个对话。对话不要放在 git worktree 里。
2. 等它答完，对手表说「接上电脑」，再接着说一句话。
3. 打开 `http://127.0.0.1:8787/`，点「复制交接记录」，贴到文本文件里看看。

手表应该知道前面聊过什么，页面和复制出来的记录里应该有刚才那几句，Code 标签里原来的对话不应该多出内容。

## 第三部分：Wi-Fi 和中继（暂停，等中继部署）

是否部署由你决定，费用按 Fly.io 的价目。电脑这边的逻辑已经用本机中继测过，剩下的是真实的证书、无线信号和电池。

### 6. 设置

```powershell
node bridge/bin/walkie.js relay <中继的主机名>
```

```powershell
node bridge/bin/walkie.js wifi add <网络名>
```

密码由你自己输入。手机热点也一起加进去，第 8 步要用。然后运行 `node tools/gate-l.mjs`，它会核对中继的真实证书，应该以 0 退出。

### 7. 门 M：走 Wi-Fi，中途插拔（约 15 分钟，约 0.4 美元起）

1. 拔掉 USB 线，启动 `node bridge/bin/walkie.js`，做一轮带批准的对话。
2. 插上线再说一句，拔掉后再说一句。

三次都应该在同一个对话里。切换时正在进行的那一轮会被放弃，这是设计如此。记下控制台里的 `[S3] transport` 行。

### 8. 门 N：换网络，待机一小时（约 1 小时 15 分钟，约 0.4 美元）

1. 让 S3 连上手机热点，说一句话。
2. 放着不动 1 小时，桥接程序一直开着。

记下第一行和最后一行 `[S3] health battery`，两者之差就是一小时的耗电。

## 记录结果

| 步骤 | 结果 | 要记的内容 |
|---|---|---|
| 2 脚本 | | `summary.txt`，两张截图 |
| 3 配对 | | |
| 4 一轮对话 | | 声音是否清楚，费用 |
| 5 接上电脑和对话页 | | 有没有接上前面的内容 |
| 6 门 L（真实中继） | | 退出码 |
| 7 门 M | | `[S3] transport` 行 |
| 8 门 N | | 一小时前后的电量 |

## 原来的 15 步现在归谁

| 归类 | 原来的步骤 | 数量 |
|---|---|---|
| 已有测试覆盖 | 13 门 L（本机中继） | 1 |
| 这次在电脑上自动化 | 11 对话页（无界面 Chrome） | 1 |
| 接上 S3 后脚本自己跑 | 2 刷 main，3 基线，4 门 H，6 USB 修复，7 繁体字 | 5 |
| 需要人 | 1 准备，5 门 P5 的两次按键，8 配对，9 一轮对话，10 接上电脑，12 设置中继，14 门 M，15 门 N | 8 |

需要人的 8 步里，第 5、8、9、10、14 步的电脑端逻辑也有测试，用的是模拟的 S3。
