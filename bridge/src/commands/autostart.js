// `walkie autostart on | off`: whether walkie opens when they log in, by one small file of their own: in the Startup folder on Windows, a
// LaunchAgent on a Mac, and an autostart entry on a Linux desktop. Nothing else is touched: deleting that file by hand does the same as off.
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dataFile } from '../config/home.js';
import { UsageError } from '../dev/args.js';
import { pick } from '../i18n.js';

const LAUNCHER = fileURLToPath(new URL('../../../walkie.cmd', import.meta.url));
const BIN = fileURLToPath(new URL('../../bin/walkie.js', import.meta.url));
const LABEL = 'walkie.bridge';

export function parseAutostart(argv) {
  const [action = 'show', ...rest] = argv;
  if (!['on', 'off', 'show'].includes(action) || rest.length) throw new UsageError('walkie autostart is on or off');
  return { command: 'autostart', action };
}

const xml = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// Started by launchd a program has almost no PATH, so it is given the one of now: claude and git are found on it.
const plist = ({ node, bin, log, searched }) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<!-- Written by "walkie autostart on". Delete this file, or run "walkie autostart off", to stop it. -->
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key><array><string>${xml(node)}</string><string>${xml(bin)}</string></array>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>${xml(searched)}</string></dict>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>${xml(log)}</string>
  <key>StandardErrorPath</key><string>${xml(log)}</string>
</dict>
</plist>
`;

// The Exec line of a desktop entry has quoting of its own: a quoted word, with a backslash before ", `, $ and \, and % doubled.
const word = (s) => `"${s.replace(/["`$\\]/g, '\\\\$&').replaceAll('%', '%%')}"`;
const entry = ({ node, bin }) => `[Desktop Entry]
# Written by "walkie autostart on". Delete this file, or run "walkie autostart off", to stop it.
Type=Application
Name=walkie
Exec=${word(node)} ${word(bin)}
Terminal=true
`;

// Where the file goes and what is in it, or null where walkie does not know how.
function plan({ env, platform, launcher, home, node, bin }) {
  if (platform === 'win32') {
    if (!env.APPDATA) return null;
    return {
      file: path.join(env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'walkie-start.cmd'),
      paths: [launcher],
      bad: /["%\r\n]/,
      text: () => `@echo off\r\nrem Written by "walkie autostart on". Delete this file, or run "walkie autostart off", to stop it.\r\nchcp 65001 >nul\r\nif exist "${launcher}" call "${launcher}"\r\n`,
    };
  }
  if (platform === 'darwin') return { file: path.join(home, 'Library', 'LaunchAgents', `${LABEL}.plist`), paths: [node, bin], bad: /[\r\n]/, text: () => plist({ node, bin, log: dataFile('walkie.log', env, { platform, home }), searched: env.PATH ?? '/usr/bin:/bin' }) };
  if (platform === 'linux') return { file: path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'autostart', 'walkie.desktop'), paths: [node, bin], bad: /[\r\n]/, text: () => entry({ node, bin }) };
  return null;
}

export function autostartCommand({ action }, { env = process.env, platform = process.platform, launcher = LAUNCHER, home = homedir(), node = process.execPath, bin = BIN, say = console.log, err = console.error } = {}) {
  const p = plan({ env, platform, launcher, home, node, bin });
  if (!p) {
    err('walkie autostart works on Windows, macOS and Linux desktops');
    return 1;
  }
  try {
    if (action === 'on') {
      const odd = p.paths.find((x) => p.bad.test(x));
      if (odd) throw new Error(`the folder's name cannot be used here: ${odd}`);
      mkdirSync(path.dirname(p.file), { recursive: true });
      if (platform === 'darwin') mkdirSync(path.dirname(dataFile('walkie.log', env, { platform, home })), { recursive: true }); // launchd makes the log, not its folder
      writeFileSync(p.file, p.text());
      say(pick(`好，登录电脑时会打开 walkie（${p.file}）。`, `Done: walkie opens when you log in (${p.file}).`));
    } else if (action === 'off') {
      if (existsSync(p.file)) unlinkSync(p.file);
      say(pick('好，不再自动打开。', 'Done: it no longer opens by itself.'));
    } else say(existsSync(p.file) ? pick('登录电脑时会打开。', 'It opens when you log in.') : pick('不会自动打开。用 walkie autostart on 打开。', 'It does not open by itself. walkie autostart on changes that.'));
    return 0;
  } catch (e) {
    err(`walkie: ${e.message}`);
    return 1;
  }
}
