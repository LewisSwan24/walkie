// The scripts a project has of its own, to run from the list on the S3: those of package.json, the targets of a Makefile, and what Rust, Go and Python projects are run with. They are read,
// never run from here: a press asks Claude to run one, and that asks for a yes like anything else.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pick } from '../i18n.js';

const MAX = 30;
const NAME = /^[A-Za-z0-9][\w:.-]{0,60}$/; // nothing that a shell would read as more than a name
const STAYS = /^(?:dev|start|serve|watch|preview)(?:$|[:.-])/; // does not end by itself

const read = (file) => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};

// [{name, command}], in the order of the files.
export function projectScripts(folder) {
  if (!folder) return [];
  const out = [];
  const add = (name, command) => NAME.test(name) && !out.some((s) => s.command === command) && out.length < MAX && out.push({ name, command });
  try {
    const { scripts } = JSON.parse(read(path.join(folder, 'package.json')) || '{}');
    const has = (f) => existsSync(path.join(folder, f));
    const tool = has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : has('bun.lock') || has('bun.lockb') ? 'bun' : 'npm';
    // The ones npm runs by itself around another (pretest, postbuild) are left out.
    for (const name of Object.keys(scripts ?? {})) if (!/^(?:pre|post)/.test(name) || !(name.replace(/^(?:pre|post)/, '') in scripts)) add(name, `${tool} run ${name}`);
  } catch {
    // a package.json that is not JSON has none
  }
  const make = read(path.join(folder, 'Makefile')) || read(path.join(folder, 'makefile'));
  for (const m of make.matchAll(/^([A-Za-z0-9][\w.-]*)\s*:(?!=)/gm)) add(m[1], `make ${m[1]}`);
  const has = (...f) => existsSync(path.join(folder, ...f));
  const own = (name, command) => !out.some((s) => s.name === name) && add(name, command); // a script of their own comes before what is usual
  if (has('Cargo.toml')) {
    if (has('src', 'main.rs')) own('run', 'cargo run');
    own('test', 'cargo test');
    own('build', 'cargo build');
  }
  if (has('go.mod')) {
    if (has('main.go')) own('run', 'go run .');
    own('test', 'go test ./...');
    own('build', 'go build ./...');
  }
  if (has('pytest.ini') || has('conftest.py') || has('tests', 'conftest.py') || /\bpytest\b/.test(read(path.join(folder, 'pyproject.toml')))) own('test', `${has('uv.lock') ? 'uv run' : has('poetry.lock') ? 'poetry run' : 'python -m'} pytest`);
  if (has('manage.py')) own('serve', 'python manage.py runserver');
  if (has('platformio.ini')) own('build', 'pio run');
  return out;
}

// What Claude is asked.
export const runScript = ({ name, command }) =>
  STAYS.test(name) ? pick(`在后台运行 \`${command}\`，启动好了告诉我地址。`, `Run \`${command}\` in the background and tell me the address once it is up.`) : pick(`运行 \`${command}\`，告诉我结果。`, `Run \`${command}\` and tell me the result.`);
