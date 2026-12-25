# The demo in a browser

`npm ci` and `npm run build` make `dist/`: the simulated watch, its written Claude and the real bridge, in one page. Nothing is
installed and nothing is sent anywhere. Any web server can hold `dist/`; the workflow "demo page" puts it on GitHub Pages when
somebody starts it by hand.

- `local.js` starts the bridge in the page and hands its events to the page that `walkie demo` uses (`bridge/src/demo/page.js`).
- `talk/` in `dist/` is the bridge's conversation page as it is, in a frame below the watch. `talk.js` leads its requests to the server
  in the page around it.
- `shims/` stands in for the parts of Node that the bridge needs: files in memory, an HTTP server that only this page can reach,
  timers. Other programs are "not installed", but for the part of git that the
  bridge asks for (`git.js`, with the package `diff`): changes, diffs, commits and taking a turn back work as on a PC. The sealed link is left out too:
  the watch is in the same page.
- What other people wrote and is in the page is listed in `dist/licenses.txt`.
