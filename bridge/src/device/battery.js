// How long the S3 still runs, from how fast its battery has gone down while nothing charged it. It says nothing before there is enough to
// go by, and starts over after a charge.
const LEAST_MS = 15 * 60_000;
const LEAST_DROP = 2; // percent
const KEEP_MS = 3 * 3_600_000; // what it did longer ago says little about now

export function createBattery({ now = () => Date.now() } = {}) {
  let samples = []; // [{at, percent}], one for each change
  return {
    take({ battery, charging }) {
      if (charging || (samples.length && battery > samples.at(-1).percent + 1)) samples = [];
      if (charging || !Number.isInteger(battery)) return;
      const at = now();
      if (samples.at(-1)?.percent !== battery) samples.push({ at, percent: battery });
      while (samples.length > 2 && at - samples[0].at > KEEP_MS) samples.shift();
    },
    // Minutes, or null.
    left() {
      const first = samples[0];
      const last = samples.at(-1);
      if (!first || first.percent - last.percent < LEAST_DROP) return null;
      const spent = now() - first.at;
      if (spent < LEAST_MS) return null;
      return Math.round((last.percent * spent) / (first.percent - last.percent) / 60_000);
    },
  };
}
