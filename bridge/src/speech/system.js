// The voice this computer has of its own: the voices of Windows, say on a Mac, espeak-ng on Linux. It needs no key and no network, and
// sounds the part. It is the last one asked to speak, or the first when they choose so on the page. It only speaks: hearing needs a provider.
// The text goes in on stdin, never into a command line.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { decodeWav } from '../audio/wav.js';
import { pick } from '../i18n.js';
import { SpeechError, abortError } from './errors.js';
import { inChinese } from './tongue.js';

const RATE = 24000;
const CHUNK = 9600; // 200 ms

// A WAV on stdout, made by the voices Windows installs with a language (Settings, Time & language, Speech). Ends with 3 when there is none
// for the language that is asked for: another one would skip Chinese characters or mangle English.
const NO_VOICE = 3;
const WINDOWS = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime] | Out-Null
$in = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), [System.Text.Encoding]::UTF8)
$text = $in.ReadToEnd()
$voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.Language -like 'LANG*' } | Select-Object -First 1
if (-not $voice) { exit ${NO_VOICE} }
$s = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$s.Voice = $voice
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' } | Select-Object -First 1
$task = $asTask.MakeGenericMethod([Windows.Media.SpeechSynthesis.SpeechSynthesisStream]).Invoke($null, @($s.SynthesizeTextToStreamAsync($text)))
$task.Wait()
$std = [Console]::OpenStandardOutput()
[System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($task.Result).CopyTo($std)
$std.Flush()
`;

function run(program, args, input, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { windowsHide: true, signal, stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [];
    let said = '';
    child.stdout.on('data', (c) => out.push(c));
    child.stderr.on('data', (c) => (said = (said + c).slice(-300)));
    child.stdin.on('error', () => {}); // it may have ended already
    child.on('error', (err) => reject(signal?.aborted ? abortError() : new SpeechError(`system speak: ${program} could not be started (${err.code ?? err.message})`, { provider: 'system', step: 'speak', kind: 'missing', cause: err })));
    child.on('close', (code) => (code === NO_VOICE && program === 'powershell.exe' ? reject(new SpeechError(`system speak: ${pick('Windows 里没有这种语言的声音，在「设置 → 时间和语言 → 语音」里添加', 'Windows has no voice for this language: add one in Settings, Time & language, Speech')}`, { provider: 'system', step: 'speak', kind: 'missing' })) : code === 0 ? resolve(Buffer.concat(out)) : reject(signal?.aborted ? abortError() : new SpeechError(`system speak: ${program} ended with ${code} ${said.replace(/\s+/g, ' ').trim()}`.trim(), { provider: 'system', step: 'speak', kind: 'failed' }))));
    child.stdin.end(input);
  });
}

// PCM16 at another rate, straight lines between the samples.
export function resample(pcm, from, to) {
  if (from === to) return pcm;
  const n = Math.floor(pcm.length / 2);
  const m = Math.floor((n * to) / from);
  const out = Buffer.alloc(m * 2);
  for (let i = 0; i < m; i++) {
    const at = (i * from) / to;
    const k = Math.floor(at);
    const a = pcm.readInt16LE(k * 2);
    const b = pcm.readInt16LE(Math.min(k + 1, n - 1) * 2);
    out.writeInt16LE(Math.round(a + (b - a) * (at - k)), i * 2);
  }
  return out;
}

const fromWav = (wav) => {
  const { pcm, rate } = decodeWav(wav);
  return resample(pcm, rate, RATE);
};

const WAYS = {
  win32: async (text, zh, signal) => fromWav(await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(WINDOWS.replace('LANG', zh ? 'zh' : 'en'), 'utf16le').toString('base64')], text, signal)),
  async darwin(text, zh, signal) {
    const dir = await mkdtemp(path.join(tmpdir(), 'walkie-say-')); // say writes to a file only
    try {
      const file = path.join(dir, 'said.wav');
      await run('say', [...(zh ? ['-v', 'Tingting'] : []), '--file-format=WAVE', `--data-format=LEI16@${RATE}`, '-o', file, '-f', '-'], text, signal);
      return fromWav(await readFile(file));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
  linux: async (text, zh, signal) => fromWav(await run('espeak-ng', ['-v', zh ? 'cmn' : 'en', '--stdin', '--stdout'], text, signal)),
};

// Null on a system it does not know.
export function createSystemVoice({ platform = process.platform, ways = WAYS } = {}) {
  const say = ways[platform];
  if (!say) return null;
  return {
    name: 'system',
    limits: { speakFirstByteMs: 20_000, speakIdleMs: 5000 }, // it is all there at once, after it has been made
    async *speak(text, { signal } = {}) {
      const pcm = await say(text, inChinese(text), signal);
      for (let at = 0; at < pcm.length; at += CHUNK) yield pcm.subarray(at, at + CHUNK);
    },
  };
}
