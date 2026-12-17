// Renders the app icon from assets/icon.svg ("Folder body, sky", picked on site/icons/) and writes
// assets/icon.png (1024, the Dock icon), assets/icon.icns (every size macOS wants, via iconutil)
// and site/icon.png. The SVG uses gradients, blurs and drop shadows, so it is drawn by Chromium:
// this runs under Electron, in an offscreen window. Run: npm run icon (then npm run brand to put
// the new .icns into the app bundle).
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const SVG = fs.readFileSync(path.join(__dirname, 'assets', 'icon.svg'), 'utf8').replace(/<\?xml[^>]*>\s*/, '');
const page = (n) => 'data:text/html;charset=utf-8,' + encodeURIComponent(
  `<!DOCTYPE html><style>html,body{margin:0;background:transparent;overflow:hidden}svg{display:block;width:${n}px;height:${n}px}</style>${SVG}`);

async function render(win, n) {
  win.setContentSize(n, n);
  await win.loadURL(page(n));
  await new Promise((r) => setTimeout(r, 120));   // let the filters paint
  return (await win.webContents.capturePage({ x: 0, y: 0, width: n, height: n })).resize({ width: n, height: n, quality: 'best' }).toPNG();
}

app.dock?.hide();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, frame: false, transparent: true, useContentSize: true, width: 1024, height: 1024,
                                  webPreferences: { offscreen: true } });
  win.webContents.setFrameRate(60);
  const out = path.join(__dirname, 'assets');
  const big = await render(win, 1024);
  fs.writeFileSync(path.join(out, 'icon.png'), big);
  fs.writeFileSync(path.join(__dirname, 'site', 'icon.png'), big);

  const set = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-icon-')) + '/icon.iconset';
  fs.mkdirSync(set);
  for (const s of [16, 32, 128, 256, 512]) {
    fs.writeFileSync(`${set}/icon_${s}x${s}.png`, await render(win, s));
    fs.writeFileSync(`${set}/icon_${s}x${s}@2x.png`, s * 2 === 1024 ? big : await render(win, s * 2));
  }
  execFileSync('iconutil', ['-c', 'icns', set, '-o', path.join(out, 'icon.icns')]);
  fs.rmSync(path.dirname(set), { recursive: true, force: true });
  console.log('wrote assets/icon.png, assets/icon.icns and site/icon.png from assets/icon.svg');
  app.exit(0);
}).catch((e) => { console.error(e); app.exit(1); });
