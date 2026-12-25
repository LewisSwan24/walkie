// A line in plain words under a simple command on the APPROVAL screen: "npm install lodash" installs a package. Only for one command by
// itself that is known here from beginning to end, or a few of those one after another with &&; anything with a pipe, a variable or an option
// that is not listed gets no line at all. The command itself always comes first, and what is dangerous is the business of risk.js.
import { pick } from '../i18n.js';

const HARD = /[|&;<>$`(){}\n\r%^*?\\]/; // more than one plain command, or something the shell would change
const A = String.raw`[^\s"'-][^\s"']*`; // a word that is not an option

const MOST = 4; // commands in a row

const KNOWN = [
  [/^(?:npm|pnpm|yarn|bun) (?:ci|install|i)$/, () => ['安装 package.json 里列的包', 'Installs the packages listed in package.json']],
  [new RegExp(`^(?:npm|pnpm|yarn|bun) (?:install|i|add)(?: (?:-D|--save-dev|--dev))?((?: ${A})+)$`), (m) => [`安装：${m[1].trim()}`, `Installs: ${m[1].trim()}`]],
  [new RegExp(`^(?:npm|pnpm|yarn|bun) (?:uninstall|remove)((?: ${A})+)$`), (m) => [`卸载：${m[1].trim()}`, `Uninstalls: ${m[1].trim()}`]],
  [/^(?:npm|pnpm|yarn|bun) (test|start|(?:run )[\w:.-]+)$/, (m) => [`运行 package.json 里的 ${m[1].replace('run ', '')} 脚本`, `Runs the ${m[1].replace('run ', '')} script in package.json`]],
  [new RegExp(`^pip3? install((?: ${A})+)$`), (m) => [`安装：${m[1].trim()}`, `Installs: ${m[1].trim()}`]],
  [/^git status(?: (?:-s|-sb|--short|--porcelain))?$/, () => ['看哪些文件改了，不会改动什么', 'Looks at which files changed; changes nothing']],
  [new RegExp(`^git (?:diff|log|show)(?: (?:--stat|--staged|--cached|--oneline|-\\d+))*(?: ${A})?$`), () => ['看改动或历史，不会改动什么', 'Looks at changes or history; changes nothing']],
  [new RegExp(`^git add((?: ${A})+| -A| --all)$`), (m) => (m[1].trim().startsWith('-') || m[1].trim() === '.' ? ['把所有改动放进下一次提交', 'Puts every change in the next commit'] : [`放进下一次提交：${m[1].trim()}`, `Puts in the next commit: ${m[1].trim()}`])],
  [/^git commit(?: -a?m (?:"[^"]*"|'[^']*'))$/, () => ['在这台电脑上提交，还没有推送', 'Commits on this PC; nothing is sent yet']],
  [/^git push(?: (?:-u|--set-upstream))?(?: \w[\w./-]*){0,2}$/, () => ['把提交推送到远端', 'Sends the commits to the remote']],
  [new RegExp(`^git pull(?: (?:--rebase|--ff-only))?(?: ${A}){0,2}$`), () => ['从远端拉取并合进当前分支', 'Fetches from the remote and merges it in here']],
  [new RegExp(`^git (?:checkout -b|switch -c) (${A})$`), (m) => [`新建分支 ${m[1]}`, `Makes a branch called ${m[1]}`]],
  [new RegExp(`^git (?:switch) (${A})$`), (m) => [`切换到分支 ${m[1]}`, `Changes to the branch ${m[1]}`]],
  [new RegExp(`^mkdir(?: -p)?((?: ${A})+)$`), (m) => [`新建文件夹：${m[1].trim()}`, `Makes a folder: ${m[1].trim()}`]],
  [new RegExp(`^cd (${A})$`), (m) => [`到 ${m[1]} 里`, `In ${m[1]}`]],
  [new RegExp(`^(?:python3? -m )?pytest(?: (?:-[qvxs]+|--lf|--tb=\\w+))*((?: ${A})*)$`), (m) => [m[1] ? `运行测试：${m[1].trim()}` : '运行全部 Python 测试', m[1] ? `Runs tests: ${m[1].trim()}` : 'Runs all Python tests']],
  [new RegExp(`^node --test((?: ${A})*)$`), (m) => [m[1] ? `运行测试：${m[1].trim()}` : '运行 Node 测试', m[1] ? `Runs tests: ${m[1].trim()}` : 'Runs the Node tests']],
  [new RegExp(`^(?:npx |pnpm exec |yarn )?(?:vitest run|jest)((?: ${A})*)$`), (m) => [m[1] ? `运行测试：${m[1].trim()}` : '运行测试', m[1] ? `Runs tests: ${m[1].trim()}` : 'Runs the tests']],
  [/^(?:npx |pnpm exec |yarn )?tsc(?: --noEmit)(?: -p [\w./-]+)?$/, () => ['检查 TypeScript 类型，不生成代码', 'Checks TypeScript types; builds nothing']],
  [new RegExp(`^(?:npx |pnpm exec |yarn )?eslint((?: ${A})+)$`), (m) => [`检查代码写法：${m[1].trim()}`, `Checks the code: ${m[1].trim()}`]],
  [new RegExp(`^(?:npx |pnpm exec |yarn )?prettier (?:--write|-w)((?: ${A})+)$`), (m) => [`重新排版这些文件：${m[1].trim()}`, `Formats these files: ${m[1].trim()}`]],
  [/^cargo (build|check|test|run|fmt|clippy)(?: --release)?$/, (m) => ({ build: ['编译 Rust 项目', 'Builds the Rust project'], check: ['检查 Rust 代码能不能编译', 'Checks that the Rust code compiles'], test: ['编译并运行 Rust 测试', 'Builds and runs the Rust tests'], run: ['编译并运行这个 Rust 程序', 'Builds and runs this Rust program'], fmt: ['重新排版 Rust 代码', 'Formats the Rust code'], clippy: ['检查 Rust 代码写法', 'Lints the Rust code'] })[m[1]]],
  [/^go (build|test|vet|fmt|mod tidy)(?: \.\/\.\.\.)?$/, (m) => ({ build: ['编译 Go 项目', 'Builds the Go project'], test: ['运行 Go 测试', 'Runs the Go tests'], vet: ['检查 Go 代码', 'Checks the Go code'], fmt: ['重新排版 Go 代码', 'Formats the Go code'], 'mod tidy': ['整理 Go 的依赖列表', 'Tidies the list of Go modules'] })[m[1]]],
  [new RegExp(`^(node|python3?) (${A})((?: [^\\s"']+)*)$`), (m) => [`用 ${m[1].startsWith('p') ? 'Python' : 'Node'} 运行 ${m[2]}`, `Runs ${m[2]} with ${m[1].startsWith('p') ? 'Python' : 'Node'}`]],
  [/^docker compose up(?: -d)?$/, () => ['启动 compose 文件里的容器', 'Starts the containers of the compose file']],
  [/^docker compose (?:down|stop)$/, () => ['停掉 compose 文件里的容器', 'Stops the containers of the compose file']],
  [/^docker (?:ps|images)(?: -a)?$/, () => ['列出容器或镜像，不会改动什么', 'Lists containers or images; changes nothing']],
  [/^gh pr create\b(?: (?:--fill|--draft))*$/, () => ['在 GitHub 上开一个 PR', 'Opens a pull request on GitHub']],
  [/^gh (?:pr|run|issue) (?:list|view|status|checks)(?: \d+)?$/, () => ['看 GitHub 上的情况，不会改动什么', 'Looks at GitHub; changes nothing']],
  [new RegExp(`^git stash(?: push)?$`), () => ['把没提交的改动先收起来', 'Puts uncommitted changes aside']],
  [/^git fetch(?: --all)?(?: --prune)?(?: \w[\w./-]*)?$/, () => ['从远端取新提交，不动现在的文件', 'Gets new commits from the remote; your files stay as they are']],
  [new RegExp(`^git merge (${A})$`), (m) => [`把 ${m[1]} 合进当前分支`, `Merges ${m[1]} into the current branch`]],
  [new RegExp(`^touch((?: ${A})+)$`), (m) => [`新建空文件：${m[1].trim()}`, `Makes empty files: ${m[1].trim()}`]],
  [/^(?:ls|pwd|dir)(?: -[alhtr]+)?$/, () => ['列出文件，不会改动什么', 'Lists files; changes nothing']],
];

// The line, or ''.
export function explain(tool, input) {
  if (tool !== 'Bash' && tool !== 'PowerShell') return '';
  const command = typeof input?.command === 'string' ? input.command.trim() : '';
  if (!command || /[\p{Cc}\p{Cf}]/u.test(command)) return '';
  const parts = command.split(' && ');
  if (parts.length > MOST) return '';
  const said = [];
  for (const part of parts) {
    const known = HARD.test(part) ? null : KNOWN.map(([pattern, words]) => [pattern.exec(part.trim()), words]).find(([m]) => m);
    if (!known) return ''; // one that is not understood: say nothing about the others either
    said.push(known[1](known[0]));
  }
  const [zh, en] = [said.map((s) => s[0]).join('；'), said.map((s) => s[1]).join('; ')];
  return Array.from(zh).length > 60 || en.length > 110 ? '' : pick(`（${zh}）`, `(${en})`);
}
