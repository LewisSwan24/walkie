// The voice answers are read in, chosen on the page and kept in the state file. The providers read it from the config each time they speak,
// so a choice counts from the next sentence.
import { pick, strings } from '../i18n.js';

export const OPENAI_VOICES = ['marin', 'cedar', 'alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer', 'verse'];
export const GEMINI_VOICES = ['Kore', 'Puck', 'Charon', 'Aoede', 'Leda', 'Orus', 'Zephyr', 'Fenrir'];

// A project's own voice is chosen by its OpenAI name; the fallback has one that goes with it, so that projects still differ.
export const geminiVoiceFor = (voice) => GEMINI_VOICES[Math.max(0, OPENAI_VOICES.indexOf(voice)) % GEMINI_VOICES.length];

export const SPEEDS = [0.85, 1, 1.15, 1.3, 1.5];

const STYLES = {
  standard: null,
  calm: { zh: '用平静、温和的普通话说，语速稍慢，句子之间留一点停顿。', en: 'Speak calmly and gently, a little slowly, with a short pause between sentences.' },
  brisk: { zh: '用干脆、利落的普通话说，语速快，不拖长音。', en: 'Speak crisply and fast, without drawing words out.' },
  bright: { zh: '用开朗、有精神的普通话说，像在跟朋友分享好消息。', en: 'Speak brightly and with energy, as if sharing good news with a friend.' },
};
const NAMES = strings({ standard: ['默认', 'Standard'], calm: ['平静', 'Calm'], brisk: ['干脆', 'Brisk'], bright: ['开朗', 'Bright'] });

export function createVoices({ config, store }) {
  const first = { voice: config.voice, geminiVoice: config.geminiVoice, zh: config.ttsInstructions, en: config.ttsInstructionsEn };
  const known = (list, value, fallback) => (list.includes(value) ? value : fallback);

  function apply() {
    config.speed = known(SPEEDS, store.pref?.('speed'), 1);
    config.speakWith = store.pref?.('speakWith') === 'system' ? 'system' : 'auto';
    config.voice = known(OPENAI_VOICES, store.pref?.('openaiVoice'), first.voice);
    config.geminiVoice = known(GEMINI_VOICES, store.pref?.('geminiVoice'), first.geminiVoice);
    const style = STYLES[store.pref?.('voiceStyle')] ?? null;
    config.ttsInstructions = style?.zh ?? first.zh;
    config.ttsInstructionsEn = style?.en ?? first.en;
  }
  apply();

  return {
    get: () => ({ speed: config.speed, speakWith: config.speakWith, openai: config.voice, gemini: config.geminiVoice, style: Object.hasOwn(STYLES, store.pref?.('voiceStyle') ?? '') ? store.pref('voiceStyle') : 'standard' }),
    choices: () => ({ openai: [...new Set([first.voice, ...OPENAI_VOICES])], gemini: [...new Set([first.geminiVoice, ...GEMINI_VOICES])], styles: Object.keys(STYLES).map((id) => ({ id, name: NAMES[id] })) }),
    set({ openai, gemini, style, speakWith, speed }) {
      if (speed !== undefined && !SPEEDS.includes(speed)) throw new Error('there is no such speed');
      if (speed !== undefined) store.setPref?.('speed', speed);
      if (speakWith !== undefined && !['auto', 'system'].includes(speakWith)) throw new Error('auto or system');
      if (speakWith !== undefined) store.setPref?.('speakWith', speakWith);
      if (openai !== undefined && openai !== first.voice && !OPENAI_VOICES.includes(openai)) throw new Error('there is no such voice');
      if (gemini !== undefined && gemini !== first.geminiVoice && !GEMINI_VOICES.includes(gemini)) throw new Error('there is no such voice');
      if (style !== undefined && !Object.hasOwn(STYLES, style)) throw new Error('there is no such style');
      if (openai !== undefined) store.setPref?.('openaiVoice', openai);
      if (gemini !== undefined) store.setPref?.('geminiVoice', gemini);
      if (style !== undefined) store.setPref?.('voiceStyle', style);
      apply();
    },
    // One step faster (1) or slower (-1). False at the end of the scale.
    pace(step) {
      const next = SPEEDS[SPEEDS.indexOf(config.speed) + step];
      if (next === undefined) return false;
      store.setPref?.('speed', next);
      apply();
      return true;
    },
    sample: () => pick('你好，我会这样读 Claude 的回答。刚才的改动已经完成，测试都通过了。', 'Hello, this is how I read answers. The change is done, and all the tests pass.'),
  };
}
