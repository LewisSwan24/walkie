# 硬件验收：一次坐下来做完

这份清单把 Walkie 还没在 S3 上跑过的检查排成一次完成的顺序。`docs/STATUS.md` 列出了这些检查：门 P5、L、M、N，手表上的「接上电脑」，对话页，还有私有工作仓里的两个固件修复。修复已经放进草稿 PR [#10](https://github.com/LewisSwan24/walkie/pull/10)。

顺序按需要的东西排：

- 第一部分只要 S3 和 USB 线，不调用任何付费 API。
- 第二部分仍走 USB，但会调用语音 API 和真正的 `claude`。
- 第三部分要 Wi-Fi 和一个已经部署的中继。

每一步写了命令、预期结果、要记下什么、大概多久，以及花不花钱。时间是估计值，没有实测。命令都在 PowerShell 里、仓库根目录下运行。

全部做完大约要 3 小时，其中门 N 的待机占 1 小时。

## 开始前

- **端口：** 同一时间只能有一个程序占用 S3 的串口。跑 `walkie-dev`、门 H 或门 P5 之前，先关掉 `walkie.js`。
- **端口号：** 命令默认用 COM8。端口不同就加 `--port COMx`，或者设环境变量 `WALKIE_PORT`。
- **不影响 on-the-beat：** `tools/flash.mjs` 只写 app1，不碰 app0 里的 on-the-beat。

## 第一部分：只要 S3 和 USB，不花钱

### 1. 准备（约 15 分钟，免费）

1. 克隆公开仓并装好依赖：

   ```powershell
   git clone https://github.com/LewisSwan24/walkie.git walkie-hw
   ```

   ```powershell
   cd walkie-hw; npm --prefix bridge install
   ```

2. 把 `bridge/projects.example.json` 复制成 `bridge/projects.json`，填上自己的项目。也可以用 `WALKIE_PROJECTS` 指向别处的项目文件。
3. 确认 PlatformIO 的 `pio` 在 `%USERPROFILE%\.platformio\penv\Scripts` 里。
4. 第二部分要用到两样东西，现在可以先备好：
   - `%APPDATA%\walkie\keys.env` 里有 `OPENAI_API_KEY` 和 `GEMINI_API_KEY`；
   - `claude` 在 PATH 里，并且已经登录。

**记录：** 用的是哪个提交（`git rev-parse HEAD`），S3 在哪个 COM 口。

### 2. 刷 main 版固件，作为对照（约 5 分钟，免费）

```powershell
node tools/flash.mjs
```

**预期：** 命令以 0 退出，S3 重启进 walkie。文档里没有写明这时的画面，请记下看到的样子。

**记录：** 编译输出里 Flash 和 RAM 占用的那两行。第 6 步要拿来对比。

### 3. 链路基线和繁体字对照（约 10 分钟，免费）

自检：

```powershell
node bridge/bin/walkie-dev.js selftest
```

- **预期：** 打印 `selftest ok`。

链路全套检查：

```powershell
node bridge/bin/walkie-dev.js loopback all
```

- **预期：** 打印 PASS。`up` 一行写着 `identical`，`down` 一行写着 `CRC matches`。

上行连跑 20 次。每次都会重新打开端口，正好覆盖"刚打开端口就丢帧尾"那种情况：

```powershell
1..20 | ForEach-Object { node bridge/bin/walkie-dev.js loopback up }
```

- **记录：** 20 次里几次 FAIL 或 `DIFFERENT`。这是修复前的数字。

繁体字对照，截一张图存下来：

```powershell
node bridge/bin/walkie-dev.js ui reply 這是繁體中文：開關、語音、電腦 --snap tw-main.png
```

- **预期：** main 版字库只有简体，所以 `這`、`體`、`開`、`關`、`語`、`電`、`腦` 应该显示成方框。
- **记录：** 截图 `tw-main.png`。

### 4. 门 H，可选（约 10 分钟，免费）

门 H 检查屏幕和按键。整个过程不用碰 S3，也不调用 API。最后一个场景会打开再关上固件开关；如果中途断在开关画面，按一下正面键就能让 S3 重启。

```powershell
node tools/gate-h.mjs
```

- **预期：** 以 0 退出。
- **记录：** 退出码。失败时记下失败的场景名。

### 5. 门 P5：配对、加密链路、ADPCM（约 10 分钟，免费）

门 P5 会用一把临时的 TEST 密钥配对，不碰 `pair.key`。S3 已经存着密钥时，门 P5 会拒绝开始；那就先运行 `node bridge/bin/walkie.js pair --forget`，在 S3 上按正面键确认，再跑门 P5。门 P5 会写 S3 的 NVS。

```powershell
node tools/gate-p5.mjs
```

- **需要你按两次键**，每次最多等 35 秒：
  - 在"再次配对"那一场按侧面键；
  - 最后 S3 忘掉临时密钥时按正面键。
- **预期：** 以 0 退出。场景依次是：芯片自检、用 TEST 密钥配对、加密链路、拒绝明文帧和错误密钥、拒绝重复配对、一段 ADPCM 录音。
- **记录：** 退出码，失败的场景名。

### 6. 刷 #10 的固件，检查 USB 帧尾修复（约 15 分钟，免费）

```powershell
git fetch origin pull/10/head:fw-pr10; git switch fw-pr10
```

```powershell
node tools/flash.mjs
```

**记录：** 编译输出里的 Flash 和 RAM 占用。繁体字库会让固件变大，私有仓里量过：从 app 分区的 43.8% 涨到 61.6%。

重复第 3 步的检查：

```powershell
node bridge/bin/walkie-dev.js loopback all
```

```powershell
1..20 | ForEach-Object { node bridge/bin/walkie-dev.js loopback up }
```

- **预期：** 都是 PASS，20 次上行里没有 FAIL。
- **记录：** 20 次里几次 FAIL，和第 3 步的数字放在一起比较。

另外，从 S3 到电脑本来就有大约千分之一的 1 KB 帧会坏，原因还没找到，见 `docs/STATUS.md`。所以偶尔一次失败不一定是这个修复的问题，请把失败那一行完整记下来。

### 7. 繁体字修复（约 5 分钟，免费）

```powershell
node bridge/bin/walkie-dev.js ui reply 這是繁體中文：開關、語音、電腦 --snap tw-pr10.png
```

- **预期：** 每个字都显示出来，没有方框。
- **记录：** 截图 `tw-pr10.png`，和第 3 步的 `tw-main.png` 一起保存。

第 6 步或第 7 步不通过的话，先切回 main（`git switch main`），重新刷固件，再做后面的步骤；失败的结果记在 #10 里。

## 第二部分：USB，调用真实 API（要花钱）

从这里开始，每一轮对话都会调用 OpenAI，失败时再调 Gemini，还会运行真正的 `claude`。按私有仓的记录，一个进程的第一轮大约 0.4 美元，后面每轮更少。

### 8. 配对（约 3 分钟，免费）

```powershell
node bridge/bin/walkie.js pair
```

- **预期：** S3 弹出确认画面，按正面键接受（按侧面键或等 30 秒就是拒绝）。S3 回了 OK，密钥才写进 `%APPDATA%\walkie\pair.key`。
- **记录：** S3 是否显示了确认画面，命令的最后一行。

### 9. 一轮完整对话，带一次批准（约 5 分钟，约 0.4 美元起）

```powershell
node bridge/bin/walkie.js
```

1. 按住说话键，说一个会让 Claude 写文件的请求，然后松开。
2. S3 上出现批准请求后，按住正面键说一句拒绝的理由，再松开。短按侧面键是直接拒绝，短按正面键是批准。
3. 再来一轮，这次短按正面键批准。

**预期：**

- 屏幕依次是听写、确认、工作中、回复；
- 回复会念出来；
- 拒绝的理由交给了 Claude，没有被当成一个新请求。

**记录：** 控制台里的 `[heard]` 和 `[reply]` 行，每轮的费用。

### 10. 手表上的「接上电脑」（约 10 分钟，约 0.4 美元起）

1. 先在 Claude 桌面应用的 Code 标签里，对 `projects.json` 中当前那个项目开一个对话。这个对话不能在 git worktree 里，否则手表找不到。
2. 等那个对话答完，再对手表说「接上电脑」。
3. 接上以后，再说一句话。

**预期：**

- 手表接着那个对话往下说；
- 用的是一份副本（`--fork-session`），Code 标签里原来的会话不会被写入；
- 如果那个对话还在回答，手表会拒绝接上。

**记录：** 接上之后的第一句回复是否知道之前聊过什么。回到 Code 标签，确认原来的会话没有多出内容。

### 11. 对话页（约 5 分钟，免费，用的是第 10 步那一轮）

1. 桥接程序运行时，打开控制台打印的地址，默认是 `http://127.0.0.1:8787/`。
2. 看页面上是否显示第 10 步接上的对话。
3. 点「复制交接记录」，贴到一个文本文件里看看内容。

**预期：** 页面显示这段对话，复制出来的记录可以贴回 Code 标签。

**记录：** 页面地址，页面上看到了什么，复制出的记录前几行。

## 第三部分：Wi-Fi 和中继

这部分要一个已经部署好的中继。部署在 Fly.io 上，费用按 Fly.io 的价目，仓库里没有记录金额。是否部署、何时部署由你决定。门 M 和门 N 的每一轮对话照样调用第二部分的那些 API。

### 12. 设置中继和 Wi-Fi（约 5 分钟，免费）

```powershell
node bridge/bin/walkie.js relay <中继的主机名>
```

```powershell
node bridge/bin/walkie.js wifi add <网络名>
```

- `relay` 会把主机名存进 `%APPDATA%\walkie\relay.txt`，也存到 S3 上。
- `wifi add` 会让你输入两次密码；S3 最多存 4 个网络。

```powershell
node bridge/bin/walkie.js wifi list
```

- **预期：** 列出网络名和中继主机，不显示密码。
- **记录：** 列出的内容，密码不要记。

门 N 要用到第二个网络，可以现在就把手机热点也加进去。

### 13. 门 L：中继本身（约 5 分钟，免费）

门 L 不需要 S3，也不调用 API，用的是一个模拟的 S3。它先用固定的 ISRG X1/X2 根证书核对中继的证书。

```powershell
node tools/gate-l.mjs
```

- **场景：** 加密链路；75 秒无数据；模拟的 S3 离开又回来；另一台电脑顶替第一台。
- **预期：** 以 0 退出。
- **记录：** 退出码，失败的场景名。

### 14. 门 M：一轮完整对话走 Wi-Fi，中途切换（约 15 分钟，约 0.4 美元起）

1. 拔掉 USB 线，启动 `node bridge/bin/walkie.js`。
2. 做一轮带批准的完整对话。
3. 插上线，等它切到 USB；再拔掉，等它切回 Wi-Fi。桥接程序每 3 秒检查一次线有没有插着。

**预期：** 对话能走完；插拔时链路在 USB 和中继之间切换。切换会放弃正在进行的那一轮，这是设计如此。

**记录：** 控制台里的这些行：

- `[S3] transport usb|relay|none`
- `[S3] link …`
- `[S3] wifi: joined <网络名>`
- `[S3] relay: …`
- 任何关于中继不一致的 `[transport]` 行

S3 显示离线画面的话，记下是哪一种：连不上 Wi-Fi、连不上中继，还是电脑没在线。

### 15. 门 N：换一个网络，再待机一小时（约 1 小时 15 分钟，一轮对话约 0.4 美元）

1. 让 S3 连上第二个网络（比如手机热点），在那里说一句话。
2. 不碰 S3，让它待机 1 小时，桥接程序一直开着。

**预期：** 在第二个网络上也能完成一轮对话；待机一小时后 S3 仍然在线。

**记录：**

- `[S3] wifi: joined` 那一行；
- 待机期间每 5 分钟一次的 `[S3] health battery …` 行，记第一行和最后一行；
- 两行电量之差就是一小时的待机耗电。

## 收尾（约 5 分钟）

- 要让 walkie 继续作为启动程序：`node tools/boot.mjs app1`。
- 把下面这张表填好，贴进 #10 或一个新的 issue。我会据此更新 `docs/STATUS.md`。

| 步骤 | 结果 | 要记的数字或文字 |
|---|---|---|
| 2 刷 main | | Flash / RAM 占用 |
| 3 基线 | | 20 次上行里失败几次；`tw-main.png` |
| 4 门 H（可选） | | 退出码 |
| 5 门 P5 | | 退出码 |
| 6 #10 的 USB 修复 | | Flash / RAM 占用；20 次上行里失败几次 |
| 7 繁体字 | | `tw-pr10.png` |
| 8 配对 | | |
| 9 一轮对话 | | 费用 |
| 10 接上电脑 | | 有没有接上前面的内容 |
| 11 对话页 | | |
| 13 门 L | | 退出码 |
| 14 门 M | | 切换时的 `[S3] transport` 行 |
| 15 门 N | | 一小时前后的电量 |
