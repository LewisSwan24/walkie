// What the demo's shop has on GitHub: two issues, one pull request and the checks of the last commit, answered in the form `gh` prints them.
// Nothing is asked of GitHub. The issues lead to things the demo's Claude can do (claude.js).
import { pick } from '../i18n.js';

const day = 86_400_000;
const ago = (days) => new Date(Date.now() - days * day).toISOString();
const by = (login) => ({ login });

const issues = () => [
  {
    number: 12,
    title: pick('过期的账号还能登录', 'Expired accounts can still log in'),
    author: by('front-desk'),
    labels: [{ name: 'bug' }],
    updatedAt: ago(1),
    body: pick('账号到期之后反而能登录，没到期的登不进去。\n\n- [x] 换过浏览器，一样\n- [ ] 手机上还没试\n\n可能是 `src/login.js` 里的判断反了。', 'An account that has run out can log in, and one that has not cannot.\n\n- [x] The same in another browser\n- [ ] Not tried on a phone yet\n\nMaybe the check in `src/login.js` is the wrong way round.'),
    comments: [{ author: by('night-shift'), createdAt: ago(1), body: pick('我这边也是，`npm test` 里有一个测试没过。', 'Same here, and one test of `npm test` fails.') }],
  },
  {
    number: 9,
    title: pick('首页想换个配色', 'New colours for the front page'),
    author: by('window-dresser'),
    labels: [{ name: 'design' }],
    updatedAt: ago(4),
    body: pick('现在的首页太灰了，想换一种。', 'The front page is rather grey. Something else, please.'),
    comments: [],
  },
];
const pulls = () => [
  {
    number: 11,
    title: pick('购物车：刷新后保留商品', 'Cart: keep the items after a reload'),
    author: by('stock-room'),
    isDraft: false,
    mergeable: 'MERGEABLE',
    reviewDecision: '',
    statusCheckRollup: [{ status: 'COMPLETED', conclusion: 'SUCCESS' }],
    updatedAt: ago(2),
    body: pick('把购物车存进 `localStorage`，刷新页面后商品还在。', 'Keeps the cart in `localStorage`, so that a reload does not empty it.'),
    comments: [],
    reviews: [],
    additions: 24,
    deletions: 3,
    changedFiles: 2,
  },
];

// In place of execFile for git/github.js.
export function demoGh(command, args, options, done) {
  const [kind, verb, number] = args;
  const list = kind === 'pr' ? pulls() : issues();
  const found = verb === 'view' ? list.find((i) => String(i.number) === number) : list;
  if (verb === 'view' && !/^\d+$/.test(number)) return void setTimeout(() => done(new Error('no pull requests found for branch "main"'), '', ''), 300); // the shop's own branch has none
  setTimeout(() => (found ? done(null, JSON.stringify(found), '') : done(new Error('not found'), '', 'not found')), 300);
}

// In place of readCi: the checks run for a while after they are first asked about, and then one has failed.
export function demoCi() {
  let since = 0;
  return async () => {
    since ||= Date.now();
    const over = Date.now() - since > 6000;
    const runs = [{ name: 'tests', state: over ? 'failed' : 'running', url: '' }, { name: 'build', state: 'passed', url: '' }];
    return { ok: true, sha: '3f2a9c1', state: over ? 'failed' : 'running', runs };
  };
}
