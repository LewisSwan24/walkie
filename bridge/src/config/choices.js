// How Claude runs in each project, chosen while the bridge runs and kept in the state file: the model, how hard it thinks, and whether it
// plans before it touches anything. What is not chosen is the config's model and Claude Code's own standard. No choice here can loosen what
// has to be approved: the only permission mode there is to pick is plan, which is stricter.
import { strings } from '../i18n.js';
import { OPENAI_VOICES } from '../speech/voices.js';

export const TALKS = ['short', 'normal', 'long']; // how much of an answer is said aloud (claude/voice.js)
export const TONGUES = ['auto', 'zh', 'en']; // the language of what is said aloud
export const COLOURS = ['blue', 'teal', 'purple', 'brown', 'grey', 'olive']; // of the title line on the S3, by number
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

const T = strings({
  low: ['少想', 'Low'],
  medium: ['适中', 'Medium'],
  high: ['多想', 'High'],
  xhigh: ['想得很多', 'Very high'],
  max: ['尽全力', 'Max'],
  standard: ['默认', 'Standard'],
  short: ['一句话', 'One sentence'],
  normal: ['一两句', 'One or two'],
  asSpoken: ['跟着我说的', 'As I speak'],
  long: ['多说几句', 'A few more'],
  blue: ['蓝', 'Blue'],
  teal: ['青', 'Teal'],
  purple: ['紫', 'Purple'],
  brown: ['棕', 'Brown'],
  grey: ['灰', 'Grey'],
  olive: ['橄榄绿', 'Olive'],
});
export const effortName = (effort) => (effort ? T[effort] : T.standard);

export const tongueName = (tongue) => ({ zh: '中文', en: 'English' })[tongue] ?? T.asSpoken;

export const colourName = (colour) => T[colour];

export const talkName = (talk) => T[talk];

// claude-opus-5-5 as Opus 5.5; an alias such as opus as Opus.
export function modelName(model) {
  const m = /^(?:claude-)?([a-z]+)(?:-(\d+)(?:-(\d{1,2}))?)?(?:-\d{8})?$/.exec(model ?? '');
  if (!m) return model ?? '';
  return `${m[1][0].toUpperCase()}${m[1].slice(1)}${m[2] ? ` ${m[2]}${m[3] ? `.${m[3]}` : ''}` : ''}`;
}

export function createChoices({ store, model, models = [] }) {
  const listeners = new Set();
  const offered = [...new Set([model, ...models])];
  const pref = (project, what) => store.pref?.(`${what}:${project}`) ?? null;

  const get = (project) => {
    const chosen = pref(project, 'model');
    const effort = pref(project, 'effort');
    return { model: offered.includes(chosen) ? chosen : model, effort: EFFORTS.includes(effort) ? effort : null, plan: pref(project, 'plan') === true, check: pref(project, 'check') === true, calm: pref(project, 'calm') === true, colour: COLOURS.includes(pref(project, 'colour')) ? pref(project, 'colour') : 'blue', talk: TALKS.includes(pref(project, 'talk')) ? pref(project, 'talk') : 'normal', tongue: TONGUES.includes(pref(project, 'tongue')) ? pref(project, 'tongue') : 'auto', voice: OPENAI_VOICES.includes(pref(project, 'voice')) ? pref(project, 'voice') : null };
  };

  // `patch`: any of {model, effort, plan, check, calm (its answers in the background make no sound), talk, tongue, voice}; effort null is the standard, voice null the one all projects have. `quiet`: the process knows already.
  function set(project, patch, { quiet = false } = {}) {
    if ('model' in patch && !offered.includes(patch.model)) throw new Error(`the model must be one of ${offered.join(', ')}`);
    if ('effort' in patch && patch.effort !== null && !EFFORTS.includes(patch.effort)) throw new Error(`the effort must be one of ${EFFORTS.join(', ')}`);
    if ('plan' in patch && typeof patch.plan !== 'boolean') throw new Error('plan must be true or false');
    if ('check' in patch && typeof patch.check !== 'boolean') throw new Error('check must be true or false');
    if ('calm' in patch && typeof patch.calm !== 'boolean') throw new Error('calm must be true or false');
    if ('talk' in patch && !TALKS.includes(patch.talk)) throw new Error(`talk must be one of ${TALKS.join(', ')}`);
    if ('colour' in patch && !COLOURS.includes(patch.colour)) throw new Error(`the colour must be one of ${COLOURS.join(', ')}`);
    if ('tongue' in patch && !TONGUES.includes(patch.tongue)) throw new Error(`tongue must be one of ${TONGUES.join(', ')}`);
    if ('voice' in patch && patch.voice !== null && !OPENAI_VOICES.includes(patch.voice)) throw new Error('there is no such voice');
    const before = JSON.stringify(get(project));
    for (const [what, value] of Object.entries(patch)) if (['model', 'effort', 'plan', 'check', 'calm', 'talk', 'voice', 'tongue', 'colour'].includes(what)) store.setPref?.(`${what}:${project}`, value ?? '');
    if (!quiet && JSON.stringify(get(project)) !== before) for (const fn of listeners) fn(project, Object.keys(patch));
    return get(project);
  }

  return {
    get,
    set,
    models: () => [...offered],
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
