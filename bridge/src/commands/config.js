// `walkie config`: the settings that have no switch on the page, without opening a file. What is set here goes to config.json in walkie's own folder and
// comes after bridge/config.json, which belongs to the checkout: a change there would stop `walkie update`.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DEFAULT_CONFIG, leaves, loadConfig, ownConfigFile } from '../config/config.js';
import { UsageError } from '../dev/args.js';
import { pick } from '../i18n.js';
import { readFlags } from './flags.js';

const HOW = 'walkie config is [list] [--all], get <name>, set <name> <value> or unset <name>';

export function parseConfig(argv) {
  const { words, flags } = readFlags('config', argv, { plain: ['all'] });
  const [action = 'list', name, ...values] = words;
  const fits = { list: !name, get: name && !values.length, set: name && values.length, unset: name && !values.length }[action];
  if (!fits || (flags.all && action !== 'list')) throw new UsageError(HOW);
  return { command: 'config', action, name: name ?? null, values, all: flags.all === true };
}

const show = (v) => (typeof v === 'string' ? v : JSON.stringify(v));
const get = (object, name) => name.split('.').reduce((o, key) => (o !== null && typeof o === 'object' && Object.hasOwn(o, key) ? o[key] : undefined), object);

// The words after the name as the kind of value the setting has.
function valueOf(base, values, name) {
  if (Array.isArray(base)) return values;
  if (values.length > 1) throw new Error(pick(`${name} 只有一个值，有空格的话加上引号`, `${name} takes one value: put it in quotes when it has spaces`));
  const [text] = values;
  if (typeof base === 'number') {
    if (!/^-?\d+(?:\.\d+)?$/.test(text)) throw new Error(pick(`${name} 要填数字`, `${name} takes a number`));
    return Number(text);
  }
  if (typeof base === 'boolean') {
    if (!['true', 'false', 'on', 'off'].includes(text)) throw new Error(pick(`${name} 要填 on 或 off`, `${name} is on or off`));
    return text === 'true' || text === 'on';
  }
  return text;
}

function put(object, name, value) {
  const keys = name.split('.');
  const last = keys.pop();
  let at = object;
  for (const key of keys) at = at[key] ??= {};
  if (value === undefined) delete at[last];
  else at[last] = value;
  // A group with nothing left in it goes too.
  if (keys.length && !Object.keys(at).length) put(object, keys.join('.'), undefined);
}

export function configCommand({ action, name, values, all }, { say = console.log, err = console.error, file = ownConfigFile(), load = loadConfig } = {}) {
  try {
    const known = Object.fromEntries(leaves(DEFAULT_CONFIG));
    if (name && !Object.hasOwn(known, name)) {
      const like = Object.keys(known).filter((k) => k.toLowerCase().includes(name.split('.').at(-1).toLowerCase()));
      throw new Error(`${pick(`没有 ${name} 这个设置`, `there is no setting ${name}`)}${like.length ? pick(`，你要的可能是 ${like.slice(0, 5).join('、')}`, `; did you mean ${like.slice(0, 5).join(', ')}?`) : ''}`);
    }
    if (action === 'list') {
      const now = leaves(load());
      const rows = now.filter(([k, v]) => all || show(v) !== show(known[k]));
      for (const [k, v] of rows) say(`${k} = ${show(v)}${show(v) === show(known[k]) ? '' : pick(`  （默认 ${show(known[k])}）`, `  (default ${show(known[k])})`)}`);
      if (!rows.length) say(pick('都是默认值。加 --all 可以看全部。', 'Everything is as it comes. --all shows them all.'));
      return 0;
    }
    if (action === 'get') {
      say(show(get(load(), name)));
      return 0;
    }
    if (!file) throw new Error(pick('没有地方存设置：%APPDATA% 没有设', 'there is nowhere to keep settings: %APPDATA% is not set'));
    let own = {};
    try {
      own = JSON.parse(readFileSync(file, 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') throw new Error(pick(`${file} 不是有效的 JSON，先改好或者删掉`, `${file} is not valid JSON: mend it or delete it first`));
    }
    const wanted = action === 'set' ? valueOf(known[name], values, name) : undefined;
    if (action === 'unset' && get(own, name) === undefined) {
      say(pick(`${name} 没有另外设过`, `${name} was not set`));
      return 0;
    }
    put(own, name, wanted);
    load({ own: file, read: (f, how) => (f === file ? JSON.stringify(own) : readFileSync(f, how)) }); // throws for a value that will not do, before anything is written
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, `${JSON.stringify(own, null, 2)}\n`);
    renameSync(`${file}.tmp`, file);
    say(`${name} = ${show(get(load(), name))}`);
    say(pick('下次启动 walkie 时生效。', 'It counts from the next start of walkie.'));
    return 0;
  } catch (e) {
    err(`walkie: ${e.message}`);
    return 1;
  }
}
