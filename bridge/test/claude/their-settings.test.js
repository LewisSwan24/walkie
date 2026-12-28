import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { theirSettings } from '../../src/claude/their-settings.js';

function world(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'walkie-trust-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const env = { CLAUDE_CONFIG_DIR: path.join(root, 'config') };
  const write = (name, text) => (mkdirSync(path.dirname(path.join(root, name)), { recursive: true }), writeFileSync(path.join(root, name), JSON.stringify(text)));
  const trust = (...folders) => write('config/.claude.json', { projects: Object.fromEntries(folders.map((f) => [path.join(root, f).replaceAll('\\', '/'), { hasTrustDialogAccepted: true }])) });
  const git = (folder, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd: path.join(root, folder), stdio: 'ignore' });
  return { root, write, trust, git, untrusted: (folder) => theirSettings(path.join(root, folder), env).untrusted, hooksOff: (folder) => theirSettings(path.join(root, folder), env).hooksOff };
}

test('a project that brings settings counts as trusted only after a yes in a terminal; one that brings none needs no trust', (t) => {
  const w = world(t);
  mkdirSync(path.join(w.root, 'plain'));
  assert.equal(w.untrusted('plain'), false);
  w.write('shop/.claude/settings.json', {});
  assert.equal(w.untrusted('shop'), true);
  w.trust('other');
  assert.equal(w.untrusted('shop'), true);
  w.trust('shop');
  assert.equal(w.untrusted('shop'), false);
});

test('trust is that of the repository: its folders and its worktrees have it, a repository inside a trusted folder has not', (t) => {
  const w = world(t);
  w.write('work/shop/part/.claude/settings.json', {});
  w.git('work/shop', 'init', '-q');
  w.trust('work');
  assert.equal(w.untrusted('work/shop/part'), true);
  w.trust('work/shop');
  assert.equal(w.untrusted('work/shop/part'), false);
  w.git('work/shop', 'commit', '-q', '--allow-empty', '-m', 'x');
  w.git('work/shop', 'worktree', 'add', '-q', '../../copy');
  w.write('copy/part/.claude/settings.json', {}); // written, not checked out: a global gitignore may leave .claude out
  assert.equal(w.untrusted('copy/part'), false);
  w.trust('work');
  assert.equal(w.untrusted('copy/part'), true);
  w.write('work/loose/.claude/skills/s.json', {});
  assert.equal(w.untrusted('work/loose'), false); // no repository: the trust of the folder above covers it
});

test('skills count wherever Claude Code finds them: over the project up to the top of the repository, and in a folder further down', (t) => {
  const w = world(t);
  w.write('mono/app/a.json', {});
  w.write('mono/packages/one/.claude/skills/s/SKILL.json', {});
  w.git('mono', 'init', '-q');
  assert.equal(w.untrusted('mono'), true, 'not added yet');
  w.git('mono', 'add', '-A', '-f');
  assert.equal(w.untrusted('mono'), true);
  assert.equal(w.untrusted('mono/app'), false, 'beside the project');
  w.git('mono', 'rm', '-r', '-q', '-f', 'packages');
  assert.equal(w.untrusted('mono'), false);
  for (const name of ['packages/two/.claude/skills', 'packages/two/.claude']) { // links that were committed; this PC may not make links itself
    w.git('mono', 'update-index', '--add', '--cacheinfo', `120000,${execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd: path.join(w.root, 'mono'), input: '../../elsewhere' }).toString().trim()},${name}`);
    assert.equal(w.untrusted('mono'), true, name);
    w.git('mono', 'rm', '-q', '--cached', name);
  }
  w.write('mono/packages/three/.Claude/Skills/s/SKILL.json', {});
  assert.equal(w.untrusted('mono'), true, 'the same folder on Windows and macOS');
  rmSync(path.join(w.root, 'mono/packages'), { recursive: true });
  w.write('mono/.claude/commands/c.json', {});
  assert.equal(w.untrusted('mono/app'), true);
  w.trust('mono');
  assert.equal(w.untrusted('mono/app'), false);
  w.write('zip/app/deep/.claude/skills/s/SKILL.json', {}); // no repository
  assert.equal(w.untrusted('zip/app'), true);
  w.write('zip2/.claude/skills/s/SKILL.json', {});
  mkdirSync(path.join(w.root, 'zip2/app'));
  assert.equal(w.untrusted('zip2/app'), true);
  w.write('.claude/skills/mine/SKILL.json', {}); // in the folder over their settings: their own
  mkdirSync(path.join(w.root, 'loose'));
  assert.equal(w.untrusted('loose'), false);
});

test('hooks that are off are seen in their settings and in a trusted project, and a broken file is none', (t) => {
  const w = world(t);
  w.write('shop/.claude/settings.json', { disableAllHooks: true });
  assert.equal(w.hooksOff('shop'), false); // left out as a whole
  w.trust('shop');
  assert.equal(w.hooksOff('shop'), true);
  w.write('config/settings.json', { disableAllHooks: true });
  mkdirSync(path.join(w.root, 'plain'));
  assert.equal(w.hooksOff('plain'), true);
  writeFileSync(path.join(w.root, 'config/settings.json'), '{ "disableAllHooks": tr');
  assert.equal(w.hooksOff('plain'), false);
});
