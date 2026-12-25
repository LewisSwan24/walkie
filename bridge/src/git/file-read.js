// One file of a project, to look at on the page: only what its list of files has (git/files.js), so nothing that git ignores, nothing outside the
// folder, and nothing whose name says that it holds a key.
import { realpathSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { pick } from '../i18n.js';
import { pictureType } from '../web/attach.js';

const MOST = 600_000; // bytes
const MOST_PICTURE = 4_000_000;
const SECRET = /(?:^|\/)(?:\.env(?!\.(?:example|sample|template|dist|defaults)$)[^/]*|\.npmrc|\.netrc|id_(?:rsa|ed25519|ecdsa|dsa)|credentials(?:\.json)?|[^/]+\.(?:pem|key|p12|pfx|keystore|jks))$/i;

export const mayHoldKey = (file) => SECRET.test(`/${file}`);

// `src/a.js:12` as an answer writes it -> {file, line}, or null when it is no path. The line may have a column or a range after it.
export function readPlace(text) {
  const m = /^(.+?)(?:(?::|#L)(\d{1,7})(?:[:-]L?\d+)*)?$/.exec(String(text ?? '').trim());
  return m ? { file: m[1].replaceAll('\\', '/').replace(/^\.\//, ''), line: Number(m[2] ?? 0) } : null;
}

// The one of `list` that is meant: the path itself, or the only one that ends with it. Several that do come back as a list.
export function meant(list, file, folder) {
  const root = `${folder.replaceAll('\\', '/').replace(/\/$/, '')}/`;
  const own = file.toLowerCase().startsWith(root.toLowerCase()) ? file.slice(root.length) : file;
  if (list.includes(own)) return own;
  const ends = list.filter((f) => f.toLowerCase().endsWith(`/${own.toLowerCase()}`) || f.toLowerCase() === own.toLowerCase());
  return ends.length === 1 ? ends[0] : ends.length ? ends : null;
}

// A picture as an address that an <img> takes, or null when it is none. As an image an SVG can run nothing and load nothing.
function pictureOf(file, data) {
  const type = pictureType(data) ?? (/\.svg$/i.test(file) && /<svg[\s>]/.test(data.subarray(0, 4000).toString('utf8')) ? 'image/svg+xml' : null);
  return type && data.length <= MOST_PICTURE ? `data:${type};base64,${data.toString('base64')}` : null;
}

// How a picture was at the last commit.
export function pictureBefore(folder, file, { run = execFile } = {}) {
  if (mayHoldKey(file)) return Promise.resolve(null);
  return new Promise((resolve) => {
    run('git', ['show', `HEAD:./${file}`], { cwd: folder, timeout: 15_000, maxBuffer: MOST_PICTURE, encoding: 'buffer', windowsHide: true }, (err, out) => resolve(err ? null : pictureOf(file, Buffer.from(out))));
  });
}

// {file, line, text, image, at}, `at` being where it lies on this PC; a picture has no text, except an SVG. Throws with a reason to show.
export async function readOne({ folder, list, place }) {
  const p = readPlace(place);
  const file = p && meant(list, p.file, folder);
  if (Array.isArray(file)) throw new Error(pick(`有 ${file.length} 个文件叫 ${p.file}：${file.slice(0, 4).join('、')}`, `${file.length} files are called ${p.file}: ${file.slice(0, 4).join(', ')}`));
  if (!file) throw new Error(pick(`这个项目里没有找到 ${p?.file ?? ''}`, `${p?.file ?? 'that'} was not found in this project`));
  if (mayHoldKey(file)) throw new Error(pick('这个文件可能有密钥，不在页面上显示。', 'That file may hold a key, so it is not shown on the page.'));
  const at = path.join(folder, file);
  const from = path.relative(realpathSync(folder), realpathSync(at)); // a link in the project may lead out of it
  if (from.startsWith('..') || path.isAbsolute(from)) throw new Error(pick('这个文件不在项目文件夹里。', 'That file is not inside the project.'));
  const picture = /\.(?:png|jpe?g|gif|webp)$/i.test(file);
  if ((await stat(at)).size > (picture ? MOST_PICTURE : MOST)) throw new Error(pick('这个文件太大了。', 'That file is too large.'));
  const data = await readFile(at);
  const image = pictureOf(file, data);
  if (picture && image) return { file, line: 0, text: null, image, at };
  if (data.subarray(0, 8000).includes(0)) throw new Error(pick('这不是文本文件。', 'That is not a text file.'));
  return { file, line: p.line, image, text: data.toString('utf8').replace(/^\uFEFF/, '').replaceAll('\r\n', '\n'), at };
}
