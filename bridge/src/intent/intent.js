// What a spoken utterance asks for, and how far a model's answer about it is trusted (spec 6.5).
import { findProject } from '../config/projects.js';
import { hasWords, withoutSounds } from './phrases.js';

export const INTENTS = ['to_claude', 'thanks', 'keep', 'stop', 'continue', 'compact', 'new_session', 'switch_project', 'status', 'pick_up', 'repeat', 'read_full', 'louder', 'quieter', 'mute', 'unmute', 'plan_first', 'no_plan', 'undo', 'digest', 'allowed', 'written', 'timer', 'stopwatch', 'memo', 'queue', 'everyone', 'recap', 'week', 'standup', 'ci', 'brief', 'show_pc', 'copy', 'lock_pc', 'dictate', 'look_up', 'find_code', 'file_log', 'overview', 'keep_phrase', 'faster', 'slower', 'try_copy', 'read_doc', 'saying', 'choose', 'for_all', 'hush', 'help', 'older', 'newer', 'commits', 'ready', 'checkup', 'what_next', 'waiting', 'against', 'stashes', 'remote_news', 'midway', 'versions', 'licences', 'deps', 'env', 'release', 'old_branches', 'loose_ends', 'branches', 'todos', 'open_files', 'checkpoint', 'back_to_checkpoint', 'to_pc', 'test_after', 'no_test_after', 'tests', 'clock', 'battery', 'what_open', 'tighten', 'issues', 'pulls', 'my_pull', 'that_day', 'read_on', 'read_skip', 'read_point', 'read_back', 'to_phone', 'link_code', 'to_file', 'after', 'talk_back', 'branch_talk', 'reminders', 'unremind', 'move_reminder', 'switch_back', 'second', 'how_long', 'spent', 'meeting_over', 'phone_port', 'pc_battery', 'also_for', 'open_web', 'wrong_key', 'port_watch', 'port', 'servers', 'figure', 'watch_setting', 'open_list', 'call_me', 'ask_again', 'name_talk', 'taught', 'any_keys', 'my_rules', 'pc_awake', 'redo', 'never_mind', 'code_block', 'run_how', 'leaving', 'back', 'claude_list', 'did', 'no_sound', 'numbered', 'my_issues', 'my_reviews', 'own_version', 'uses', 'wrong', 'newcomer', 'daily', 'walkie_check', 'snooze', 'stop_reading', 'about_project', 'keys', 'always_allow', 'good_night', 'learn_word', 'memo_answer', 'connection', 'phone_page', 'about_walkie', 'said_last', 'why_stopped', 'context_left', 'unqueue', 'stop_there', 'memo_drop', 'also_called', 'changes', 'remind', 'usage'];

// The strict JSON schema OpenAI is asked to answer with.
export const ANSWER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['intent', 'project', 'text'],
  properties: {
    intent: { type: 'string', enum: INTENTS },
    project: { type: ['string', 'null'] },
    text: { type: 'string' },
  },
};

// The schema Gemini answers with when it hears the audio itself: the transcript comes with the intent.
export function hearSchema(classify) {
  const properties = { transcript: { type: 'STRING' } };
  if (classify) {
    properties.intent = { type: 'STRING', enum: INTENTS };
    properties.project = { type: 'STRING', nullable: true };
    properties.text = { type: 'STRING' };
  }
  return { type: 'OBJECT', properties, required: classify ? ['transcript', 'intent'] : ['transcript'] };
}

// A model's answer as an object: already an object, JSON text, or JSON text in a markdown fence. Anything else is null.
export function parseAnswer(raw) {
  let value = raw;
  if (typeof raw === 'string') {
    const fenced = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/.exec(raw);
    try {
      value = JSON.parse(fenced ? fenced[1] : raw);
    } catch {
      return null;
    }
  }
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

const bare = (s) => s.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');

// True when `text` is `transcript` with at most its filler sounds taken out: a cleaned-up request may drop 嗯 and "um",
// never a word. A model that tidies 不要删除数据库 into 删除数据库 has inverted what they asked for.
export function isCleanup(text, transcript) {
  const a = bare(withoutSounds(text));
  return a !== '' && a === bare(withoutSounds(transcript));
}

// {intent, project, text} that can be acted on, or null when the answer is not one. For to_claude, `text` is the model's
// cleaned-up request when that only removes words from the transcript, and the transcript itself otherwise. A
// switch_project must name a project that exists.
export function validateAnswer(raw, { projects, transcript = '' }) {
  const answer = parseAnswer(raw);
  if (!answer || !INTENTS.includes(answer.intent)) return null;
  if (answer.intent === 'switch_project') {
    const project = findProject(projects, answer.project);
    return project ? { intent: 'switch_project', project: project.name, text: '' } : null;
  }
  if (answer.intent === 'to_claude') {
    const said = transcript.trim();
    const cleaned = typeof answer.text === 'string' ? answer.text.trim() : '';
    const text = cleaned && isCleanup(cleaned, said) ? cleaned : said; // the model's words are only ever their own, minus the sounds
    return hasWords(text) ? { intent: 'to_claude', project: null, text } : null;
  }
  if (['remind', 'second', 'call_me', 'timer', 'stopwatch', 'dictate', 'memo', 'queue', 'show_pc', 'look_up', 'find_code', 'after', 'file_log', 'read_point', 'unremind', 'move_reminder', 'reminders', 'phone_port', 'also_for', 'open_web', 'port_watch', 'port', 'figure', 'watch_setting', 'open_list', 'that_day', 'try_copy', 'read_doc', 'saying', 'choose', 'for_all', 'hush', 'name_talk', 'also_called', 'memo_drop', 'stop_there', 'unqueue', 'learn_word', 'help', 'snooze', 'daily', 'newcomer', 'wrong', 'thanks', 'numbered', 'commits', 'did', 'claude_list', 'allowed', 'run_how', 'code_block', 'my_rules', 'pc_awake'].includes(answer.intent)) return { intent: answer.intent, project: null, text: transcript.trim() }; // the time is read from their own words
  return { intent: answer.intent, project: null, text: '' };
}
