// "怎么没声音": why walkie is silent. What can simply be put right is, and said out loud, so that they hear that it was.
import { pick } from '../i18n.js';

const LEAST = 1; // of 0 to 4: this and less is hard to hear
const GOOD = 2;

// mute: whether reading out is off. quiet: {active, get, ends} of device/quiet.js. volume: 0 to 4, or null when it is not known. sounds: the S3's own.
// {say, unmute, volume}: what to say, whether to turn reading on, and the volume to set, or null.
export function whySilent({ muted, quiet, volume }) {
  if (quiet?.active()) {
    // Quiet was asked for: it stays until they say otherwise.
    const end = quiet.ends?.();
    const till = end && `${end.getHours()}:${String(end.getMinutes()).padStart(2, '0')}`;
    const { to } = quiet.get();
    const say = end
      ? pick(`你让我安静到 ${till}。说「可以出声了」就提前结束。`, `You asked for quiet until ${till}. Say "speak again" to end it now.`)
      : pick(`现在是每天的安静时段，到 ${to}。说「关掉安静时段」就会出声。`, `These are your quiet hours, until ${to}. Say "turn off quiet hours" to hear me.`);
    return { say, unmute: false, volume: null };
  }
  const low = volume !== null && volume <= LEAST;
  if (!muted && !low) return { say: pick('朗读开着，音量也够，这句就是在出声。还是听不到的话，看看喇叭是不是捂住了。', 'Reading out is on and the volume is up: this is me speaking. If you hear nothing, see whether the speaker is covered.'), unmute: false, volume: null };
  const was = [muted && pick('朗读关着', 'reading out was off'), low && pick('音量太小', 'the volume was too low')].filter(Boolean).join(pick('，', ' and '));
  return { say: pick(`刚才${was}，现在调好了。`, `${was[0].toUpperCase()}${was.slice(1)}. Both are right now.`.replace('Both are', muted && low ? 'Both are' : 'It is')), unmute: muted, volume: low ? GOOD : null };
}
