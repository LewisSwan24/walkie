// Runs one check of tools/lib/link-check.mjs on the real S3, with the bridge code of a given checkout. tools/hw-usb.mjs calls it for each
// build. It flashes nothing and calls no API; `drops` plays two seconds of a quiet tone.
// Usage: node tools/link-check.mjs opens|drops [--bridge <dir of a checkout>/bridge] [--port COMx] [--runs n]
// The last line is RESULT and the outcome as JSON. Exit code 0 when the check ran, whatever it found; 1 when it could not run.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkDrops, checkOpens } from './lib/link-check.mjs';

const args = process.argv.slice(2);
const flag = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const bridge = path.resolve(flag('--bridge', path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bridge')));
const from = (file) => import(pathToFileURL(path.join(bridge, 'src', file)).href);
const mode = args[0];
if (mode !== 'opens' && mode !== 'drops') {
  console.error('usage: node tools/link-check.mjs opens|drops [--bridge dir] [--port COMx] [--runs n]');
  process.exit(2);
}
try {
  const kit = {
    Link: (await from('link/link.js')).Link,
    TakeCollector: (await from('audio/takes.js')).TakeCollector,
    tone: (await from('audio/tone.js')).tone,
    frame: await from('link/frame.js'),
    messages: await from('link/messages.js'),
  };
  const openPort = (await from('dev/connect.js')).portOpener(flag('--port'));
  const runs = Number(flag('--runs', 0)) || undefined;
  const result = mode === 'opens' ? await checkOpens(kit, openPort, { opens: runs }) : await checkDrops(kit, openPort, { presses: runs });
  console.log(`RESULT ${JSON.stringify(result)}`);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
