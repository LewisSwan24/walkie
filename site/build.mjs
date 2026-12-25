// `npm run build`: the demo as a few static files in dist/, for any web server. Everything runs in the visitor's page.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const dist = at('./dist');
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);

const shims = { fs: 'fs', 'fs/promises': 'fs-promises', http: 'http', crypto: 'crypto', zlib: 'zlib', child_process: 'child_process', os: 'small', util: 'small', url: 'small', net: 'small', readline: 'small', 'readline/promises': 'small' };
const packages = { events: 'events', path: 'path-browserify', buffer: 'buffer' };

const { metafile } = await build({
  entryPoints: [at('./entry.js')],
  outfile: at('./dist/demo.js'),
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2023',
  metafile: true,
  legalComments: 'none', // they are in licenses.txt
  inject: [at('./shims/globals.js')],
  alias: { serialport: at('./shims/small.js') },
  plugins: [
    {
      name: 'node-in-a-page',
      setup(b) {
        b.onResolve({ filter: /^node:/ }, async ({ path, resolveDir }) => {
          const name = path.slice(5);
          if (shims[name]) return { path: at(`./shims/${shims[name]}.js`) };
          if (packages[name]) return b.resolve(`${packages[name]}/`.replace('path-browserify/', 'path-browserify'), { resolveDir: at('.'), kind: 'import-statement' });
          return { errors: [{ text: `nothing stands in for ${path}, wanted in ${resolveDir}` }] };
        });
      },
    },
  ],
});

copyFileSync(at('./index.html'), at('./dist/index.html'));
copyFileSync(at('../bridge/src/web/icon.svg'), at('./dist/icon.svg'));
writeFileSync(at('./dist/page.css'), ['../bridge/src/web/page.css', '../bridge/src/demo/demo.css', './site.css'].map((f) => readFileSync(at(f), 'utf8')).join('\n'));

// The conversation page as it is, beside a script that leads its requests to the server in the page around it.
mkdirSync(at('./dist/talk'));
for (const f of ['page.js', 'words.js', 'heard.js', 'markdown.js', 'highlight.js', 'diff.js', 'board.js', 'review.js', 'chart.js', 'timeline.js', 'outline.js', 'palette.js', 'mic.js', 'page.css', 'icon.svg']) copyFileSync(at(`../bridge/src/web/${f}`), at(`./dist/talk/${f}`));
copyFileSync(at('./talk.js'), at('./dist/talk/talk.js'));
const page = readFileSync(at('../bridge/src/web/page.html'), 'utf8')
  .replace(/<link rel="manifest"[^>]*>\n/, '')
  .replace(/(href|src)="\/(?=[a-z])/g, '$1="')
  .replace('<script type="module"', `<meta http-equiv="content-security-policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'">\n<script src="talk.js"></script>\n<script type="module"`);
writeFileSync(at('./dist/talk/index.html'), page);

// What other people wrote and is in demo.js, with their terms.
const used = [...new Set(Object.keys(metafile.inputs).map((p) => /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(p)?.[1]).filter(Boolean))].sort();
const terms = used.map((name) => `${name}\n${'-'.repeat(name.length)}\n${readFileSync(at(`./node_modules/${name}/LICENSE`), 'utf8').trim()}\n`);
writeFileSync(at('./dist/licenses.txt'), `Walkie is under the MIT licence: https://github.com/LewisSwan24/walkie\n\nThis page also holds:\n\n${terms.join('\n\n')}`);
const size = readFileSync(at('./dist/demo.js')).length;
console.log(`dist/ is ready: demo.js is ${Math.round(size / 1024)} KB; with ${used.join(', ')}`);
