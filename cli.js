#!/usr/bin/env node
/**
 * domshot CLI — spawns Electron with the engine and forwards your config +
 * shot names. Keeps you from having to remember the headless env flags.
 *
 *   domshot <config.js> [shotName ...]
 *
 * Env:
 *   DOMSHOT_OUT          override the output directory
 *   DOMSHOT_SANDBOX=1    keep Electron's SUID sandbox (off by default, since it
 *                        needs a root-owned chrome-sandbox that most dev boxes
 *                        don't have)
 */
const { spawn } = require('child_process');
const path = require('path');

const electron = require('electron'); // resolves to the binary path
const engine = path.join(__dirname, 'engine.js');
const args = process.argv.slice(2);

if (!args.length || args[0] === '-h' || args[0] === '--help') {
  console.log('usage: domshot <config.js> [shotName ...]');
  process.exit(args.length ? 0 : 1);
}

const env = { ...process.env };
if (env.DOMSHOT_SANDBOX !== '1') env.ELECTRON_DISABLE_SANDBOX = '1';
// Electron's Wayland surface path is unreliable headless; X11/Xwayland works.
if (process.platform === 'linux' && !env.GDK_BACKEND) env.GDK_BACKEND = 'x11';

const child = spawn(electron, [engine, ...args], { stdio: 'inherit', env });
child.on('exit', (code) => process.exit(code == null ? 1 : code));
