#!/usr/bin/env node
// What the Claude Code plugin in this repository runs (.claude-plugin/plugin.json): `hook` and `mcp` of walkie, and nothing that needs a
// package to be installed. The bridge itself is started from a checkout as before; without one running, both do nothing.
import { hookCommand, hooksInstalled } from '../src/commands/hooks.js';
import { mcpCommand } from '../src/commands/mcp.js';

const [what] = process.argv.slice(2);
if (what === 'mcp') process.exit(await mcpCommand());
// `walkie hooks install` has put the same hooks in the settings: one of the two is enough, or each answer would be told twice.
if (what === 'hook' && !hooksInstalled()) await hookCommand();
process.exit(0);
