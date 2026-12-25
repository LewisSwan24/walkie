// The PC's screen and its clipboard, for when they ask Claude to look at one ("看一下屏幕，这个报错是什么意思") or want an answer to paste. A
// picture of the screen, or what was copied, is taken only after a yes on the wrist to a question that says so (createShow), and goes into
// that one message. walkie keeps no copy.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { strings } from '../i18n.js';

const T = strings({
  title: ['给 Claude 看？', 'Show Claude?'],
  screen: ['电脑屏幕现在的样子', "What is on the PC's screen now"],
  clipboard: ['电脑剪贴板里的文字', "The text on the PC's clipboard"],
  no: ['不给', 'No'],
  yes: ['给它看', 'Show it'],
  look: ['看看我屏幕上的内容。', 'Look at what is on my screen.'],
  read: ['看看我复制的这段。', 'Look at what I copied.'],
  empty: ['剪贴板里没有文字。', 'There is no text on the clipboard.'],
  failed: ['没能取到，电脑可能锁着。', 'That could not be read. The PC may be locked.'],
  copied: ['复制好了，可以直接粘贴。', 'Copied: it is ready to paste.'],
  locked: ['电脑锁上了。', 'The PC is locked.'],
  notLocked: ['没能锁上电脑。', 'The PC could not be locked.'],
  notCopied: ['没能复制到电脑上。', 'It could not be copied on the PC.'],
  oldS3: ['手表的固件太旧，没法先问你，所以不会取屏幕内容。', 'The firmware on the walkie is too old to ask you first, so nothing is taken.'],
});

