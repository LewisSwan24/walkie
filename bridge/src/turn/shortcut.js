// What holding the side key on the clock does: one thing they chose on the page, either a question walkie answers itself or one of their own
// phrases. Nothing until they choose, and it says so.
import { pick, strings } from '../i18n.js';

const T = strings({
  status: ['现在怎么样', 'How it is going'],
  everyone: ['所有项目怎么样', 'How all the projects are doing'],
  ci: ['GitHub 的 CI', 'Checks on GitHub'],
  brief: ['今天有什么', 'What is on today'],
  recap: ['上次说到哪了', 'Where we were'],
  digest: ['今天做了什么', 'What was done today'],
  waiting: ['有什么在等我', 'What waits for me'],
  what_next: ['接下来做什么', 'What next'],
  changes: ['改了什么', 'What changed'],
  checkup: ['项目体检', 'Project check-up'],
  loose_ends: ['有什么没提交的', 'What is not committed'],
  continue: ['继续', 'Go on'],
  back: ['回到上一个项目', 'Back to the last project'],
  unset: ['长按侧面键还没设快捷，在页面的设置里选一个。', 'Holding the side key does nothing yet: choose something in the settings on the page.'],
  noBack: ['还没有上一个项目。', 'There is no last project yet.'],
});
const OWN = ['status', 'everyone', 'ci', 'brief', 'recap', 'digest', 'waiting', 'what_next', 'changes', 'checkup', 'loose_ends', 'continue', 'back'];

// phrases(): the phrases of the project they are in. turn(): the turn.
export function createShortcut({ store, manager, phrases, turn }) {
  let now = manager.project();
  let before = null;
  manager.on('project', ({ name }) => {
    if (name === now) return;
    before = now;
    now = name;
  });
  const get = () => {
    const chosen = store.pref?.('shortcut');
    return typeof chosen === 'string' ? chosen : '';
  };
  return {
    get,
    choices: () => [...OWN.map((id) => ({ id: `@${id}`, name: T[id] })), ...phrases().map((text) => ({ id: text, name: `“${text}”` }))],
    set(id) {
      if (id !== '' && !(id.startsWith('@') && OWN.includes(id.slice(1))) && !phrases().includes(id)) throw new Error(pick('没有这一项', 'there is no such thing to choose'));
      store.setPref?.('shortcut', id);
    },
    press() {
      const id = get();
      if (!id) return turn().announce(T.unset);
      if (id === '@back') return before ? turn().run({ intent: 'switch_project', project: before, text: '' }) : turn().announce(T.noBack);
      if (id.startsWith('@')) return turn().run({ intent: id.slice(1), project: null, text: '' });
      return turn().phrase(id);
    },
  };
}
