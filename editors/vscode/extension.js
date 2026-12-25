// Walkie in VS Code. It speaks to the walkie that runs on this PC through the same two doors as `walkie send` and `walkie status`: the port and the
// token are in run.json, which only this user can read. What is sent joins the project's conversation, and what needs a yes is asked on the wrist.
// Nothing here can answer a request.
const { readFileSync } = require('node:fs');
const { homedir } = require('node:os');
const path = require('node:path');
const vscode = require('vscode');

const EVERY_MS = 4000;
const MOST = 50_000; // characters of code in one message
const zh = () => vscode.env.language.toLowerCase().startsWith('zh');
const pick = (a, b) => (zh() ? a : b);

function runFile() {
  if (process.env.APPDATA) return path.join(process.env.APPDATA, 'walkie', 'run.json');
  const base = process.platform === 'darwin' ? path.join(homedir(), 'Library', 'Application Support') : process.env.XDG_CONFIG_HOME || path.join(homedir(), '.config');
  return path.join(base, 'walkie', 'run.json');
}
function running() {
  try {
    const { port, token, pid } = JSON.parse(readFileSync(runFile(), 'utf8'));
    process.kill(pid, 0); // throws when that process is gone
    return Number.isInteger(port) && typeof token === 'string' ? { port, token } : null;
  } catch {
    return null;
  }
}
async function call(name, body, { signal } = {}) {
  const run = running();
  if (!run) throw new Error(pick('walkie 没有在运行', 'walkie is not running'));
  const res = await fetch(`http://127.0.0.1:${run.port}/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-walkie': run.token }, body: JSON.stringify(body), signal }).catch((err) => {
    if (signal?.aborted) throw err;
    throw new Error(pick('walkie 没有回应，可能刚刚关了', 'walkie does not answer: it may have just ended'));
  });
  const answer = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(answer.reason ?? `walkie: ${res.status}`);
  return answer;
}

const folderOf = (editor) => (editor?.document.uri.scheme === 'file' ? path.dirname(editor.document.uri.fsPath) : vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '');
const nameOf = (document) => (document.uri.scheme === 'file' ? vscode.workspace.asRelativePath(document.uri) : document.languageId);
// A fence longer than any run of backticks in the code, so that the code cannot end it.
function fenced(code, lang) {
  const longest = Math.max(2, ...[...code.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = '`'.repeat(longest + 1);
  return `${fence}${lang}\n${code}\n${fence}`;
}

// Sends it, and tells when the answer is there. The wait ends with the window.
async function give(text, folder, life) {
  const { project, ticket } = await call('send', { text, folder });
  vscode.window.setStatusBarMessage(pick(`交给 ${project} 了`, `Given to ${project}`), 4000);
  if (!vscode.workspace.getConfiguration('walkie').get('showAnswer')) return;
  for (;;) {
    const r = await call('sent', { ticket }, { signal: life });
    if (r.failed) return void vscode.window.showWarningMessage(`${project}: ${r.failed}`);
    if (r.answer === undefined) continue;
    const words = r.answer.replace(/<voice>[\s\S]*?<\/voice>/g, '').trim();
    const show = pick('看回答', 'Show the answer');
    const first = words.split('\n').find((l) => l.trim()) ?? '';
    if ((await vscode.window.showInformationMessage(`${project}: ${first.slice(0, 160)}`, show)) === show) {
      await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({ language: 'markdown', content: words }), { preview: true, viewColumn: vscode.ViewColumn.Beside });
    }
    return;
  }
}

function problemsOf(document) {
  return document ? vscode.languages.getDiagnostics(document.uri).filter((d) => d.severity <= vscode.DiagnosticSeverity.Warning) : [];
}

