/**
 * domshot engine — runs as the Electron main process.
 *
 * Loads a built web UI in a headless Electron window, runs a user-supplied
 * "shot script" that drives the real DOM into each state (synthetic key /
 * click / context-menu events), and writes a PNG per state with capturePage().
 *
 * You normally don't invoke this directly — the `domshot` CLI (cli.js) spawns
 * Electron with this file and forwards your config path + shot names. But you
 * can: `electron engine.js <config.js> [shotName ...]`.
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

// --- Headless-friendly switches -------------------------------------------
// capturePage() needs a real backing surface. Electron's Wayland path tends to
// crash in headless/CI boxes, so pin to X11 (works under Xvfb too) and use
// software rendering. The SUID sandbox is disabled by the CLI via env.
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('disable-software-rasterizer');
app.commandLine.appendSwitch('disable-dev-shm-usage');
app.commandLine.appendSwitch('in-process-gpu');
if (process.platform === 'linux') app.commandLine.appendSwitch('ozone-platform', 'x11');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function fail(msg) {
  console.error('domshot: ' + msg);
  process.exit(1);
}

// argv under electron: [electron, engine.js, configPath, ...shotNames]
const configPath = process.argv[2];
if (!configPath) fail('usage: domshot <config.js> [shotName ...]');
const only = process.argv.slice(3).filter((a) => !a.startsWith('-'));

const config = require(path.resolve(configPath));
if (!config || typeof config.shots !== 'object') fail('config must export { shots: {...} }');

const WIDTH = config.width || 1440;
const HEIGHT = config.height || 900;
const OUT = path.resolve(process.env.DOMSHOT_OUT || config.out || 'screenshots');
const READY = config.readySelector || null;
const SETTLE = config.settle != null ? config.settle : 400;

if (!config.url) fail('config must set `url` (e.g. file://… or http://localhost:port)');

// --- The driver handed to each shot ---------------------------------------
function makeDriver(win) {
  const run = (js) => win.webContents.executeJavaScript(js, true);
  const sjson = (v) => JSON.stringify(v);

  const d = {
    /** Pause for `ms` milliseconds. */
    wait,

    /** Evaluate arbitrary JS in the page; returns its (serializable) result. */
    eval: run,

    /** Dispatch a window-level keydown — drives global keyboard shortcuts. */
    key(k, { ctrl = false, shift = false, alt = false, meta = false } = {}) {
      return run(
        `window.dispatchEvent(new KeyboardEvent('keydown',{key:${sjson(k)},ctrlKey:${ctrl},shiftKey:${shift},altKey:${alt},metaKey:${meta},bubbles:true}));`
      );
    },

    /** Click the first element matching `selector`. Returns whether it existed. */
    click(selector) {
      return run(`(()=>{const e=document.querySelector(${sjson(selector)});if(e){e.click();return true}return false})()`);
    },

    /** Click the first `selector` whose textContent contains `text`. */
    clickText(selector, text) {
      return run(`(()=>{const e=[...document.querySelectorAll(${sjson(selector)})].find(x=>(x.textContent||'').includes(${sjson(text)}));if(e){e.click();return true}return false})()`);
    },

    /** Click the <button> whose trimmed text exactly equals `text`. */
    clickButton(text) {
      return run(`(()=>{const e=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${sjson(text)});if(e){e.click();return true}return false})()`);
    },

    /** Fire a right-click on the idx-th match of `selector` (opens context menus). */
    contextMenu(selector, idx = 0) {
      return run(`(()=>{const e=document.querySelectorAll(${sjson(selector)})[${idx}];if(!e)return false;const r=e.getBoundingClientRect();e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:Math.round(r.left+12),clientY:Math.round(r.bottom-8)}));return true})()`);
    },

    /** Set a controlled <input>/<textarea> value (React-aware) and optionally press Enter. */
    type(selector, value, { enter = false } = {}) {
      return run(`(()=>{const e=document.querySelector(${sjson(selector)});if(!e)return false;const proto=e.tagName==='TEXTAREA'?window.HTMLTextAreaElement.prototype:window.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${sjson(value)});e.dispatchEvent(new Event('input',{bubbles:true}));${enter ? `e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));` : ''}return true})()`);
    },

    /** Capture the current frame to `<out>/<name>.png`. */
    async shot(name) {
      const img = await win.webContents.capturePage();
      const file = path.join(OUT, `${name}.png`);
      fs.writeFileSync(file, img.toPNG());
      console.log('  ✓', name, '->', path.relative(process.cwd(), file));
    },
  };
  return d;
}

async function reset(win) {
  win.webContents.reload();
  await new Promise((r) => win.webContents.once('did-finish-load', r));
  if (READY) {
    for (let i = 0; i < 80; i++) {
      const ok = await win.webContents.executeJavaScript(`!!document.querySelector(${JSON.stringify(READY)})`, true).catch(() => false);
      if (ok) break;
      await wait(100);
    }
  }
  await wait(SETTLE);
}

async function main() {
  if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    show: true,
    frame: false,
    backgroundColor: config.backgroundColor || '#000000',
    webPreferences: { backgroundThrottling: false, preload: config.preload ? path.resolve(config.preload) : undefined },
  });
  win.webContents.setBackgroundThrottling(false);
  await win.loadURL(config.url);

  const d = makeDriver(win);
  if (typeof config.setup === 'function') await config.setup(d);

  const names = only.length ? only : Object.keys(config.shots);
  console.log('domshot: capturing', names.join(', '));
  for (const name of names) {
    const fn = config.shots[name];
    if (typeof fn !== 'function') { console.log('  ? unknown shot:', name); continue; }
    try {
      await reset(win);
      await fn(d);
    } catch (e) {
      console.error('  ✗', name, '-', e && e.message);
    }
  }

  win.destroy();
  app.quit();
}

app.whenReady().then(main).catch((e) => fail(e.stack || String(e)));
