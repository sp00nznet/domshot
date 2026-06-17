// Example domshot config. Run from the repo root:
//
//   npm install
//   node cli.js example/shots.js          # -> example/out/*.png
//
const path = require('path');

module.exports = {
  url: 'file://' + path.join(__dirname, 'demo.html'),
  out: path.join(__dirname, 'out'),
  width: 1100,
  height: 700,
  backgroundColor: '#0b0c11',
  readySelector: '#app', // each shot reloads; wait for this before driving

  shots: {
    // The default landing state.
    home: async (d) => {
      await d.wait(200);
      await d.shot('home');
    },

    // Drive a global keyboard shortcut, then capture the overlay.
    palette: async (d) => {
      await d.key('k', { ctrl: true, shift: true });
      await d.wait(200);
      await d.type('#palette-input', 'conn');
      await d.wait(150);
      await d.shot('palette');
    },

    // Click a button, then capture the modal it opens.
    settings: async (d) => {
      await d.clickButton('Settings');
      await d.wait(200);
      await d.shot('settings');
    },
  },
};
