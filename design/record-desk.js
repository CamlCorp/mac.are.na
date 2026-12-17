// Records the hero animation for the website (site/desk.mp4, plus site/desk.png as its poster):
// on a Mac screen at real point sizes (cut to the hero pane's shape), the pointer clicks
// mac.are.na in the dock, the panel drops from the menu bar, the poster is dragged in, "Ara" is
// typed, Arabic Type is picked and Connect is clicked. It drives the real panel in
// site/desk-scene.html (not linked from the site). Needs the site served locally and ffmpeg.
// Run: npx electron design/record-desk.js [url]
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const URL = process.argv.find((a) => /^https?:/.test(a)) || 'http://127.0.0.1:5180/site/desk-scene.html';
const SITE = path.join(__dirname, '..', 'site');
// a 14" MacBook Pro is 982pt tall; the width is the hero pane's shape (about 799 × 753)
const SH = 982, SW = Math.round(SH * 799 / 753), Z = 1.5, FPS = 30;
const W = 2 * Math.round(SW * Z / 2), H = 2 * Math.round(SH * Z / 2);   // even: h.264 needs it
const FILE_LEFT = 28;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// everything that happens on screen, run inside the page; resolves when the story is over
const STORY = `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ease = (t) => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  const tween = (ms, fn) => new Promise((done) => { const t0 = performance.now();
    const step = (now) => { const t = Math.min(1, (now - t0) / ms); fn(ease(t)); t < 1 ? requestAnimationFrame(step) : done(); };
    requestAnimationFrame(step); });
  const desk = document.getElementById('desk');
  Object.assign(desk.style, { position: 'fixed', left: 0, top: 0, width: '${SW}px', height: '${SH}px', minHeight: 0,
                              borderRadius: 0, boxShadow: 'none', zIndex: 9999 });
  window.scrollTo(0, 0);
  // one file, at the left; mac.are.na in the middle of the dock, under the centre of the screen
  const files = [...desk.querySelectorAll('.file')];
  const file = files.find((f) => f.dataset.src === 'art.jpg');
  files.forEach((f) => f !== file && f.remove());
  Object.assign(file.style, { left: '${FILE_LEFT}px', top: '96px' });
  const dock = desk.querySelector('.dock'), icons = [...dock.querySelectorAll('i')];
  const me = icons.find((i) => i.dataset.name === 'mac.are.na');
  dock.insertBefore(me, icons.find((i) => i.dataset.name === 'Notes'));
  { const r = me.getBoundingClientRect(); dock.style.transform = 'translateX(calc(-50% + ' + (${SW} / 2 - (r.left + r.width / 2)) + 'px))'; }
  // the panel starts closed
  const frame = desk.querySelector('.real'), p = frame.contentWindow;
  frame.classList.add('off');
  p.arena.resizeBy = () => {};   // keep the panel one size through the take

  // the pointer: a plain black arrow with a white edge
  const cur = document.createElement('div');
  cur.innerHTML = '<svg width="22" height="30" viewBox="0 0 22 30"><path d="M1.5 1.5v23.2l5.6-5.4 3.7 8.6 4-1.8-3.6-8.4h7.9z" fill="#000" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  Object.assign(cur.style, { position: 'absolute', zIndex: 20, pointerEvents: 'none', transformOrigin: '2px 2px', filter: 'drop-shadow(0 1px 1.5px #0005)' });
  desk.append(cur);
  let at = { x: ${SW} * .46, y: ${SH} * .52 };
  const put = (x, y) => { at = { x, y }; cur.style.left = (x - 2) + 'px'; cur.style.top = (y - 2) + 'px'; };
  const move = async (x, y, ms = 900, carry) => { const a = { ...at };
    await tween(ms, (t) => { put(a.x + (x - a.x) * t, a.y + (y - a.y) * t); carry?.(at); }); };
  const press = async () => { cur.style.transform = 'scale(.86)'; await sleep(110); cur.style.transform = ''; };
  const centre = (el, inFrame) => { const r = el.getBoundingClientRect(), f = inFrame ? frame.getBoundingClientRect() : { left: 0, top: 0 };
    return [f.left + r.left + r.width / 2, f.top + r.top + r.height / 2]; };
  put(at.x, at.y);
  window.__go?.();   // recording starts here
  await sleep(500);

  console.log('rec:clic');
  // 1. click mac.are.na in the dock: the panel drops from the menu bar
  await move(...centre(me), 1100);
  await press(); me.style.filter = 'brightness(.7)'; await sleep(140); me.style.filter = '';
  p.reopenPanel?.(); frame.classList.remove('off');
  await sleep(900);

  console.log('rec:drag');
  // 2. drag the poster from the desktop into the panel
  await move(...centre(file.querySelector('img')), 1000);
  await press(); file.classList.add('sel');
  const ghost = file.querySelector('img').cloneNode();
  Object.assign(ghost.style, { position: 'absolute', zIndex: 19, width: '62px', opacity: .75, pointerEvents: 'none', boxShadow: '0 8px 20px #0004' });
  desk.append(ghost);
  const follow = ({ x, y }) => { ghost.style.left = (x - 31) + 'px'; ghost.style.top = (y - 31) + 'px'; };
  follow(at);
  const drop = p.document.getElementById('dropzone');
  const [dx, dy] = centre(drop, true);
  await move(dx - 120, dy, 900, follow);
  p.document.body.classList.add('dragging');
  await move(dx, dy, 450, follow);
  await sleep(250);
  p.document.body.classList.remove('dragging');
  ghost.remove();
  const art = new URL('art.jpg', location.href).href;
  p.addMedia([{ kind: 'image', url: art, preview: art }]);
  await sleep(700);

  console.log('rec:type');
  // 3. type "Ara" into the channel search
  const q = p.document.getElementById('q');
  await move(...centre(q, true), 700);
  await press(); q.focus();
  for (const ch of 'Ara') { q.value += ch; q.dispatchEvent(new p.InputEvent('input', { bubbles: true })); await sleep(230); }
  await sleep(700);

  console.log('rec:pick');
  // 4. pick Arabic Type, then Connect
  const row = [...p.document.querySelectorAll('.row')].find((el) => el.offsetParent && /Arabic Type/.test(el.textContent));
  await move(...centre(row, true), 700);
  await press(); row.dispatchEvent(new p.MouseEvent('mousedown', { bubbles: true })); row.click();
  await sleep(600);
  const cta = p.document.getElementById('cta');
  await move(...centre(cta, true), 700);
  await press(); cta.click();
  await sleep(2600);   // uploading, then done
})()`;

