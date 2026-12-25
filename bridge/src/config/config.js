// bridge/config.json: voice, models, timeouts and loudness settings (spec 6.3). Every setting has a default here,
// the files only override: this one, and then the one `walkie config` writes. In both, and a setting the code does not know is an error, so a typo cannot pass silently.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { EDITORS } from '../desktop/editor.js';
import { dataFile } from './home.js';
import { LANGUAGES } from '../i18n.js';
import { DEFAULT_LOUDNESS } from '../speech/loudness.js';

export const DEFAULT_CONFIG = {
  language: 'zh', // zh or en: the screen, the fixed phrases and the page. What they say to Claude, and its answers, are in any language.
  openaiUrl: 'https://api.openai.com/v1', // or a server that takes the same calls, such as one on this PC; the key goes to it
  editor: 'vscode', // what opens a file on this PC: vscode, vscode-insiders, vscodium, cursor or windsurf
  systemVoice: true, // the computer's own voice reads an answer when no provider can
  voice: 'marin',
  geminiVoice: 'Kore',
  ttsInstructions: '用自然、亲切、简洁的普通话说，语速稍快。',
  ttsInstructionsEn: 'Speak naturally, warmly and briefly, a little fast.',
  models: {
    transcribe: 'gpt-transcribe',
    classify: 'gpt-6-luna',
    classifyEffort: 'none',
    tts: 'gpt-4o-mini-tts',
    geminiHear: ['gemini-3.8-flash', 'gemini-3.1-flash-lite'],
    geminiTts: 'gemini-3.8-flash-tts',
  },
  timeoutsMs: {
    transcribeBase: 3000, // plus transcribeClipFraction of the clip's length
    classify: 3500,
    speakFirstByte: 3000,
    speakIdle: 3000, // the longest silence tolerated between two chunks of a streaming reply
    geminiHear: 8000, // per model
    geminiSpeak: 10000,
  },
  transcribeClipFraction: 0.1,
  trimStartMs: 250, // the mic's start-up transient
  minSpeechMs: 300,
  cooldownMs: 300_000, // a provider that fails is skipped this long
  loudness: { ...DEFAULT_LOUDNESS },
  claude: {
    command: ['claude'], // the program, then any arguments that go before the ones walkie adds
    model: 'claude-opus-5-5',
    models: ['opus', 'sonnet', 'haiku', 'fable'], // what else can be chosen for a project, from the S3 or the page
    idleMinutes: 60, // a process with nothing to do this long has its stdin closed; the next message resumes the session
    approvalTimeoutSec: 55, // claude's MCP client drops a pending request after about 60 s (measured 1 Oct 2026): answer first
    maxSessions: 3, // projects that may have a claude process at once: a switch leaves the one before it at work
    backgroundIdleMinutes: 10, // idleMinutes for a project that is not the active one: each process holds memory
    prewarm: true, // start claude with the bridge and after a switch, so the first message does not wait for it to boot (about 20 s)
  },
  desktop: { // Claude Code sessions at this PC, once `walkie hooks install` has been run
    onlyWhenAway: true, // tell the wrist only when nobody has touched the PC for awaySeconds
    awaySeconds: 60,
    askSeconds: 120, // how long one of their requests waits on the wrist; then it stays with the PC
  },
  run: { // a program of yours, and its arguments, for something that happens; it gets the event as JSON on stdin and answers nothing
    reply: [],
    failure: [],
    request: [], // Claude waits for a yes
    question: [],
  },
  history: {
    keepDays: 30, // what was said and answered stays in %APPDATA%\walkie\history.jsonl this long; 0 keeps nothing on disk
  },
  web: {
    port: 8787, // the live page, on 127.0.0.1; 0, or a port that is taken, means any free one
    phone: false, // the page for a phone in the same network too, with a link that holds a secret; the page has a switch for it
    phonePort: 8788,
    phoneCanType: false, // the phone may send words to Claude and switch projects; it never answers an approval
  },
};

