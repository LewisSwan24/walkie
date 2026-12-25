# 用法小抄

[English](recipes.md)

把 walkie 的几个命令拼起来用的小例子。都要先开着 walkie。这里写的是 `walkie …`，在 `bridge` 文件夹里运行过一次 `npm link` 就能这样用；没有的话，写成 `node bridge/bin/walkie.js …`。

## 长任务跑完，手表告诉你

```bash
walkie run npm run build
```

命令照常运行。用了十秒以上的，结束时手表会说跑完了还是失败了。加上 `--ask`，失败时手表会问你，选「让 Claude 看看」就把最后的输出交给 Claude：

```bash
walkie run --ask npm test
```

想自己写要说的话，用 `walkie notify`：

```bash
npm run build; walkie notify "构建结束了"
```

## 脚本往下走之前先问你

`walkie ask` 会打印你在手腕上选的答案。没人回答的话什么也不打印，退出码是 1，所以脚本只要比对那个词，就会自己停下：

```bash
if [ "$(walkie ask '现在部署吗？' 好 不 --wait 120)" = 好 ]; then ./deploy.sh; fi
```

```powershell
if ((walkie ask '现在部署吗？' 好 不 --wait 120) -eq '好') { ./deploy.ps1 }
```

要比对答案，别只看退出码。选「不」也算回答了，退出码是 0。

## 把日志交给 Claude

```bash
npm test 2>&1 | walkie send "这里哪里不对？" --wait
```

日志太长会略去前面的部分，因为出了什么错通常写在最后。不加 `--wait` 的话，回答只在手表和页面上。

## 每次改完都跑测试

说一句「以后改完都跑测试」。之后 Claude 在这个项目里改了东西，就会接着去跑测试，跑之前照样要你同意。想少按几次，可以只放行这一条命令：

```bash
walkie rules allow Bash "npm test"
walkie rules on
```

## 有请求在等，灯就亮

在 `bridge/config.json` 里写：

```json
{ "run": { "request": ["python", "C:/scripts/lamp.py", "on"], "reply": ["python", "C:/scripts/lamp.py", "off"] } }
```

程序会从 stdin 收到一行 JSON，写着发生了什么。请求只能在手表上回答，程序答不了。

## 在命令行提示符或状态栏里显示

`walkie status --json` 是给脚本用的。用 `jq` 列出正在忙的项目：

```bash
walkie status --json | jq -r '.projects[] | select(.busy) | .name'
```

用 tmux 的话，可以在底部那一行看到哪些项目在忙、手表上有没有请求在等。写进 `~/.tmux.conf`：

```
set -g status-interval 5
set -g status-right '#(walkie status --short) %H:%M'
```

## 接着眼前的项目聊

在当前文件夹里，把手表切到这个项目，再在旁边开着对话：

```bash
walkie here
walkie history --follow
```

## 让别的 agent 也能找到你的手腕

会说 MCP 的程序都可以在手表上告诉你一件事，或者问你一个问题：

```bash
claude mcp add wrist -- node /path/to/walkie/bridge/bin/walkie.js mcp
```

它们不能给 Claude 派任务，不能替你批准，也看不到说过的话。

## 不让密钥进到提交里

`walkie checkup --staged` 会看一遍 `git add` 过的内容，说明哪里像密钥、哪里有没解决的冲突，然后以 1 退出，这次提交就停下了。你自己提交的时候也管用，不用开着 walkie。写在项目的 `.git/hooks/pre-commit` 里：

```bash
#!/bin/sh
exec walkie checkup --staged
```

测试里编的假密钥也会拦下。确定没问题的话，用 `git commit --no-verify` 跳过这一次。

## 在真手机上看正在做的网页

启动开发服务时要让局域网能连上，比如 Vite 用 `npm run dev -- --host`。然后对手表说：

1. 「5173 端口开了叫我」，构建的时候就可以走开。
2. 「5173 端口的二维码」，用手机扫一下手表。

手机要和电脑连同一个 Wi-Fi。服务开着的时候，同一个网络里的其他人也能打开这个页面。

## 每天早上

在页面设置里填好「每天几点说一下今天有什么」，手表连上以后就会说。要重复做的事，连时间一起说就行：「每个工作日九点让 Claude 看看有哪些 issue」。
