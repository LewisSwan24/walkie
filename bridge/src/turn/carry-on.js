// When Claude's limit is used up in the middle of something: they are asked once whether it should carry on by itself when the limit resets.
// A yes becomes a reminder like any other (reminders.js), so it can be seen and dropped; what needs approval then is still asked.
import { continueText } from '../claude/manager.js';
import { strings } from '../i18n.js';

const T = strings({
  title: ['额度用完了', 'The limit is used up'],
  text: [(name, at) => `${name} 停在一半。${at} 额度重置后接着做吗？`, (name, at) => `${name} stopped halfway. Carry on when the limit resets at ${at}?`],
  yes: ['到时候接着做', 'Yes, carry on then'],
  no: ['不用', 'No'],
});
const AFTER_MS = 60_000; // past the reset, to be sure of it

export function offerContinue({ manager, reminders, list }) {
  manager.on('failure', (f) => {
    const at = f.kind === 'rate' ? manager.nextReset() : null;
    const project = f.project ?? manager.project();
    if (!at || reminders.list().some((r) => r.project === project && r.about === continueText())) return;
    const time = `${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`;
    list().open(
      () => ({
        title: T.title,
        text: T.text(project, time),
        items: [{ label: T.yes, run: () => void reminders.add(new Date(at.getTime() + AFTER_MS), continueText(), { project }) }, { label: T.no, run: () => {} }],
      }),
      { alone: true },
    );
  });
}
