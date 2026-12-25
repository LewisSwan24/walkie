// A line that Claude says on the wrist in the middle of a long turn, through the `progress` tool of walkie's MCP server (perm/server.js). It is
// only words: it asks nothing, allows nothing, and may come once a minute in each project. They can switch it off.
import { extractVoice } from '../claude/voice.js';

const APART_MS = 60_000;
const MAX = 160;

export function createProgress({ manager, turn, store, history, now = () => Date.now() }) {
  const last = new Map(); // project -> when the last one was said
  return {
    get: () => store.pref?.('progress') !== false,
    set: (on) => store.setPref?.('progress', on === true),
    // What Claude reads back; it goes on with its work whichever it is.
    say(text, project = manager.project()) {
      const line = extractVoice(String(text ?? '').slice(0, 2000)).voice.slice(0, MAX);
      if (!line) return 'Nothing was said: the text was empty.';
      if (store.pref?.('progress') === false) return 'Not said: the user has switched progress lines off. Do not call this again.';
      if (now() - (last.get(project) ?? -Infinity) < APART_MS) return 'Not said: one was said less than a minute ago. Go on with the work.';
      last.set(project, now());
      history.add('notice', project, line);
      turn().nudge(project === manager.project() ? line : `${project}: ${line}`);
      return 'Said.';
    },
  };
}
