#!/usr/bin/env node
// Starts the relay from the environment: PORT (default 8080), HOST (default 0.0.0.0), TRUST_PROXY=1 behind Fly's proxy, MAX_CONNECTIONS,
// MAX_PER_IP, ROOMS (the prints that `walkie relay --room` shows, with commas between; unset serves any room). It logs that rooms were
// joined, with only the first characters of a room id, and once an hour how much was passed on.
import { startRelay } from '../src/server.js';

const env = process.env;
const number = (name, fallback) => {
  const n = Number(env[name] ?? fallback);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a whole number`);
  return n;
};

const only = (env.ROOMS ?? '').split(',').map((r) => r.trim().toLowerCase()).filter(Boolean);
if (only.some((r) => !/^[0-9a-f]{32}$/.test(r))) throw new Error('ROOMS must be what `walkie relay --room` shows, with commas between'); // never open to all by a slip

const relay = await startRelay({
  port: number('PORT', 8080),
  host: env.HOST ?? '0.0.0.0',
  trustProxy: env.TRUST_PROXY === '1',
  maxConnections: number('MAX_CONNECTIONS', 64),
  maxPerIp: number('MAX_PER_IP', 8),
  only,
  log: (line) => console.log(line),
});
console.log(`walkie relay listening on port ${relay.port}${only.length ? `, for ${only.length} room${only.length === 1 ? '' : 's'} only` : ''}`);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await relay.close();
    process.exit(0);
  });
}
