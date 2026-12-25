// "3000 端口被谁占了", "开着哪些服务": which program of this PC listens on a port. It only looks: ending a program is for them, or for Claude with a yes.
import { execFile } from 'node:child_process';
import { pick, plural, strings } from '../i18n.js';
import { lanAddress } from '../web/phone.js';

const LIMIT = { timeout: 8000, windowsHide: true, maxBuffer: 8 << 20 };
const SHOWN = 20;
// What developers run. The rest of what listens on a PC is the system's own.
const SERVERS = /^(?:node|deno|bun|python[\d.w]*|py|java|javaw|ruby|php|php-cgi|dotnet|go|cargo|docker.*|com\.docker.*|vpnkit.*|postgres|mysqld|mariadbd|redis-server|mongod|nginx|caddy|httpd|apache2?|uvicorn|gunicorn|hugo|ollama|code-tunnel|workerd|esbuild)$/i;
const T = strings({
  openHere: ['在电脑上打开', 'Open it on the PC'],
  openPhone: ['用手机打开', 'Open it on my phone'],
  title: ['开着的服务', 'Running servers'],
  failed: ['我查不到这台电脑的端口。', 'I could not look at the ports of this PC.'],
  none: ['没有看到开着的开发服务。', 'I see no development servers running.'],
  here: ['只有这台电脑能连', 'this PC only'],
  all: ['同一个网络里也能连', 'open to the network'],
  scan: ['用手机相机扫手表上的码。手机要和电脑连同一个 Wi-Fi。', "Scan the code on the watch with your phone. It has to be on the PC's Wi-Fi."],
  noLan: ['电脑没有连上局域网，手机连不过来。', 'The PC is on no local network, so a phone cannot reach it.'],
});

// "三千端口", "端口八零八零": a transcriber writes the number the way it was said.
const HAN = '零一二三四五六七八九';
const digit = (c) => (c === '〇' ? 0 : c === '两' ? 2 : c === '幺' ? 1 : HAN.indexOf(c));
function hanNumber(words) {
  if (!/[十百千万]/.test(words)) return [...words].map(digit).join('');
  let all = 0;
  let part = 0;
  let last = 0;
  for (const c of words) {
    const unit = { 十: 10, 百: 100, 千: 1000 }[c];
    if (unit) part += (last || 1) * unit;
    else if (c === '万') all = (part + last) * 10_000;
    if (c === '万') part = 0;
    last = unit || c === '万' ? 0 : digit(c);
  }
  return String(all + part + last);
}
const HAN_NUMBER = '[零〇幺一二两三四五六七八九十百千万]{2,9}';
export const portDigits = (text) => String(text ?? '').replace(new RegExp(`${HAN_NUMBER}(?=\\s*(?:号)?端口)|(?<=端口\\s*)${HAN_NUMBER}`, 'gu'), (m) => hanNumber(m)).replace(/号端口/g, '端口');

