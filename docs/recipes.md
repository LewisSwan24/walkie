# Recipes

[中文](recipes.zh-CN.md)

Small things to put together with walkie's commands. They all need a walkie that runs, and are written with `walkie …`, which works after
`npm link` in the `bridge` folder; before that, write `node bridge/bin/walkie.js …`.

## Hear when a long job is done

```bash
walkie run npm run build
```

It runs as usual, and when it took longer than ten seconds the watch says that it is over and whether it went well. With `--ask`, a failure is a question on the watch: "Have Claude
look" gives Claude the end of what was printed.

```bash
walkie run --ask npm test
```

For words of your own, `walkie notify` says any text:

```bash
npm run build; walkie notify "The build is over"
```

## Ask before a script goes on

`walkie ask` prints the answer you pick on the wrist. When nobody answers it prints nothing and exits with 1, so a script that checks for the
right word stops by itself:

```bash
if [ "$(walkie ask 'Deploy now?' yes no --wait 120)" = yes ]; then ./deploy.sh; fi
```

```powershell
if ((walkie ask 'Deploy now?' yes no --wait 120) -eq 'yes') { ./deploy.ps1 }
```

Compare with the answer, and not with the exit code alone: "no" is an answer too, and exits with 0.

## Give Claude a log

```bash
npm test 2>&1 | walkie send "what is wrong here?" --wait
```

A long log is cut at its beginning, since the end is where it says what went wrong. Without `--wait` the answer goes to the watch and the page only.

## Tests after every change

Say "run the tests after every change". From then on Claude is asked to run them when it has changed something in this project, and running
them still needs your yes. To be asked less, allow that one command:

```bash
walkie rules allow Bash "npm test"
walkie rules on
```

## A lamp that says something waits

In `bridge/config.json`:

```json
{ "run": { "request": ["python", "C:/scripts/lamp.py", "on"], "reply": ["python", "C:/scripts/lamp.py", "off"] } }
```

The program gets one line of JSON with what happened on its stdin. It is told; it cannot answer the request.

## A line in the prompt or in a bar

`walkie status --json` is meant for scripts. With `jq`, the projects that are at work:

```bash
walkie status --json | jq -r '.projects[] | select(.busy) | .name'
```

In tmux, the line at the bottom can say which projects are at work and whether something waits on your wrist. In `~/.tmux.conf`:

```
set -g status-interval 5
set -g status-right '#(walkie status --short) %H:%M'
```

## Go on with what you are looking at

In the folder you are in, turn the watch to its project and follow the conversation beside your work:

```bash
walkie here
walkie history --follow
```

## Another agent on the wrist

Any program that speaks MCP can tell you something on the watch, or ask you a question there:

```bash
claude mcp add wrist -- node /path/to/walkie/bridge/bin/walkie.js mcp
```

It cannot give Claude tasks, answer a request, or read what was said.

## Keep keys out of your commits

`walkie checkup --staged` looks through what `git add` was given, says where it saw a key or an unsolved conflict, and ends with 1, which
stops the commit. It works for commits that you make yourself, with or without the bridge. In `.git/hooks/pre-commit` of a project:

```bash
#!/bin/sh
exec walkie checkup --staged
```

A made-up key in a test stops it too. `git commit --no-verify` goes past it once.

## See your page on a real phone

Start the development server so that the network can reach it (`npm run dev -- --host` for Vite), then say:

1. "Call me when port 5173 is up", and walk away while it builds.
2. "Open port 5173 on my phone", and scan the code on the watch.

The phone has to be on the PC's Wi-Fi, and everybody else on that network can open the page too while the server runs.

## Every morning

Give "Say what is on today" a time in the page's settings, and the watch does that once it is connected. For work that comes back, say it
with its time: "every weekday at nine have Claude look at the open issues".
