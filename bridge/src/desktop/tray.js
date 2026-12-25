// A small icon beside the clock of Windows: whether the S3 is there, whether something waits for them, and a menu with the page, the
// projects, an hour of quiet, reading aloud and the way out. A PowerShell draws it; it is told what to show a line at a time, and goes when the bridge does. Off until they switch it on.
import { spawn } from 'node:child_process';
import { pick } from '../i18n.js';

const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Namespace W -Name Icons -MemberDefinition '[DllImport("user32.dll")] public static extern bool DestroyIcon(System.IntPtr h);'
# Read on a thread of its own: a read of a pipe holds up whoever asks, and the menu has to answer meanwhile.
Add-Type -TypeDefinition @'
using System; using System.IO; using System.Text; using System.Threading; using System.Collections.Concurrent;
public static class Lines {
  public static ConcurrentQueue<string> Told = new ConcurrentQueue<string>();
  public static volatile bool Over = false;
  public static string Next() { string s; return Told.TryDequeue(out s) ? s : null; }
  public static void Start() {
    var t = new Thread(() => {
      var r = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)); string s;
      while ((s = r.ReadLine()) != null) Told.Enqueue(s);
      Over = true;
    });
    t.IsBackground = true; t.Start();
  }
}
'@
[Lines]::Start()
$icon = New-Object System.Windows.Forms.NotifyIcon
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$say = { param($what) [Console]::Out.WriteLine($what); [Console]::Out.Flush() }
$state = $menu.Items.Add('walkie'); $state.Enabled = $false
$open = $menu.Items.Add('page'); $open.add_Click({ & $say 'open' })
$projects = New-Object System.Windows.Forms.ToolStripMenuItem('projects'); [void]$menu.Items.Add($projects)
$script:listed = ''
$goes = { param($s, $e) & $say ('go ' + $s.Tag) }
$quiet = $menu.Items.Add('quiet'); $quiet.add_Click({ & $say 'quiet' })
$voice = $menu.Items.Add('voice'); $voice.add_Click({ & $say 'voice' })
$quit = $menu.Items.Add('quit'); $quit.add_Click({ & $say 'quit' })
$icon.ContextMenuStrip = $menu
$icon.add_MouseClick({ param($s, $e) if ($e.Button -eq [System.Windows.Forms.MouseButtons]::Left) { & $say 'open' } })
$icon.add_BalloonTipClicked({ & $say 'open' })
$script:handle = [IntPtr]::Zero
function Set-Face($color, $ring) {
  $b = New-Object System.Drawing.Bitmap(32, 32)
  $g = [System.Drawing.Graphics]::FromImage($b)
  $g.SmoothingMode = 'AntiAlias'
  $g.FillEllipse((New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml($color))), 3, 3, 26, 26)
  $g.FillEllipse([System.Drawing.Brushes]::White, 11, 11, 10, 10)
  if ($ring) { $g.FillEllipse([System.Drawing.Brushes]::OrangeRed, 18, 0, 14, 14) }
  $h = $b.GetHicon()
  $icon.Icon = [System.Drawing.Icon]::FromHandle($h)
  if ($script:handle -ne [IntPtr]::Zero) { [W.Icons]::DestroyIcon($script:handle) | Out-Null }
  $script:handle = $h
  $g.Dispose(); $b.Dispose()
}
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 250
$timer.add_Tick({
  while ($null -ne ($text = [Lines]::Next())) {
    $m = $text | ConvertFrom-Json
    $state.Text = $m.state; $open.Text = $m.open; $voice.Text = $m.voice; $voice.Checked = [bool]$m.aloud; $quiet.Text = $m.quiet; $quiet.Checked = [bool]$m.hushed; $projects.Text = $m.projectsTitle; $quit.Text = $m.quit
    $now = ($m.projects | ForEach-Object { $_.label + [string]$_.on }) -join '|'
    if ($now -ne $script:listed) {
      $script:listed = $now
      $projects.DropDownItems.Clear()
      foreach ($p in $m.projects) {
        $item = $projects.DropDownItems.Add($p.label)
        $item.Checked = [bool]$p.on; $item.Tag = [string]$p.at; $item.add_Click($goes)
      }
    }
    $icon.Text = $m.tip
    Set-Face $m.color $m.waits
    $icon.Visible = $true
    if ($m.note) { $icon.ShowBalloonTip(6000, $m.title, $m.note, [System.Windows.Forms.ToolTipIcon]::None) }
  }
  if ([Lines]::Over) { $timer.Stop(); $icon.Visible = $false; [System.Windows.Forms.Application]::Exit() }
})
$timer.Start()
[System.Windows.Forms.Application]::Run()
$icon.Dispose()
`;

// watch(fn): calls fn whenever something may look different. look(): {connected, project, busy, waits, aloud, projects, quietUntil, pending}; waits is
// null or {id, title, text}, and Windows shows it as a notification once. projects: [{name, busy, unread}]. quietUntil: "15:40", or null. pending: how much waits for them otherwise.
// act: {open, voice, quit, quiet, go(name)}.
export function createTray({ look, watch, act, store, log = () => {}, platform = process.platform, start = spawn }) {
  const able = platform === 'win32';
  let child = null;
  let last = '';
  let names = []; // of the projects as the menu has them: it answers with a place, since its output is not in UTF-8
  let noted = null; // the request that was last shown

  function tell() {
    if (!child) return;
    const s = look();
    const doing = s.waits ? pick('等你批准', 'waits for you') : s.busy ? pick('Claude 在忙', 'Claude is at work') : s.pending ? pick(`有 ${s.pending} 件事等你`, `${s.pending} waiting for you`) : s.connected ? pick('手表连上了', 'the walkie is connected') : pick('手表没连上', 'the walkie is not connected');
    const line = JSON.stringify({
      state: `${s.project} · ${doing}`,
      tip: `walkie · ${s.project} · ${doing}`.slice(0, 63), // what Windows takes
      open: pick('打开页面', 'Open the page'),
      projectsTitle: pick('项目', 'Projects'),
      projects: s.projects.map((p, at) => ({ at, on: p.name === s.project, label: `${p.name.replaceAll('&', '&&')}${p.busy ? pick('（在忙）', ' (at work)') : p.unread ? pick('（有新回答）', ' (new answer)') : ''}` })),
      quiet: s.quietUntil ? pick(`安静到 ${s.quietUntil}`, `Quiet until ${s.quietUntil}`) : pick('安静一小时', 'Quiet for an hour'),
      hushed: Boolean(s.quietUntil),
      voice: pick('把回答读出来', 'Read answers aloud'),
      aloud: s.aloud,
      quit: pick('退出 walkie', 'Quit walkie'),
      color: s.connected ? '#2F6FDE' : '#8A8F98',
      waits: Boolean(s.waits),
    });
    const fresh = s.waits && s.waits.id !== noted;
    if (line === last && !fresh) return;
    last = line;
    names = s.projects.map((p) => p.name);
    if (s.waits) noted = s.waits.id;
    child.stdin.write(`${fresh ? JSON.stringify({ ...JSON.parse(line), title: s.waits.title.slice(0, 60), note: s.waits.text.slice(0, 200) }) : line}\n`);
  }

  function show() {
    if (child || !able) return;
    const mine = start('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    child = mine;
    last = '';
    let rest = '';
    mine.stdout.on('data', (c) => {
      const lines = (rest + c).split(/\r?\n/);
      rest = lines.pop();
      for (const line of lines) {
        const [what, at] = line.trim().split(' ');
        if (what !== 'go') act[what]?.();
        else if (names[at]) act.go(names[at]);
        setImmediate(tell); // an hour of quiet at night changes nothing that is told about
      }
    });
    mine.stdin.on('error', () => {});
    mine.on('error', (err) => log(`[tray] ${err.code ?? err.message}`));
    mine.on('close', (code) => {
      if (code) log(`[tray] ended with ${code}`);
      if (child === mine) child = null;
    });
    tell();
  }
  function hide() {
    child?.stdin.end(); // it goes by itself
    child = null;
  }

  watch(tell);
  const get = () => store.pref?.('tray') === true;
  if (get()) show();
  return {
    able,
    get,
    set(on) {
      store.setPref?.('tray', on === true);
      if (on === true) show();
      else hide();
    },
    close: hide,
  };
}
