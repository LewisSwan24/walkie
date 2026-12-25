// `walkie completion powershell|bash|zsh`: a script that has the Tab key complete walkie's commands and their options. It is printed, for them to
// put into their profile; nothing is written.
import { UsageError } from '../dev/args.js';

const SHELLS = ['powershell', 'bash', 'zsh'];
// What comes after each command. walkie.js checks what is really given.
export const WORDS = {
  ask: ['--project', '--wait'],
  autostart: ['on', 'off', 'show'],
  backup: [],
  branch: ['--files', '--json'],
  checkup: ['--staged', '--json'],
  completion: SHELLS,
  config: ['list', 'get', 'set', 'unset', '--all'],
  demo: ['--lang', '--port', '--no-open'],
  doctor: [],
  export: ['--html'],
  find: ['--project'],
  help: ['--all'],
  here: [],
  history: ['--project', '--kind', '--days', '--last', '--save', '--starred', '--follow'],
  hooks: ['install', 'remove', 'show', '--approvals'],
  log: ['--last', '--follow'],
  lost: [],
  notify: ['--project'],
  mcp: [],
  pair: ['--forget', '--port'],
  projects: ['list', 'add', 'new', 'remove', '--name', '--alias'],
  relay: ['--forget', '--pc-only', '--room', '--port'],
  report: ['--days', '--project', '--save'],
  restore: [],
  open: [],
  standup: [],
  checkpoint: [],
  run: ['--ask'],
  rules: ['list', 'on', 'off', 'suggest', 'allow', 'deny', 'remove', '--folder', '--host', '--project', '--for', '--note', '--any'],
  send: ['--wait', '--project', '--file'],
  sentences: [],
  setup: [],
  status: ['--live', '--json', '--short'],
  unlock: [],
  update: [],
  wifi: ['add', 'list', 'remove'],
};

export function parseCompletion(argv) {
  if (argv.length !== 1 || !SHELLS.includes(argv[0])) throw new UsageError(`walkie completion needs one of ${SHELLS.join(', ')}`);
  return { command: 'completion', shell: argv[0] };
}

function powershell() {
  const table = Object.entries(WORDS).map(([name, words]) => `    '${name}' = @(${words.map((w) => `'${w}'`).join(', ')})`).join('\n');
  return `# walkie: Tab completes its commands. Put this into the file that $PROFILE names.
Register-ArgumentCompleter -Native -CommandName walkie, walkie.cmd -ScriptBlock {
  param($word, $ast, $cursor)
  $words = @{
${table}
  }
  $said = @($ast.CommandElements | Select-Object -Skip 1 | ForEach-Object { $_.ToString() })
  $first = $said.Count -eq 0 -or ($said.Count -eq 1 -and $word)
  $from = if ($first) { $words.Keys | Sort-Object } else { $words[$said[0]] }
  $from | Where-Object { $_ -like "$word*" } | ForEach-Object { [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterValue', $_) }
}
`;
}

function bash() {
  const cases = Object.entries(WORDS).filter(([, words]) => words.length).map(([name, words]) => `    ${name}) from="${words.join(' ')}" ;;`).join('\n');
  return `# walkie: Tab completes its commands. Put this into ~/.bashrc.
_walkie() {
  local word="\${COMP_WORDS[COMP_CWORD]}" from=""
  if [ "$COMP_CWORD" -eq 1 ]; then from="${Object.keys(WORDS).join(' ')}"
  else case "\${COMP_WORDS[1]}" in
${cases}
  esac; fi
  COMPREPLY=($(compgen -W "$from" -- "$word"))
}
complete -o default -F _walkie walkie
`;
}

export const completionScript = (shell) => (shell === 'powershell' ? powershell() : shell === 'bash' ? bash() : `autoload -U +X bashcompinit && bashcompinit\n${bash().replace('~/.bashrc', '~/.zshrc')}`);
