// The choices of a project said aloud: "用 Opus", "多想一会儿", "以后说短一点", "以后用英语回答". Only a sentence that is nothing else counts, and
// the ones that could be about the answer at hand have to begin with "以后" or "from now on", or say what is always so ("回答太长了").
import { colourName, EFFORTS, effortName, modelName, TALKS, talkName, tongueName } from './choices.js';
import { amid, pick } from '../i18n.js';

const MODEL = [/^(?:请)?(?:以后)?(?:都)?(?:换成?|切换?到|切成|改成|改用|用)\s*(?:claude\s*)?(opus|sonnet|haiku|fable)\s*(?:模型|来做|吧)*$/i, /^(?:please )?(?:use|switch to|change to)\s+(?:claude )?(opus|sonnet|haiku|fable)(?: model)?(?: from now on)?$/i];
const NAMES = { 蓝: 'blue', 青: 'teal', 紫: 'purple', 棕: 'brown', 灰: 'grey', 橄榄绿: 'olive', blue: 'blue', teal: 'teal', purple: 'purple', brown: 'brown', grey: 'grey', gray: 'grey', olive: 'olive' };
const COLOUR = [/^(?:以后)?(?:这个|当前)项目(?:的颜色)?(?:用|换成|改成|改用|变成)(蓝|青|紫|棕|灰|橄榄绿)色?$/, /^(?:please )?(?:make|colou?r) this project (blue|teal|purple|brown|gr[ea]y|olive)$/i];
const RULES = [
  [/^(?:以后)?(?:请)?(?:多想(?:一会儿?|一点儿?|一下|想)|(?:想|思考)(?:得)?(?:深|多|久|仔细)一?点)$|^(?:please )?think (?:harder|longer|more|deeper)$/i, { effort: 1 }],
  [/^(?:以后)?(?:请)?(?:少想(?:一会儿?|一点)|想(?:得)?(?:少|浅|快)一?点|别想(?:那么|这么|太)(?:久|多))$|^(?:please )?(?:think less|don't think (?:so|too) (?:long|much|hard))$/i, { effort: -1 }],
  [/^(?:shorter|briefer) answers(?: please)?$/i, { talk: -1 }],
  [/^(?:longer|more detailed) answers(?: please)?$/i, { talk: 1 }],
  [/^(?:please )?(?:answer|answers) in english(?: please)?$/i, { tongue: 'en' }],
  [/^(?:please )?(?:answer|answers) in chinese(?: please)?$/i, { tongue: 'zh' }],
  [/^(?:你的?|这个|这些)?(?:每次)?(?:回答|说得?|讲得?|说话)(?:都|总是)?太(?:长|啰嗦|多)了$|^(?:你)?(?:太)?啰嗦了?$|^your answers are too long$|^you talk too much$/i, { talk: -1 }],
  [/^(?:你的?)?(?:回答|说得?|讲得?|说话)(?:都|总是)?太(?:短|简单|少)了$|^your answers are too short$/i, { talk: 1 }],
  [/^(?:你)?(?:换成|改成|改用|切换到|切到)(?:用)?(?:英语|英文)(?:来)?(?:回答|说|讲|跟我说)$|^switch to (?:speaking )?english$/i, { tongue: 'en' }],
  [/^(?:你)?(?:换成|改成|改用|切换到|切到)(?:用)?(?:中文|普通话|汉语)(?:来)?(?:回答|说|讲|跟我说)$|^switch to (?:speaking )?chinese$/i, { tongue: 'zh' }],
  [/^(?:以后)(?:请)?(?:你)?(?:都)?(?:说|回答|讲)?(?:得)?(?:简?短|简单|简洁|少)一?点$|^from now on,? (?:keep it short|(?:say|talk) less|(?:give me )?shorter answers)$/i, { talk: -1 }],
  [/^(?:以后)(?:请)?(?:你)?(?:都)?(?:说|回答|讲)?(?:得)?(?:详细|长|多|具体)一?点$|^from now on,? (?:(?:say|tell me) more|(?:give me )?longer answers)$/i, { talk: 1 }],
  [/^(?:以后)(?:请)?(?:都)?(?:用|说|讲)(?:英语|英文)(?:回答|说|跟我说)?$|^from now on,? (?:speak|answer in|talk in) english$/i, { tongue: 'en' }],
  [/^(?:以后)(?:请)?(?:都)?(?:用|说|讲)(?:中文|普通话|汉语)(?:回答|说|跟我说)?$|^from now on,? (?:speak|answer in|talk in) chinese$/i, { tongue: 'zh' }],
];

// {model} a name, {effort} or {talk} a step up or down, {tongue}; or null.
const ASK = /^(?:现在|你)?(?:在)?用(?:的)?(?:是)?(?:什么|哪个|哪种)模型$|^(?:现在)?(?:是)?(?:什么|哪个)模型$|^(?:which|what) model (?:is this|are you(?: using)?|do you use|is it)$/i;

export function readChoice(text) {
  const said = String(text ?? '').trim().replace(/[。.!！?？]+$/u, '').replace(/(?:吧|啊|呀|哦)+$/u, '');
  if (ASK.test(said)) return { ask: true };
  for (const p of MODEL) {
    const m = p.exec(said);
    if (m) return { model: m[1].toLowerCase() };
  }
  for (const p of COLOUR) {
    const m = p.exec(said);
    if (m) return { colour: NAMES[m[1].toLowerCase()] };
  }
  return RULES.find(([p]) => p.test(said))?.[1] ?? null;
}

const step = (list, now, by) => list[Math.max(0, Math.min(list.length - 1, list.indexOf(now) + by))];

// Sets it, and gives the sentence that says what holds now. Without a chosen effort Claude Code thinks as hard as it does by itself; a step
// from there begins at the middle.
export function applyChoice(choices, project, wanted) {
  const now = choices.get(project);
  if (wanted.ask) return pick(`${amid(project).trimStart()}用 ${modelName(now.model)}，思考是「${effortName(now.effort)}」${now.plan ? '，先出计划' : ''}。`, `${project} uses ${modelName(now.model)}, thinking is ${effortName(now.effort)}${now.plan ? ', with a plan first' : ''}.`);
  if (wanted.model) {
    const model = choices.models().find((m) => m.toLowerCase().includes(wanted.model));
    if (!model) return pick(`这里没有 ${wanted.model} 可以选。`, `${wanted.model} is not among the models here.`);
    choices.set(project, { model });
    return pick(`${project} 改用 ${modelName(model)} 了。`, `${project} uses ${modelName(model)} now.`);
  }
  if (wanted.effort) {
    const effort = step(EFFORTS, now.effort ?? 'medium', wanted.effort);
    choices.set(project, { effort });
    return pick(`好，思考改成「${effortName(effort)}」。`, `OK, thinking is set to ${effortName(effort)}.`);
  }
  if (wanted.talk) {
    const talk = step(TALKS, now.talk, wanted.talk);
    choices.set(project, { talk });
    return pick(`好，以后说「${talkName(talk)}」。`, `OK: ${talkName(talk)} from now on.`);
  }
  if (wanted.colour) {
    choices.set(project, { colour: wanted.colour });
    return pick(`好，${project} 用${colourName(wanted.colour).replace(/绿?$/, (g) => g || '色')}。`, `OK, ${project} is ${wanted.colour} now.`);
  }
  choices.set(project, { tongue: wanted.tongue });
  return pick(`好，以后用${tongueName(wanted.tongue) === 'English' ? '英语' : '中文'}说。`, `OK, I will speak ${wanted.tongue === 'en' ? 'English' : 'Chinese'}.`);
}