// Checks on the merged settings, by dotted path. `*` stands for any key of that group.
const RULES = [
  ['language', (v) => LANGUAGES.includes(v), `must be ${LANGUAGES.join(' or ')}`],
  ['openaiUrl', (v) => /^https:\/\/[^\s@]+$/.test(v) || /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/[^\s@]*)?$/.test(v), 'must begin with https://, or be http:// on this PC, since a key and what was said go to it'],
  ['editor', (v) => EDITORS.includes(v), `must be one of ${EDITORS.join(', ')}`],
  ['desktop.awaySeconds', (v) => v >= 0, 'must be 0 or more'],
  ['desktop.askSeconds', (v) => v > 0 && v <= 580, 'must be more than 0 and at most 580'],
  ['history.keepDays', (v) => Number.isInteger(v) && v >= 0 && v <= 3650, 'must be a whole number of days (0 to 3650)'],
  ['web.phonePort', (v) => Number.isInteger(v) && v >= 0 && v <= 65535, 'must be a port number (0 to 65535)'],
  ['web.port', (v) => Number.isInteger(v) && v >= 0 && v <= 65535, 'must be a port number (0 to 65535)'],
  ['timeoutsMs.*', (v) => v > 0, 'must be more than 0'],
  ['transcribeClipFraction', (v) => v >= 0 && v <= 1, 'must be between 0 and 1'],
  ['trimStartMs', (v) => v >= 0, 'must be 0 or more'],
  ['minSpeechMs', (v) => v >= 0, 'must be 0 or more'],
  ['cooldownMs', (v) => v >= 0, 'must be 0 or more'],
  ['loudness.highpassHz', (v) => v > 0 && v < 12000, 'must be between 0 and 12000'],
  ['loudness.ratio', (v) => v >= 1, 'must be 1 or more'],
  ['loudness.attackMs', (v) => v > 0, 'must be more than 0'],
  ['loudness.releaseMs', (v) => v > 0, 'must be more than 0'],
  ['loudness.ceiling', (v) => v > 0 && v <= 1, 'must be more than 0 and at most 1'],
  ['loudness.lookaheadMs', (v) => v >= 0, 'must be 0 or more'],
  ['claude.idleMinutes', (v) => v > 0, 'must be more than 0'],
  ['claude.maxSessions', (v) => Number.isInteger(v) && v >= 1 && v <= 8, 'must be a whole number from 1 to 8'],
  ['claude.backgroundIdleMinutes', (v) => v > 0, 'must be more than 0'],
  ['claude.approvalTimeoutSec', (v) => v > 0, 'must be more than 0'],
];

export function defaultConfigFile() {
  return fileURLToPath(new URL('../../config.json', import.meta.url));
}

function merge(defaults, override, at) {
  if (override === null || typeof override !== 'object' || Array.isArray(override)) {
    throw new Error(`config: ${at || 'the file'} must be an object`);
  }
  const out = {};
  for (const key of Object.keys(override)) {
    if (!(key in defaults)) throw new Error(`config: unknown setting ${at ? `${at}.` : ''}${key}`);
  }
  for (const [key, base] of Object.entries(defaults)) {
    const path = at ? `${at}.${key}` : key;
    const value = key in override ? override[key] : base;
    if (Array.isArray(base)) {
      if (!Array.isArray(value) || (value.length === 0 && base.length > 0) || value.some((v) => typeof v !== 'string' || !v)) {
        throw new Error(`config: ${path} must be a list of names`);
      }
      out[key] = [...value];
    } else if (base !== null && typeof base === 'object') {
      out[key] = merge(base, value, path);
    } else {
      if (typeof value !== typeof base || (typeof value === 'number' && !Number.isFinite(value)) || value === '') {
        throw new Error(`config: ${path} must be ${{ number: 'a number', boolean: 'true or false' }[typeof base] ?? 'a non-empty string'}`);
      }
      out[key] = value;
    }
  }
  return out;
}

// Every setting by its dotted name: [[name, value]].
export function leaves(object, prefix = '') {
  return Object.entries(object).flatMap(([key, value]) =>
    value !== null && typeof value === 'object' && !Array.isArray(value) ? leaves(value, `${prefix}${key}.`) : [[`${prefix}${key}`, value]],
  );
}

function check(config) {
  const all = leaves(config);
  for (const [pattern, ok, message] of RULES) {
    const match = new RegExp(`^${pattern.replace('.', '\\.').replace('*', '[^.]+')}$`);
    for (const [path, value] of all) if (match.test(path) && !ok(value)) throw new Error(`config: ${path} ${message} (got ${value})`);
  }
}

// What `walkie config set` writes. It comes after bridge/config.json, which belongs to the checkout.
export const ownConfigFile = (env = process.env) => dataFile('config.json', env);

// file: read before `own`. Naming one alone leaves theirs out, as for a config that is only looked at.
export function loadConfig({ file, own = file === undefined ? ownConfigFile() : null, read = readFileSync } = {}) {
  const readOne = (at) => {
    let text;
    try {
      text = read(at, 'utf8');
    } catch (err) {
      if (err.code !== 'ENOENT') throw new Error(`cannot read the config file ${at} (${err.code ?? 'error'})`);
      return {};
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`config: ${at} is not valid JSON`);
    }
  };
  let config = merge(DEFAULT_CONFIG, readOne(file ?? defaultConfigFile()), '');
  if (own) config = merge(config, readOne(own), '');
  check(config);
  return config;
}
