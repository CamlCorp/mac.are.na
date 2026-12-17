// Copies the app's real screens into site/app/ so the website shows the actual interface:
//   index.html  (the menu bar panel)      + demo-arena.js  stands in for preload.js
//   peek.html   (the corner card)         + demo-peek.js   stands in for peek-preload.js
//   region.html (pick the area to record) + demo-region.js stands in for region-preload.js
//   recbar.html (the Stop bar)            + demo-region.js, and the ✱✱ mark main.js fills in
// Run again after changing any of them:  npm run site
const fs = require('fs');
const path = require('path');
const logo = require('../logo.js');

function copy(file, find, inject, more = (s) => s) {
  const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const out = more(src.replace(find, (m) => m + '\n' + inject));
  if (!out.includes(inject)) throw new Error(`${file} changed shape: ${find} not found`);
  fs.writeFileSync(path.join(__dirname, 'app', file), out);
  console.log(`site/app/${file} updated from ${file}`);
}

// the stand-in has to exist before each screen's own script runs
copy('index.html', '<title>Connect</title>', '<script src="demo-arena.js"></script>',
  (s) => s.replace('<html>', '<html class="site-demo">'));   // the website frame is a fixed panel
copy('peek.html', /<meta http-equiv="Content-Security-Policy"[^>]*>/, '<script src="demo-peek.js"></script>');
copy('region.html', '<title>Record area</title>', '<script src="demo-region.js"></script>');
copy('recbar.html', '<title>Recording</title>', '<script src="demo-region.js"></script>',
  (s) => s.replace('<span id="mark"></span>', `<span id="mark">${logo.svg(11)}</span>`));