app.dock?.hide();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: W, height: H, useContentSize: true,
                                  webPreferences: { offscreen: true, zoomFactor: Z } });
  win.webContents.setFrameRate(60);
  // the local feedback toolbar (agentation) loads on localhost: keep it out of the video
  win.webContents.session.webRequest.onBeforeRequest({ urls: ['*://*/*agentation*'] }, (_, cb) => cb({ cancel: true }));
  let last = null;
  win.webContents.on('paint', (_e, _d, image) => { last = image; });
  await win.loadURL(URL);
  win.webContents.setZoomFactor(Z);   // Electron remembers zoom per site; set it every time
  await wait(2500);   // fonts, images, and the panel's channel list

  const mp4 = path.join(SITE, 'desk.mp4');
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '22', '-preset', 'slow', '-movflags', '+faststart', mp4], { stdio: ['pipe', 'inherit', 'inherit'] });
  let tick = null, frames = 0;
  // frames go out at a steady rate: each tick writes the latest painted frame
  const go = () => { if (tick) return; tick = setInterval(() => {
    if (!last) return;
    const img = last.getSize().width === W ? last : last.resize({ width: W, height: H });
    ff.stdin.write(img.toBitmap()); frames++;
  }, 1000 / FPS); };
  // the page logs when to start and when it is done
  const marks = {};
  win.webContents.on('console-message', (...a) => { const m = String(a[2] ?? a[0]?.message ?? ''); if (m.startsWith('rec:')) { marks[m] = true; if (process.env.DEBUG) console.log(m); } });
  await win.webContents.executeJavaScript(`window.__go = () => console.log('rec:go'); true`);
  win.webContents.executeJavaScript(STORY + `.then(() => console.log('rec:done'), (e) => console.log('rec:error ' + e))`);
  while (!marks['rec:go']) await wait(20);
  go();
  while (!marks['rec:done'] && !Object.keys(marks).some((k) => k.startsWith('rec:error'))) await wait(50);
  const err = Object.keys(marks).find((k) => k.startsWith('rec:error')); if (err) throw new Error(err);
  // the last frame is the poster image too
  fs.writeFileSync(path.join(SITE, 'desk.png'), last.toPNG());
  clearInterval(tick);
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
  // bump ?v= on the page so browsers fetch the new files
  const PAGE = path.join(SITE, 'index.html'), v = Date.now();
  fs.writeFileSync(PAGE, fs.readFileSync(PAGE, 'utf8').replace(/desk\.(mp4|png)(\?v=\d+)?/g, (_, ext) => `desk.${ext}?v=${v}`));
  console.log(`wrote site/desk.mp4 (${W}×${H}, ${(frames / FPS).toFixed(1)}s) and site/desk.png`);
  app.exit(0);
}).catch((e) => { console.error(e); app.exit(1); });