function activate(context) {
  const life = new AbortController();
  const bar = vscode.window.createStatusBarItem('walkie', vscode.StatusBarAlignment.Left, 0);
  bar.name = 'Walkie';
  bar.command = 'walkie.menu';
  const say = (err) => err?.name !== 'AbortError' && vscode.window.showErrorMessage(`Walkie: ${err.message}`);
  const command = (name, run) => context.subscriptions.push(vscode.commands.registerCommand(name, (...args) => run(...args).catch(say)));

  command('walkie.ask', async () => {
    const editor = vscode.window.activeTextEditor;
    const about = editor && !editor.selection.isEmpty ? editor.selection : null;
    const words = await vscode.window.showInputBox({
      prompt: about ? pick(`要 Claude 对 ${nameOf(editor.document)} 里选中的部分做什么？`, `What should Claude do with the selection in ${nameOf(editor.document)}?`) : pick('要 Claude 做什么？', 'What should Claude do?'),
      placeHolder: pick('比如：这里为什么会是空的？', 'For example: why can this be empty?'),
      ignoreFocusOut: true,
    });
    if (!words?.trim()) return;
    if (!about) return give(words.trim(), folderOf(editor), life.signal);
    const code = editor.document.getText(about);
    if (code.length > MOST) throw new Error(pick('选中的内容太长了', 'the selection is too long'));
    const [from, to] = [about.start.line + 1, about.end.line + 1];
    const where = `${nameOf(editor.document)}${pick(`，第 ${from}${to > from ? ` 到 ${to}` : ''} 行`, `, line${to > from ? `s ${from} to ${to}` : ` ${from}`}`)}`;
    await give(`${words.trim()}\n\n${where}${pick('：', ':')}\n${fenced(code, editor.document.languageId)}`, folderOf(editor), life.signal);
  });

  // only: the problems of the light bulb that was pressed, or all of the file's.
  command('walkie.fix', async (only) => {
    const editor = vscode.window.activeTextEditor;
    const found = Array.isArray(only) && editor ? only : problemsOf(editor?.document);
    if (!found.length) return void vscode.window.showInformationMessage(pick('这个文件里没有发现问题。', 'No problems were found in this file.'));
    if (editor.document.isDirty) await editor.document.save();
    const lines = found.slice(0, 40).map((d) => `- ${pick('第', 'line')} ${d.range.start.line + 1}${pick(' 行', '')}: ${d.message.replace(/\s+/g, ' ').slice(0, 300)}${d.source ? ` (${d.source})` : ''}`);
    await give(`${pick(`修好 ${nameOf(editor.document)} 里的这些问题：`, `Fix these problems in ${nameOf(editor.document)}:`)}\n${lines.join('\n')}`, folderOf(editor), life.signal);
  });

  // On the light bulb beside a problem.
  const bulb = {
    provideCodeActions(document, range, { diagnostics }) {
      const mine = diagnostics.filter((d) => d.severity <= vscode.DiagnosticSeverity.Warning);
      if (!mine.length || !running()) return [];
      const title = mine.length > 1 ? pick(`让 Claude 修这 ${mine.length} 个问题`, `Have Claude fix these ${mine.length} problems`) : pick('让 Claude 修这个问题', 'Have Claude fix this problem');
      const action = new vscode.CodeAction(title, vscode.CodeActionKind.QuickFix);
      action.diagnostics = mine;
      action.command = { command: 'walkie.fix', title, arguments: [mine] };
      return [action];
    },
  };
  context.subscriptions.push(vscode.languages.registerCodeActionsProvider({ scheme: 'file' }, bulb, { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }));

  command('walkie.here', async () => {
    const { project } = await call('here', { folder: folderOf(vscode.window.activeTextEditor) });
    vscode.window.setStatusBarMessage(pick(`手表现在是 ${project}`, `The watch is on ${project} now`), 4000);
  });

  command('walkie.checkpoint', async () => {
    const name = await vscode.window.showInputBox({ prompt: pick('给存档起个名字，也可以留空', 'A name for the checkpoint, or nothing'), ignoreFocusOut: true });
    if (name === undefined) return;
    await vscode.workspace.saveAll(false);
    const { project } = await call('checkpoint', { folder: folderOf(vscode.window.activeTextEditor), name });
    vscode.window.setStatusBarMessage(pick(`${project} 存好了`, `Checkpoint kept for ${project}`), 4000);
  });

  command('walkie.page', async () => {
    const run = running();
    if (!run) throw new Error(pick('walkie 没有在运行', 'walkie is not running'));
    await vscode.env.openExternal(vscode.Uri.parse(`http://127.0.0.1:${run.port}/`));
  });

  command('walkie.menu', async () => {
    const items = [['walkie.ask', 'comment-discussion', pick('问 Claude', 'Ask Claude')], ['walkie.fix', 'wrench', pick('修这个文件里的问题', 'Fix the problems in this file')], ['walkie.here', 'watch', pick('把手表切到这个项目', 'Turn the watch to this project')], ['walkie.checkpoint', 'bookmark', pick('存个档', 'Make a checkpoint')], ['walkie.page', 'globe', pick('打开对话页面', 'Open the page')]];
    const chosen = await vscode.window.showQuickPick(items.map(([id, icon, label]) => ({ id, label: `$(${icon}) ${label}` })), { placeHolder: 'Walkie' });
    if (chosen) await vscode.commands.executeCommand(chosen.id);
  });

  // The state, asked for while this window is the one in front; the bar goes when no walkie runs.
  let asking = false;
  async function look() {
    if (asking || !vscode.window.state.focused) return;
    asking = true;
    try {
      const on = Boolean(running());
      void vscode.commands.executeCommand('setContext', 'walkie.running', on);
      void vscode.commands.executeCommand('setContext', 'walkie.problems', problemsOf(vscode.window.activeTextEditor?.document).length > 0);
      if (!on || !vscode.workspace.getConfiguration('walkie').get('statusBar')) return bar.hide();
      const s = await call('overview', {}, { signal: AbortSignal.timeout(3000) });
      const busy = s.projects.filter((p) => p.busy);
      const min = (p) => Math.max(1, Math.round((Date.now() - p.startedAt) / 60_000));
      const active = s.projects.find((p) => p.active)?.name ?? 'walkie';
      const fresh = s.projects.filter((p) => p.unread).map((p) => p.name);
      bar.text = s.waiting ? `$(bell-dot) ${pick('手表上有请求', 'Waiting on your wrist')}` : busy.length ? `$(loading~spin) ${busy.map((p) => `${p.name} ${min(p)} min`).join(', ')}` : fresh.length ? `$(mail) ${pick(`新回答：${fresh.join('、')}`, `New answer: ${fresh.join(', ')}`)}` : `$(watch) ${active}`;
      bar.backgroundColor = s.waiting ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
      const lines = s.projects.map((p) => `${p.name}: ${p.busy ? pick(`在做，${p.tool ?? '思考中'}`, `at work, ${p.tool ?? 'thinking'}`) : p.unread ? pick('有新回答', 'a new answer') : p.failed ? pick(`测试 ${p.failed} 项没过`, `${p.failed} tests failed`) : pick('闲着', 'idle')}`);
      bar.tooltip = [s.device.connected ? pick('手表连着', 'The watch is connected') : pick('手表没有连上', 'The watch is not connected'), ...lines, ...(s.missed ? [pick(`错过 ${s.missed} 个请求`, `Requests you missed: ${s.missed}`)] : []), ...(s.notes ? [pick(`${s.notes} 条留言没发`, `Voice notes not sent: ${s.notes}`)] : [])].join('\n');
      bar.show();
    } catch {
      bar.hide(); // it has just ended, or is busy: the next look says
    } finally {
      asking = false;
    }
  }
  const timer = setInterval(look, EVERY_MS);
  context.subscriptions.push(bar, vscode.window.onDidChangeWindowState(look), vscode.window.onDidChangeActiveTextEditor(look), { dispose: () => (clearInterval(timer), life.abort()) });
  void look();
}

module.exports = { activate, deactivate() {} };
