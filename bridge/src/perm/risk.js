// Tool calls that can lose work or reach far: these are shown in red with what they would do, take two presses of the front key, and are
// asked about even where an allow rule fits. It only ever adds care. It reads the words of a command, so it misses what is well hidden:
// a call without a warning is not a safe one.
import path from 'node:path';
import { strings } from '../i18n.js';

const T = strings({
  remove: ['会删掉文件夹或一批文件', 'Deletes a folder or many files'],
  discard: ['会丢掉还没提交的改动', 'Throws away changes that are not committed'],
  force: ['会改写远端的 Git 记录', "Rewrites the remote's Git history"],
  branch: ['会删掉分支或标签', 'Deletes a branch or a tag'],
  database: ['会删掉或清空数据库的内容', 'Deletes data in a database'],
  disk: ['会动到磁盘或分区', 'Writes to a disk or partition'],
  fetched: ['会运行从网上下载的脚本', 'Runs a script from the internet'],
  publish: ['会公开发布', 'Publishes to everyone'],
  deploy: ['会动到线上的服务', 'Changes a live service'],
  machine: ['会关机、重启或改系统设置', 'Shuts down, restarts or changes the system'],
  secrets: ['会动到密钥或密码文件', 'Touches a file with keys or passwords'],
  outside: ['文件在这个项目外面', 'The file is outside this project'],
  startup: ['会改以后自动运行的东西', 'Changes what runs by itself later'],
});

