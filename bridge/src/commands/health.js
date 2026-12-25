// The checks of `walkie doctor` for the page, while the bridge runs: without the ones that ask for what the bridge itself holds (its port, the
// S3's cable), and with what only the bridge knows.
import { loadConfig } from '../config/config.js';
import { damagedFiles, damagedText, lastUnsaved, unsavedText } from '../config/damaged.js';
import { pick } from '../i18n.js';
import { checkClaude, checkConfig, checkGh, checkGit, checkKeys, checkNode, checkPair, checkProjects, checkRelay, checkRules, checkVoice } from './checks.js';

export async function health({ device }) {
  let command;
  try {
    command = loadConfig().claude.command;
  } catch {
    // checkConfig says why
  }
  const d = device.state();
  const watch = d.connected
    ? d.newer
      ? { name: pick('手表', 'Walkie'), ok: null, say: pick(`连上了，固件是 ${d.version}，这里有 ${d.newer}`, `connected; its firmware is ${d.version} and ${d.newer} is here`), fix: pick('插上 USB 线，运行 node tools/flash.mjs', 'Plug in the USB cable and run node tools/flash.mjs') }
      : { name: pick('手表', 'Walkie'), ok: true, say: pick('连上了', 'connected') }
    : { name: pick('手表', 'Walkie'), ok: null, say: pick('没有连上', 'not connected'), fix: pick('插上 USB 线，或者看看手表的 Wi-Fi 和中继设置', "Plug in the cable, or look at the walkie's Wi-Fi and relay settings") };
  const rest = await Promise.all([checkNode, checkConfig, () => checkClaude(command), checkKeys, checkProjects, checkPair, checkRelay, checkRules, checkVoice, checkGit, checkGh].map(async (check) => {
    try {
      return await check();
    } catch (err) {
      return { name: '?', ok: false, say: err.message };
    }
  }));
  const damaged = damagedFiles();
  const lost = lastUnsaved();
  return [watch, ...rest, ...(damaged.length ? [{ name: pick('读不出的文件', 'Damaged files'), ok: false, say: damagedText(damaged) }] : []), ...(lost ? [{ name: pick('存文件', 'Saving'), ok: false, say: unsavedText(lost), fix: pick('先别重启。腾出磁盘空间，下次有改动时会再存一遍', 'Do not restart yet. Make room on the disk: the next change saves it again') }] : [])];
}

// Whether a line says nothing of what was said, asked or answered.
export const mayShare = (l) => !/^\d\d:\d\d:\d\d \[(?:heard|working|reply|compact|approval|queue|notice)\]/.test(l) && /^\d\d:\d\d:\d\d /.test(l);

// The last lines the bridge printed, for the page. What was said and answered is in the history, and is left out of the ones meant to be sent on.
export function createLogbook(size = 300) {
  const lines = [];
  return {
    add(line) {
      lines.push(line);
      if (lines.length > size) lines.shift();
    },
    list: () => [...lines],
    toShare: () => lines.filter(mayShare),
  };
}
