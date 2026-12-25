// "用 Opus 再答一遍", "ask Sonnet the same": the last thing they asked goes to another model, for this one answer. Then the project has its own
// model back. The conversation is the same one, so the first answer is known and is put to the test.
import { modelName } from '../config/choices.js';
import { pick } from '../i18n.js';

const ZH = /^(?:请|帮我)?(?:换成?|用|让|叫)\s*(opus|sonnet|haiku|fable|另一个模型|别的模型|个模型)\s*(?:来)?(?:再|重新)(?:回?答|想|看|说|做)(?:一遍|一次|一下|想)?$/iu;
const EN = /^(?:please )?(?:ask|let|have) (opus|sonnet|haiku|fable|another model|a different model) (?:the same(?: thing| question)?|(?:to )?(?:answer|try|think|look)(?: that| it)? again|(?:to )?take another look)$/i;

// {model}: a part of its name, or '' for any other one. null when that is not what they say.
export function readSecond(text) {
  const said = String(text ?? '').trim().replace(/[。.!！?？]+$/u, '');
  const m = ZH.exec(said) ?? EN.exec(said);
  if (!m) return null;
  return { model: /模型|model/i.test(m[1]) ? '' : m[1].toLowerCase() };
}

// send(text): true when Claude has it.
export function createSecond({ manager, choices, history, announce, send, store = null }) {
  const lent = new Map(); // project -> the model to go back to
  const keep = () => store?.setPref?.('lent', JSON.stringify([...lent]));
  const back = (project) => {
    if (!lent.has(project)) return;
    const model = lent.get(project);
    lent.delete(project);
    keep();
    choices.set(project, { model });
  };
  // walkie was closed in the middle of one: the models go back now.
  try {
    for (const [project, model] of JSON.parse(store?.pref?.('lent') || '[]')) if (choices.models().includes(model)) choices.set(project, { model });
  } catch {
    // not a list of ours
  }
  keep();
  manager.on('idle', ({ project } = {}) => back(project ?? manager.project()));
  return async function second(text) {
    const project = manager.project();
    const wanted = readSecond(text)?.model ?? '';
    const now = choices.get(project).model;
    const family = (m) => modelName(m).split(' ')[0]; // "opus" and "claude-opus-5-5" are no second opinion of each other
    const others = choices.models().filter((m) => family(m) !== family(now));
    const model = wanted ? others.find((m) => m.toLowerCase().includes(wanted)) : others[0];
    const last = history.find({ project, kind: 'said', limit: 1 })[0];
    if (manager.overview().some((p) => p.active && p.busy)) return announce(pick('等 Claude 做完这件再说。', 'Wait until Claude is done with this one.'));
    if (!last) return announce(pick('这个项目还没有问过什么。', 'Nothing has been asked in this project yet.'));
    if (!model) return announce(wanted && now.toLowerCase().includes(wanted) ? pick(`现在用的就是 ${modelName(now)}。`, `${modelName(now)} is what answers now.`) : pick('这里没有别的模型可以换。', 'There is no other model to ask here.'));
    choices.set(project, { model });
    const ask = pick(
      `我刚才说的是：\n\n${last.text}\n\n这次由另一个模型来答。先自己重新想一遍，再看上一个回答，说说哪里同意、哪里不同意。不要改文件。`,
      `What I said was:\n\n${last.text}\n\nA different model is answering this time. Think it through yourself first, then look at the previous answer and say where you agree and where you do not. Do not change any files.`,
    );
    if (await send(ask)) {
      lent.set(project, now);
      keep();
    }
    else choices.set(project, { model: now });
  };
}