const COMMANDS = [
  ['remove', /\brm\s+(?:-\S+\s+)*-\S*[rR]/],
  ['remove', /\brm\s+(?:-\S+\s+)*[^\s-]*[*?]/],
  ['remove', /\b(?:remove-item|ri|rm|del|erase|rd|rmdir)\b[^|;&\n]*(?:-r(?:ecurse)?\b|\s\/s\b)/i],
  ['remove', /\bfind\b[^|;&\n]*\s-delete\b|\bfind\b[^|;\n]*-exec\s+rm\b|\bxargs\s+(?:-\S+\s+)*rm\b/],
  ['remove', /\b(?:shutil\.rmtree|rimraf|robocopy\b[^|;&\n]*\/mir)\b/i],
  ['discard', /\bgit\b[^|;&\n]*\s(?:reset\s+(?:\S+\s+)*--hard|clean\s+(?:\S+\s+)*-\w*[fdx]|checkout\s+(?:--\s|\.(?:\s|$)|-f\b)|restore\s+(?!--staged\s+\S+\s*$)|stash\s+(?:drop|clear))/],
  ['force', /\bgit\b[^|;&\n]*\spush\b[^|;&\n]*\s(?:--force\S*|-\w*f\w*|--mirror|\+\S+)/],
  ['force', /\bgit\b[^|;&\n]*\s(?:filter-branch|filter-repo)\b/],
  ['branch', /\bgit\b[^|;&\n]*\s(?:branch\s+(?:\S+\s+)*(?:-D|--delete)|tag\s+(?:\S+\s+)*(?:-d|--delete)|push\b[^|;&\n]*\s(?:--delete|:\S+))/],
  ['database', /\b(?:drop\s+(?:table|database|schema|index|view)|truncate\s+(?:table\s+)?\w|delete\s+from\s+[\w."`[\]]+\s*(?:;|"|'|$))/i],
  ['database', /\b(?:dropdb|flushall|flushdb|migrate\s+reset|db\s+(?:reset|drop)|db:(?:drop|reset))\b/i],
  ['disk', /\b(?:mkfs\S*|diskpart|format-volume|clear-disk|initialize-disk|esptool\S*\s+[^|;&\n]*(?:erase|write)_flash)\b|\bdd\s+[^|;&\n]*\bof=|\bformat\s+[a-z]:/i],
  ['fetched', /\b(?:curl|wget|irm|iwr|invoke-(?:webrequest|restmethod))\b[^;&\n]*\|\s*(?:sudo\s+)?(?:ba|z|da)?(?:sh|iex|invoke-expression|python\d?|node|pwsh|powershell)\b/i],
  ['fetched', /\b(?:iex|invoke-expression)\b/i],
  ['publish', /\b(?:npm|pnpm|yarn|bun|cargo|gem|poetry|uv)\s+(?:\S+\s+)*publish\b|\btwine\s+upload\b|\bgh\s+release\s+(?:create|upload|edit|delete)\b|\bgh\s+repo\s+(?:create|delete|edit|archive)\b|\bdocker\s+push\b/i],
  ['deploy', /\b(?:fly|flyctl|vercel|netlify|wrangler|firebase|railway|heroku|gcloud|az|aws|terraform|pulumi|kubectl|helm)\s+(?:\S+\s+)*(?:deploy|destroy|apply|delete|rm|remove|up|publish|scale|rollback|terminate\S*|secrets?)\b/i],
  ['deploy', /\bvercel\b[^|;&\n]*--prod\b|\bdocker\s+(?:system|volume|image)\s+(?:prune|rm)\b/i],
  ['machine', /\b(?:shutdown|restart-computer|stop-computer|reboot|bcdedit|sc(?:\.exe)?\s+(?:delete|config)|reg(?:\.exe)?\s+(?:add|delete|import)|set-executionpolicy|netsh|icacls|takeown|new-itemproperty|set-itemproperty|runas|sudo)\b/i],
  ['startup', /\b(?:schtasks|register-scheduledtask|crontab|new-service)\b|\bgit\s+config\s+--(?:global|system)\b/i],
  ['secrets', /(?:^|[\s"'=/\\])(?:\.env(?:\.[\w.-]+)?|id_(?:rsa|ed25519|ecdsa)|\.npmrc|\.pypirc|\.netrc|keys\.env|pair\.key|credentials(?:\.json)?)(?=$|[\s"';|&)])/i],
];

const SECRET_FILE = /^(?:\.env(?:\..+)?|id_(?:rsa|ed25519|ecdsa)|\.npmrc|\.pypirc|\.netrc|keys\.env|pair\.key|credentials(?:\.json)?|.+\.(?:pem|key|pfx|p12))$/i;
const EXAMPLE = /\.(?:example|sample|template)$/i;
const STARTUP_PLACE = /(?:^|[\\/])(?:\.git[\\/]hooks|\.husky|\.github[\\/]workflows|\.claude|\.vscode[\\/]tasks\.json|start menu[\\/]programs[\\/]startup)(?:[\\/]|$)/i;
const STARTUP_FILE = /^(?:\.bashrc|\.bash_profile|\.zshrc|\.profile|\.gitconfig|\.mcp\.json|.*profile\.ps1)$/i;
const FILES = new Map([['Write', 'file_path'], ['Edit', 'file_path'], ['MultiEdit', 'file_path'], ['NotebookEdit', 'notebook_path']]);

// What there is to warn about in this call, or null. `folder`: the project's, when it is known.
export function riskOf({ tool, input, folder = null }) {
  const i = input !== null && typeof input === 'object' ? input : {};
  if (tool === 'Bash' || tool === 'PowerShell') {
    const command = typeof i.command === 'string' ? i.command.replace(/[`^\\]\r?\n/g, ' ') : '';
    const kind = COMMANDS.find(([, pattern]) => pattern.test(command))?.[0];
    return kind ? { kind, text: T[kind] } : null;
  }
  if (tool === 'CronCreate') return { kind: 'startup', text: T.startup };
  const key = FILES.get(tool);
  if (!key || typeof i[key] !== 'string' || !i[key]) return null;
  const target = path.resolve(folder ?? '.', i[key]);
  const name = path.basename(target);
  const as = (kind) => ({ kind, text: T[kind] });
  if (SECRET_FILE.test(name) && !EXAMPLE.test(name)) return as('secrets');
  if (STARTUP_PLACE.test(target) || STARTUP_FILE.test(name)) return as('startup');
  if (folder) {
    const rel = path.relative(path.resolve(folder), target);
    if (rel.startsWith('..') || path.isAbsolute(rel)) return as('outside');
  }
  return null;
}
