// The bridge, its watch and its Claude in this page. It gives the demo's page (bridge/src/demo/page.js) what the server of `walkie demo`
// gives it: a way to press and to say, and the events to draw.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createConsole } from '../bridge/src/console.js';
import { runDemo } from '../bridge/src/demo/demo.js';
import { language } from '../bridge/src/i18n.js';

const events = new EventTarget();
const tell = (name, data) => events.dispatchEvent(Object.assign(new Event(name), { data: JSON.stringify(data) }));
const asked = new URLSearchParams(location.search).get('lang');
const lang = ['zh', 'en'].includes(asked) ? asked : /^zh/i.test(navigator.language) ? 'zh' : 'en';

// The conversation page stands below the watch, in a frame of its own (talk/). Its server is in this page and hands its token to whoever
// asks for `/`, so that is asked for here, with a page that has nothing else in it.
async function openTalk(url) {
  const page = new URL('./page.html', import.meta.url);
  mkdirSync(new URL('.', page), { recursive: true });
  writeFileSync(page, '__TOKEN__');
  const home = globalThis.walkieDemo;
  home.token = await (await fetch(url)).text();
  home.fetch = (path, options) => fetch(new URL(path, url).href, options);
  document.getElementById('talk-frame').src = 'talk/index.html';
}

const started = runDemo({ lang, console: createConsole({ out: () => {} }), onSpeak: (text) => tell('speak', { text, language: language() }) }).then(async (demo) => {
  const { watch, bridge } = demo;
  const about = () => tell('about', { language: language(), talkPage: null });
  watch.on('view', (view) => tell('view', view));
  watch.on('chime', (which) => tell('chime', which));
  watch.on('hush', () => tell('hush', null));
  watch.on('volume', (v) => tell('volume', v));
  bridge.device.on('language', about);
  about();
  tell('view', watch.view());
  await openTalk(bridge.web.url);
  return demo;
});
started.catch((err) => {
  console.error(err);
  document.getElementById('broken').hidden = false;
});

globalThis.walkieDemo = {
  events,
  ready: started,
  async post(route, body) {
    const { watch, talk } = await started;
    if (route === '/key') watch.press(body.key, body.held === true);
    else if (route === '/say') await talk(String(body.text).trim().slice(0, 300));
  },
};
