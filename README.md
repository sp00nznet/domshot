# domshot

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Runtime: Electron](https://img.shields.io/badge/runtime-Electron-47848F.svg)](https://www.electronjs.org/)

Take **scripted, fake-data screenshots of a real web UI** — headlessly, with no
live backend and no manual clicking. You point domshot at a built front-end,
write a tiny script that drives the actual DOM into each state you want, and it
renders a PNG per state in a headless Electron window.

Built for README/marketing screenshots of apps that are painful to capture by
hand: ones that need real servers, credentials, cloud accounts, or hardware to
look populated. Stub those at the data layer, drive the genuine UI, and the
captures read as real product shots — because every pixel *is* the real UI.

![domshot driving the example app's command palette](docs/demo.png)

_(the shot above is the bundled `example/` — domshot pressed `Ctrl+Shift+K`, typed into the palette, and captured the result.)_

> Originally extracted from the screenshot pipeline of
> [connectty](https://github.com/sp00nznet/connectty), where it regenerates the
> entire README gallery (SSH terminals, SFTP browser, cloud-provider discovery,
> bulk commands, themes, …) from mock data.

## Why not a screen recorder / Playwright?

- **No display server needed.** Runs on a bare CI box (pin `ozone-platform=x11`
  / use `xvfb`); software-rendered, sandbox-free by default.
- **No live backend.** You ship the front-end built against mock data (or inject
  a `preload`), so there's nothing to stand up.
- **It's the real UI.** Unlike a hand-drawn mock, the DOM, CSS, and components
  are exactly what users see. Unlike a recorder, it's deterministic and diffable.

(If you want *fake terminal* stills/GIFs specifically — no real DOM at all — see
the sibling tool [termshot](https://github.com/sp00nznet/termshot).)

## Install

```bash
npm install            # in the repo, or `npm i domshot` once published
```

Needs Electron (pulled in as a dependency). On a headless Linux box, run under a
virtual framebuffer if there's no display: `xvfb-run -a domshot config.js`.

## Use

A **config** is a plain CommonJS module: where the UI lives, how big the window
is, and a map of named **shots**. Each shot is an async function that receives a
**driver** and calls `d.shot(name)` when the screen looks right.

```js
// shots.js
const path = require('path');

module.exports = {
  url: 'file://' + path.join(__dirname, 'dist/index.html'), // or http://localhost:5173
  out: './screenshots',
  width: 1440,
  height: 900,
  readySelector: '#app',   // each shot reloads to a clean slate; wait for this

  shots: {
    home: async (d) => {
      await d.wait(300);
      await d.shot('home');
    },
    palette: async (d) => {
      await d.key('k', { ctrl: true, shift: true });   // global shortcut
      await d.type('.palette-input', 'connect web');   // React-aware input
      await d.wait(150);
      await d.shot('command-palette');
    },
    settings: async (d) => {
      await d.clickButton('Settings');                 // <button> by text
      await d.shot('settings');
    },
  },
};
```

```bash
domshot shots.js                 # capture every shot
domshot shots.js palette home    # just these two
DOMSHOT_OUT=/tmp/x domshot shots.js
```

### Try the example

```bash
npm run example      # drives example/demo.html -> example/out/{home,palette,settings}.png
```

## The driver

Every shot function gets `d`:

| Method | What it does |
|:-------|:-------------|
| `d.wait(ms)` | Pause (let fonts load / animations settle). |
| `d.key(key, {ctrl,shift,alt,meta})` | Dispatch a window-level `keydown` — fires global shortcuts. |
| `d.click(selector)` | Click the first match. |
| `d.clickText(selector, text)` | Click the first match whose text contains `text`. |
| `d.clickButton(text)` | Click the `<button>` whose trimmed text equals `text`. |
| `d.contextMenu(selector, idx?)` | Right-click an element (opens context menus). |
| `d.type(selector, value, {enter})` | Set a controlled `<input>`/`<textarea>` value the React way, optionally pressing Enter. |
| `d.eval(js)` | Run arbitrary JS in the page; returns its result. |
| `d.shot(name)` | Capture the current frame to `<out>/<name>.png`. |

The synthetic events are real DOM events, so framework handlers (React's
delegated listeners, etc.) fire exactly as they do for a user.

## Config reference

| Key | Default | Meaning |
|:----|:--------|:--------|
| `url` | *(required)* | `file://` or `http://` URL of the built UI. |
| `shots` | *(required)* | `{ name: async (d) => {…} }`. |
| `out` | `./screenshots` | Output directory (overridable with `DOMSHOT_OUT`). |
| `width` / `height` | `1440` / `900` | Window (and capture) size in px. |
| `readySelector` | — | Reloaded before each shot; domshot waits for this selector. |
| `settle` | `400` | Extra ms to wait after load/ready. |
| `backgroundColor` | `#000000` | Window background (avoids a white flash). |
| `preload` | — | Path to an Electron preload script — inject mocks/globals *before* the app boots. |
| `setup(d)` | — | Optional async hook run once before any shots. |

## How it works

domshot is a thin, deterministic harness over Electron:

1. The CLI spawns Electron with the engine, setting headless-friendly env
   (`ELECTRON_DISABLE_SANDBOX=1`, `GDK_BACKEND=x11` on Linux).
2. The engine opens one `BrowserWindow` at your size and loads `url`.
3. For each shot it **reloads** to a clean slate, waits for `readySelector`,
   runs your function (which drives the DOM via the driver), and
   `capturePage()`s the result to a PNG.

That's it — no recorder, no headless-Chrome protocol, no flaky waits beyond the
ones you write.

## Getting a populated UI

domshot captures whatever the page shows; making it *look* full is on you. Two
common patterns:

- **Build against mocks.** Have your front-end install a fake data layer when a
  flag is set (e.g. a mock `window.yourApi`), build it, and point `url` at that
  bundle. This is what connectty does.
- **Inject a preload.** Set `preload` to a script that defines the globals/stubs
  your app reads, so you don't have to change the app build at all.

## License

MIT — see [LICENSE](LICENSE).
