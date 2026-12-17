// Takes the hero screenshot for the website (site/desk.png): a Mac screen, to scale (real point
// sizes, cut to the pane's shape), built from the desktop scene in site/desk-scene.html (menu bar,
// desktop files, dock, the real panel; not linked from the site) and staged mid-capture, at 2×.
// Needs the site served locally (http://127.0.0.1:5180/site/).
// Run: npx electron design/shoot-desk.js [url]
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const URL = process.argv.find((a) => /^https?:/.test(a)) || 'http://127.0.0.1:5180/site/desk-scene.html';
const OUT = path.join(__dirname, '..', 'site', 'desk.png');
// The screen is shot at real Mac point sizes (a 14" MacBook Pro is 982pt tall) but cut to the
// shape of the website's pane (about 799 × 753 at a 1317px-wide window), so the pane shows all of
// it: the dock centred, the file at the left, the panel at the right under its menu bar icon.
const SH = 982, SW = Math.round(SH * 799 / 753), Z = 2;
const FILE_LEFT = 28;   // the desktop file, left-aligned
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.dock?.hide();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: SW * Z, height: SH * Z, useContentSize: true,
                                  webPreferences: { offscreen: true, zoomFactor: Z } });
  win.webContents.setFrameRate(30);
  // the local feedback toolbar (agentation) loads on localhost: keep it out of the shot
  win.webContents.session.webRequest.onBeforeRequest({ urls: ['*://*/*agentation*'] }, (_, cb) => cb({ cancel: true }));
  await win.loadURL(URL);
  win.webContents.setZoomFactor(Z);   // Electron remembers zoom per site; set it every time
  await wait(2500);   // fonts, images, and the panel's channel list
  await win.webContents.executeJavaScript(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const desk = document.getElementById('desk');
    // the desktop becomes the whole screen, at its real size
    Object.assign(desk.style, { position: 'fixed', left: 0, top: 0, width: '${SW}px', height: '${SH}px', minHeight: 0,
                                borderRadius: 0, boxShadow: 'none', zIndex: 9999 });
    window.scrollTo(0, 0);
    // the panel sits where the app puts it, all the way right under its menu bar icon
    // (site/desk-scene.html already places both there: right 18pt, the icon centred over it)
    // one file on the desktop, picked, at the left
    desk.querySelectorAll('.file').forEach((f) => {
      if (f.dataset.src !== 'art.jpg') return f.remove();
      f.classList.add('sel');
      Object.assign(f.style, { left: '${FILE_LEFT}px', top: '96px' });
    });
    // the dock with mac.are.na in the middle, right under the centre of the screen
    const dock = desk.querySelector('.dock'), icons = [...dock.querySelectorAll('i')];
    const me = icons.find((i) => i.dataset.name === 'mac.are.na');
    dock.insertBefore(me, icons.find((i) => i.dataset.name === 'Notes'));
    const r = me.getBoundingClientRect();
    dock.style.transform = 'translateX(calc(-50% + ' + (${SW} / 2 - (r.left + r.width / 2)) + 'px))';
    // the panel mid-capture: the poster dropped in, "Arabic" typed, Arabic Type picked
    const p = desk.querySelector('.real').contentWindow;
    const art = new URL('art.jpg', location.href).href;
    p.addMedia([{ kind: 'image', url: art, preview: art }]);
    await sleep(400);
    const q = p.document.getElementById('q');
    q.focus(); q.value = 'Arabic'; q.dispatchEvent(new p.InputEvent('input', { bubbles: true }));
    await sleep(900);
    const row = [...p.document.querySelectorAll('.row')].find((el) => el.offsetParent && /Arabic Type/.test(el.textContent));
    row?.dispatchEvent(new p.MouseEvent('mousedown', { bubbles: true }));
    row?.click();
    await sleep(900);
  })()`);
  await wait(400);
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: SW * Z, height: SH * Z });
  fs.writeFileSync(OUT, img.toPNG());
  // bump the image's ?v= on the page so browsers fetch the new still instead of a cached one
  const PAGE = path.join(__dirname, '..', 'site', 'index.html');
  fs.writeFileSync(PAGE, fs.readFileSync(PAGE, 'utf8').replace(/src="desk\.png(\?v=\d+)?"/, `src="desk.png?v=${Date.now()}"`));
  console.log(`wrote ${path.relative(process.cwd(), OUT)} (${img.getSize().width}×${img.getSize().height})`);
  app.exit(0);
}).catch((e) => { console.error(e); app.exit(1); });
