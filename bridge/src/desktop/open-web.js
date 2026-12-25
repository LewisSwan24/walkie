// "打开 GitHub", "打开 PR", "打开 3000 端口", "打开对话页面": a page of the project's own in the browser of the PC, for when they walk back to it. Only
// these addresses: none is taken from what was said, from an answer or from a file.
import { portDigits } from './ports.js';
import { git } from '../git/changes.js';
import { strings } from '../i18n.js';

const T = strings({
  repo: ['在电脑上打开了项目的页面。', "The project's page is open on the PC."],
  pr: ['在电脑上打开了 PR。', 'The pull request is open on the PC.'],
  page: ['在电脑上打开了对话页面。', "Walkie's page is open on the PC."],
  port: [(p) => `在电脑上打开了 ${p} 端口的页面。`, (p) => `Port ${p} is open in the browser of the PC.`],
  noRemote: ['这个项目没有远端仓库的网页。', 'This project has no page for its remote repository.'],
  noPr: ['这个分支没有 PR，或者没有登录 GitHub 命令行。', 'This branch has no pull request, or the GitHub CLI is not logged in.'],
  noPage: ['对话页面没有开。', "Walkie's page is not open."],
  down: [(p) => `${p} 端口没开，没有页面可看。`, (p) => `Nothing answers on port ${p}.`],
  no: ['这里打不开电脑上的浏览器。', 'The browser of the PC cannot be opened here.'],
});

const OPEN = '(?:请|帮我)?(?:在电脑上|在浏览器里)?(?:打开|开一下)(?:一下)?';
const ON = '(?:在电脑上|在浏览器里)?[。.!！]*';
const WHAT = [
  ['repo', new RegExp(`^${OPEN}(?:这个)?(?:项目的?)?(?:github|gitlab|gitee|仓库)(?:的?(?:页面|网页|主页))?${ON}$`, 'i'), /^(?:please )?open (?:the )?(?:github|gitlab|repo|repository)(?: page)?(?: (?:on the pc|in the browser))?[.!]*$/i],
  ['pr', new RegExp(`^${OPEN}(?:这个|我的|这个分支的)?(?:pr|拉取请求|合并请求)(?:的?(?:页面|网页))?${ON}$`, 'i'), /^(?:please )?open (?:the |my )?(?:pr|pull request)(?: page)?(?: (?:on the pc|in the browser))?[.!]*$/i],
  ['page', new RegExp(`^${OPEN}(?:walkie ?的?|手表的)?(?:对话|walkie ?)(?:的)?(?:页面|网页)${ON}$`, 'i'), /^(?:please )?open (?:the |your )?(?:(?:walkie|conversation)(?:'s)? )?page(?: (?:on the pc|in the browser))?[.!]*$/i],
];
const PORT = [new RegExp(`^${OPEN}(?:端口|localhost[:：]?|本地的?) ?(\\d{2,5}) ?(?:端口)?(?:的?(?:页面|网页))?${ON}$`, 'i'), new RegExp(`^${OPEN}(\\d{2,5}) ?端口(?:的?(?:页面|网页))?${ON}$`, 'i'), /^(?:please )?open (?:port |localhost[: ]?)(\d{2,5})(?: (?:on the pc|in the browser))?[.!]*$/i];

// {what, port?} or null.
export function readOpenWeb(text) {
  const trimmed = String(text ?? '').trim();
  const said = /[\u4e00-\u9fff]/.test(trimmed) ? trimmed.replace(/\s+/g, '') : trimmed;
  const what = WHAT.find(([, zh, en]) => zh.test(said) || en.test(said))?.[0];
  if (what) return { what };
  const port = Number(PORT.map((p) => p.exec(portDigits(said))?.[1]).find(Boolean));
  return port > 0 && port < 65536 ? { what: 'port', port } : null;
}

// The page of a remote as Git writes it, without the name and password that may be in there; null when it is none that a browser can open.
export function webOf(remote) {
  const r = String(remote).trim();
  const m = /^(?:https?:\/\/(?:[^@/]*@)?|ssh:\/\/(?:[^@/]*@)?|(?:[\w.-]+@))([\w.-]+)(?::\d+(?=\/))?[:/]([\w.~/-]+?)(?:\.git)?\/?$/.exec(r);
  return m && !m[2].includes('..') ? `https://${m[1]}/${m[2].replace(/^\//, '')}` : null;
}
const PLAIN = /^https?:\/\/[\w.-]+(?::\d+)?(?:\/[\w.~/-]*)?$/; // nothing in it that a shell would read

// openUrl(url): in the browser, or null where there is none. page(): the address of walkie's own page, or null. gh(folder, args): what `gh` prints.
export function createOpenWeb({ folderOf, openUrl, page, gh, answers }) {
  const go = (url, words) => {
    if (!url || !PLAIN.test(url)) return null;
    openUrl(url);
    return words;
  };
  // Resolves the sentence to say.
  return async (project, { what, port }) => {
    if (!openUrl) return T.no;
    const folder = folderOf(project);
    if (what === 'page') return page() ? (openUrl(page()), T.page) : T.noPage;
    if (what === 'port') return (await answers(port)) ? go(`http://localhost:${port}/`, T.port(port)) : T.down(port);
    if (what === 'pr') return go((await gh(folder, ['pr', 'view', '--json', 'url', '--jq', '.url']).catch(() => '')).trim(), T.pr) ?? T.noPr;
    return go(webOf(await git(folder, ['remote', 'get-url', 'origin']).catch(() => '')), T.repo) ?? T.noRemote;
  };
}