// The words have to stop after the screen or the clipboard, or say "on it": 看一下屏幕适配的代码 is about code.
const LOOK = String.raw`^(?:让\s*claude\s*|帮我)?(?:看一下|看一看|看看|看)`;
const REST = String.raw`(?:[\s,，:：。]+(.*))?$`;
const PATTERNS = [
  ['screen', new RegExp(`${LOOK}(?:我的|我|电脑的|电脑|当前的?|现在的?)?(?:电脑)?(?:屏幕|桌面)(?:上(?:的(?:内容|东西)?)?)?${REST}`, 'is')],
  ['screen', new RegExp(`${LOOK}(?:我的|我|电脑的|电脑)?(?:电脑)?(?:屏幕|桌面)上的?(.+)$`, 'is')],
  ['screen', /^(?:please )?(?:look at|see|check) (?:my|the)(?: pc'?s?)? screen(?:(?:[,:.]\s*|\s+)(?:and )(.*)|[,:.]\s*(.*))?$/is],
  ['clipboard', new RegExp(`${LOOK}(?:我(?:刚才?)?复制的(?:内容|东西|文字|这段)?|复制的(?:内容|东西|文字|这段)|剪贴板(?:里(?:的(?:内容|东西|文字)?)?)?)${REST}`, 'is')],
  ['clipboard', /^(?:please )?(?:look at|see|read|check) (?:(?:my |the )?clipboard|what i(?: have|'ve)? copied)(?:(?:[,:.]\s*|\s+)(?:and )(.*)|[,:.]\s*(.*))?$/is],
];

// {what: 'screen' | 'clipboard', ask} for a request to look at one, or null. `ask` is what they want to know, or ''.
export function readShow(text) {
  const said = String(text ?? '').trim();
  for (const [what, pattern] of PATTERNS) {
    const m = pattern.exec(said);
    if (m) return { what, ask: (m[1] ?? m[2] ?? '').trim() };
  }
  return null;
}

// "听写：明天下午三点开会", "dictate: ...": the words themselves, for the clipboard, or null. '' when they said nothing else.
const DICTATE = /^(?:请|帮我)*(?:听写|打字|写到剪贴板)(?:一下)?(?:[\s,，:：。、]+(.*))?$/s;
const DICTATE_EN = /^(?:please )?(?:take (?:a )?dictation|dictate|type this)(?:[\s,:.]+(.*))?$/is;
export function readDictation(text) {
  const said = String(text ?? '').trim();
  const m = DICTATE.exec(said) ?? DICTATE_EN.exec(said);
  return m ? (m[1] ?? '').trim() : null;
}

const MAX_TEXT = 60_000;
// The screen the mouse is on, as a JPEG of at most 2000 pixels, on stdout.
const SHOT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Namespace W -Name Dpi -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'
[W.Dpi]::SetProcessDPIAware() | Out-Null
$b = [System.Windows.Forms.Screen]::FromPoint([System.Windows.Forms.Cursor]::Position).Bounds
$shot = New-Object System.Drawing.Bitmap($b.Width, $b.Height)
$g = [System.Drawing.Graphics]::FromImage($shot)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$k = [Math]::Min(1.0, 2000 / [Math]::Max($b.Width, $b.Height))
$small = New-Object System.Drawing.Bitmap([int]($b.Width * $k), [int]($b.Height * $k))
$h = [System.Drawing.Graphics]::FromImage($small)
$h.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$h.DrawImage($shot, 0, 0, $small.Width, $small.Height)
$out = New-Object System.IO.MemoryStream
$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$p = New-Object System.Drawing.Imaging.EncoderParameters(1)
$p.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]85)
$small.Save($out, $codec, $p)
$std = [Console]::OpenStandardOutput()
$out.WriteTo($std)
$std.Flush()
`;
const PASTE = `
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$t = Get-Clipboard -Raw
if ($t) { [Console]::Out.Write($t) }
`;
const COPY = `
$in = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), [System.Text.Encoding]::UTF8)
Set-Clipboard -Value $in.ReadToEnd()
`;

function run(program, args, input = null) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { windowsHide: true, timeout: 20_000, stdio: [input === null ? 'ignore' : 'pipe', 'pipe', 'ignore'] });
    const out = [];
    child.stdout.on('data', (c) => out.push(c));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`${program} ended with ${code}`))));
    if (input === null) return;
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}
const powershell = (script, input) => run('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], input);
// The first of a few programs that is there and works.
async function either(ways) {
  let last;
  for (const way of ways) {
    try {
      return await way();
    } catch (err) {
      last = err;
    }
  }
  throw last;
}
async function toFile(make) {
  const dir = await mkdtemp(path.join(tmpdir(), 'walkie-shot-'));
  try {
    const file = path.join(dir, 'screen.jpg');
    await make(file);
    return await readFile(file);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const SYSTEMS = {
  win32: { screen: () => powershell(SHOT), paste: () => powershell(PASTE), copy: (text) => powershell(COPY, text), lock: () => run('rundll32.exe', ['user32.dll,LockWorkStation']) },
  darwin: {
    screen: () =>
      toFile(async (file) => {
        await run('screencapture', ['-x', '-t', 'jpg', file]);
        await run('sips', ['-Z', '2000', file]);
      }),
    paste: () => run('pbpaste', []),
    copy: (text) => run('pbcopy', [], text),
    lock: () => run('pmset', ['displaysleepnow']), // with "require password" on, which is how a Mac comes
  },
  linux: {
    screen: () => either([() => run('grim', ['-t', 'jpeg', '-']), () => toFile((file) => run('gnome-screenshot', ['-f', file])), () => toFile((file) => run('import', ['-window', 'root', '-resize', '2000x2000>', file]))]),
    paste: () => either([() => run('wl-paste', ['-n']), () => run('xclip', ['-selection', 'clipboard', '-o'])]),
    lock: () => either([() => run('loginctl', ['lock-session']), () => run('xdg-screensaver', ['lock'])]),
    copy: (text) => either([() => run('wl-copy', [], text), () => run('xclip', ['-selection', 'clipboard'], text)]),
  },
};

// open(page): puts a list on the S3; false when it cannot show one. send(text, files): a message to Claude, with files as the page gives them.
export function createPc({ open, send, announce, platform = process.platform, systems = SYSTEMS, log = () => {} }) {
  const pc = systems[platform] ?? systems.linux;

  async function show(what, ask) {
    let files;
    try {
      if (what === 'screen') files = [{ name: 'screen.jpg', data: (await pc.screen()).toString('base64') }];
      else {
        const text = (await pc.paste()).toString('utf8').slice(0, MAX_TEXT);
        if (!text.trim()) return announce(T.empty);
        files = [{ name: 'clipboard', text }];
      }
    } catch (err) {
      log(`[pc] ${what}: ${err.message}`);
      return announce(T.failed);
    }
    return send(ask || (what === 'screen' ? T.look : T.read), files);
  }

  return {
    // Asks first, whatever was heard: a sentence that was misheard must not send a picture of the screen anywhere.
    ask({ what, ask }) {
      const there = open(() => ({ title: T.title, text: [T[what], ask].filter(Boolean).join('\n'), items: [{ label: T.no, run: () => {} }, { label: T.yes, run: () => show(what, ask) }] }));
      if (!there) announce(T.oldS3);
    },
    // It can only be locked from the wrist, never opened.
    async lock() {
      try {
        await pc.lock();
        announce(T.locked);
      } catch (err) {
        log(`[pc] lock: ${err.message}`);
        announce(T.notLocked);
      }
    },
    async copy(text) {
      try {
        await pc.copy(text);
        announce(T.copied);
      } catch (err) {
        log(`[pc] copy: ${err.message}`);
        announce(T.notCopied);
      }
    },
  };
}