const PORT = [
  /^(?:端口)\s*(\d{2,5})\s*(?:现在)?(?:有人|有程序|有东西)?(?:在)?(?:用|占)(?:着)?(?:吗|没有|没)[。？?！!]*$/,
  /^(\d{2,5})\s*端口\s*(?:现在)?(?:有人|有程序|有东西|有没有人)?(?:在)?(?:用|占|占用)(?:着|了)?(?:吗|没有|没)?[。？?！!]*$/,
  /^(?:帮我)?(?:看看|查一下|看一下)?(?:是)?(?:谁|什么|哪个程序|什么程序)(?:在)?(?:占了|占着|占用了?|用着?|用了)(?:端口)?\s*(\d{2,5})\s*(?:端口)?[。？?！!]*$/,
  /^(?:帮我)?(?:看看|查一下|看一下)?(?:端口)?\s*(\d{2,5})\s*(?:端口)?(?:是|被)?(?:谁|什么|哪个程序|什么程序)(?:在)?(?:占了|占着|占用了?|用着?|用了)?[。？?！!]*$/,
  /^(?:what|who|which program)(?:'s| is)? (?:on|using|running on|listening on|has) (?:port )?(\d{2,5})[.!?]*$/i,
  /^(?:端口)?\s*(\d{2,5})\s*(?:端口)?(?:现在)?(?:是不是)?(?:被|让人)?(?:占用?了?|用了|空着|能用)(?:吗|没有|没)?[。？?！!]*$/,
  /^is (?:port )?(\d{2,5}) (?:free|in use|taken)[.!?]*$/i,
];
// The port a sentence asks about, or null.
export function readPort(text) {
  const said = portDigits(text).trim();
  for (const [i, p] of PORT.entries()) {
    const n = Number(p.exec(said)?.[1]);
    if (!(n > 0 && n < 65536)) continue;
    if (i === 3 && !/端口/.test(said)) continue; // "1024 是什么" is about a number
    return n;
  }
  return null;
}

const CODE = [
  /^(?:给我|显示|看看)?(?:端口)?\s*(\d{2,5})\s*(?:端口)?的?(?:二维码|码)[。！!.]*$/,
  /^(?:我要|我想)?(?:在|用)?手机(?:上)?(?:怎么)?(?:打开|看|连|访问)(?:一下)?(?:端口)?\s*(\d{2,5})\s*(?:端口)?[。？?！!.]*$/,
  /^(?:show (?:me )?(?:the |a )?)?(?:qr )?code for (?:port )?(\d{2,5})[.!]*$/i,
  /^(?:please )?open (?:port )?(\d{2,5}) on my phone[.!]*$/i,
];
// The port that is to be opened on the phone, or null.
export function readPhonePort(text) {
  const said = portDigits(text).trim();
  const n = Number(CODE.map((p) => p.exec(said)?.[1]).find(Boolean));
  return n > 0 && n < 65536 ? n : null;
}

const run = (file, args) =>
  new Promise((resolve, reject) => {
    execFile(file, args, LIMIT, (err, out) => (err && !out ? reject(err) : resolve(String(out))));
  });
const everywhere = (address) => !/^(?:127\.|\[?::1\]?$|localhost$)/.test(address);

export function parseNetstat(out) {
  const rows = [];
  for (const line of out.split(/\r?\n/)) {
    const m = /^\s*TCP\s+(\S+):(\d+)\s+(?:0\.0\.0\.0|\[::\]):0\s+\S+\s+(\d+)\s*$/.exec(line);
    if (m) rows.push({ port: Number(m[2]), pid: Number(m[3]), open: everywhere(m[1]) });
  }
  return rows;
}
export function parseLsof(out) {
  const rows = [];
  let pid = 0;
  let name = '';
  for (const line of out.split('\n')) {
    if (line[0] === 'p') pid = Number(line.slice(1));
    else if (line[0] === 'c') name = line.slice(1);
    else if (line[0] === 'n') {
      const m = /^(.*):(\d+)$/.exec(line.slice(1));
      if (m) rows.push({ port: Number(m[2]), pid, name, open: everywhere(m[1]) });
    }
  }
  return rows;
}

// [{port, pid, name, open}], one for each port and program, by port.
export async function listening({ platform = process.platform, exec = run } = {}) {
  let rows;
  if (platform === 'win32') {
    const [v4, v6, tasks] = await Promise.all([exec('netstat', ['-ano', '-p', 'TCP']), exec('netstat', ['-ano', '-p', 'TCPv6']).catch(() => ''), exec('tasklist', ['/FO', 'CSV', '/NH']).catch(() => '')]);
    const names = new Map([...tasks.matchAll(/^"([^"]+)","(\d+)"/gm)].map((m) => [Number(m[2]), m[1].replace(/\.exe$/i, '')]));
    rows = [...parseNetstat(v4), ...parseNetstat(v6)].map((r) => ({ ...r, name: names.get(r.pid) ?? '' }));
  } else rows = parseLsof(await exec('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpcn']));
  const one = new Map();
  for (const r of rows) {
    const key = `${r.port} ${r.pid}`;
    one.set(key, { ...r, open: r.open || Boolean(one.get(key)?.open) });
  }
  return [...one.values()].sort((a, b) => a.port - b.port);
}

const nameOf = (r) => r.name || pick(`进程 ${r.pid}`, `process ${r.pid}`);

export function createPorts({ list = listening, say = () => {}, own = process.pid, address = lanAddress } = {}) {
  const whose = (r) => (r.pid === own ? 'walkie' : nameOf(r));
  // What can be done with a port that somebody has: rows of the same port, one for each address it is open at. Opening it here is for a key on the watch alone.
  const pageOf = (mine) => () => {
    const { port } = mine[0];
    const open = mine.some((r) => r.open);
    const names = [...new Set(mine.map((r) => pick(`${whose(r)}，进程 ${r.pid}`, `${whose(r)}, process ${r.pid}`)))];
    return {
      title: pick(`${port} 端口`, `Port ${port}`),
      text: [names.join(pick('；', '; ')), open ? T.all : T.here].join('\n'),
      items: [
        { label: T.openHere, wrist: true, run: () => say(pick(`打开 ${port} 端口`, `open port ${port}`)) },
        ...(open ? [{ label: T.openPhone, run: () => say(pick(`用手机打开 ${port} 端口`, `open port ${port} on my phone`)) }] : []),
      ],
    };
  };
  const servers = async () => (await list().catch(() => null))?.filter((r) => r.port >= 1024 && (r.pid === own || SERVERS.test(r.name))) ?? null;
  return {
    // For the page: [{port, name, open}], walkie's own ports left out, or null when they cannot be read.
    rows: async () => (await servers())?.filter((r) => r.pid !== own).map((r) => ({ port: r.port, name: nameOf(r), open: r.open })) ?? null,
    // Who has one port.
    async on(port) {
      const rows = await list().catch(() => null);
      if (!rows) return { voice: T.failed };
      const mine = rows.filter((r) => r.port === port);
      if (!mine.length) return { voice: pick(`${port} 端口空着，没有程序在用。`, `Port ${port} is free.`) };
      const names = [...new Set(mine.map(whose))].join(pick('、', ', '));
      const voice = pick(`${port} 端口是 ${names} 在用。`, `Port ${port} is used by ${names}.`);
      return { voice, page: pageOf(mine) };
    },
    // For a phone in the same network: {voice, code?: {title, url}}. A server that only this PC can reach is said to be one.
    async phone(port) {
      const rows = (await list().catch(() => []))?.filter((r) => r.port === port) ?? [];
      if (!rows.length) return { voice: pick(`${port} 端口没有开，先把服务启动。`, `Nothing runs on port ${port}. Start the server first.`) };
      if (!rows.some((r) => r.open)) return { voice: pick(`${port} 端口只有这台电脑能连。启动时加上 --host，手机才能打开。`, `Only this PC can reach port ${port}. Start the server with --host so that a phone can.`) };
      const ip = address();
      return ip ? { voice: T.scan, code: { title: `${ip}:${port}`, url: `http://${ip}:${port}/` } } : { voice: T.noLan };
    },
    // The servers of a developer: {voice, page?} for `offer` in turn/turn.js.
    async servers() {
      const rows = await servers();
      if (!rows) return { voice: T.failed };
      if (!rows.length) return { voice: T.none };
      const voice = pick(`开着 ${rows.length} 个：${rows.slice(0, 3).map((r) => `${r.port} 是 ${whose(r)}`).join('，')}${rows.length > 3 ? '，还有别的' : ''}。`, `${plural(rows.length, 'server')}: ${rows.slice(0, 3).map((r) => `${r.port} is ${whose(r)}`).join(', ')}${rows.length > 3 ? ' and more' : ''}.`);
      return {
        voice,
        page: () => ({ title: T.title, items: rows.slice(0, SHOWN).map((r) => ({ label: `${r.port}  ${whose(r)}`, detail: r.open ? pick('网络', 'network') : '', open: pageOf([r]) })) }),
      };
    },
  };
}
