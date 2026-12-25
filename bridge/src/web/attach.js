// What comes with a message from the page: photos, and text files. They go to Claude inside the message, and are kept nowhere by walkie.
import { pick } from '../i18n.js';

export const MAX_FILES = 4;
const MAX_IMAGE = 3_500_000; // bytes; the page makes photos smaller than this before it sends them
const MAX_CHARS = 200_000; // of one text file

const STARTS = [
  ['image/png', (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/gif', (b) => /^GIF8[79]a/.test(b.subarray(0, 6).toString('latin1'))],
  ['image/webp', (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP'],
];

export const pictureType = (bytes) => STARTS.find(([, fits]) => fits(bytes))?.[0] ?? null;

const nameOf = (name) => String(name ?? '').replace(/[\p{Cc}\p{Cf}`]/gu, '').trim().slice(0, 120) || 'file';

// files: [{name, data}] for a picture (base64), [{name, text}] for a text file. Gives the blocks of the message, pictures first.
export function attachments(files) {
  if (files === undefined || files === null) return [];
  if (!Array.isArray(files) || files.length > MAX_FILES) throw new Error(pick(`一次最多 ${MAX_FILES} 个文件`, `at most ${MAX_FILES} files at once`));
  const pictures = [];
  const texts = [];
  for (const file of files) {
    const name = nameOf(file?.name);
    if (typeof file?.data === 'string') {
      const bytes = Buffer.from(file.data, 'base64');
      const type = pictureType(bytes);
      if (!type) throw new Error(pick(`${name} 不是能看的图片`, `${name} is not a picture Claude can look at`));
      if (bytes.length > MAX_IMAGE) throw new Error(pick(`${name} 太大了`, `${name} is too large`));
      pictures.push({ type: 'image', source: { type: 'base64', media_type: type, data: bytes.toString('base64') } });
    } else if (typeof file?.text === 'string') {
      if (file.text.length > MAX_CHARS) throw new Error(pick(`${name} 太长了`, `${name} is too long`));
      if (file.text.includes('\0')) throw new Error(pick(`${name} 不是文字文件`, `${name} is not a text file`));
      const fence = '`'.repeat(Math.max(3, ...[...file.text.matchAll(/`+/g)].map((m) => m[0].length + 1)));
      texts.push({ type: 'text', text: `${name}:\n${fence}\n${file.text}\n${fence}` });
    } else throw new Error(pick(`${name} 用不了`, `${name} cannot be used`));
  }
  return [...pictures, ...texts];
}
