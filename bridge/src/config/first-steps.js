// The first things to do with walkie, ticked off as they happen, for the page to show until all are done or they have seen enough of it.
const FRESH_MS = 10_000;

// happened: {watch, say, approve, page, anywhere}: a function each that says whether it has been done.
export function createFirstSteps({ store, happened, now = () => Date.now() }) {
  let kept = { at: -Infinity, list: null };
  const close = () => {
    store.setPref?.('stepsDone', true);
    kept = { at: now(), list: null };
  };
  return {
    // [{id, done}], or null when there is nothing more to show.
    list() {
      if (store.pref?.('stepsDone') === true) return null;
      if (now() - kept.at < FRESH_MS) return kept.list;
      const list = Object.entries(happened).map(([id, did]) => {
        // Once done it stays done: the watch may be off, and the history may have been cleared.
        if (store.pref?.(`step:${id}`) === true) return { id, done: true };
        let done = false;
        try {
          done = did() === true;
        } catch {
          // it cannot be told: not done, as far as walkie knows
        }
        if (done) store.setPref?.(`step:${id}`, true);
        return { id, done };
      });
      kept = { at: now(), list };
      if (list.every((s) => s.done)) close();
      return kept.list;
    },
    close,
  };
}
