// Where walkie keeps what belongs to this person and not to the repository: %APPDATA%\walkie on Windows, ~/Library/Application Support/walkie
// on a Mac, and $XDG_CONFIG_HOME/walkie or ~/.config/walkie elsewhere.
import { homedir } from 'node:os';
import path from 'node:path';

// The path of `name` in it, or null on a Windows without %APPDATA%.
export function dataFile(name, env = process.env, { platform = process.platform, home = homedir() } = {}) {
  if (env.APPDATA) return path.join(env.APPDATA, 'walkie', name);
  if (platform === 'win32') return null;
  const base = platform === 'darwin' ? path.join(home, 'Library', 'Application Support') : env.XDG_CONFIG_HOME || path.join(home, '.config');
  return path.join(base, 'walkie', name);
}
