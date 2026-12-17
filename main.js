// Are.na Desktop — menu bar capture prototype.
// The ✱✱ menu bar item (or ⌘⇧A from anywhere) drops down a "Connect" panel modeled on the
// Are.na web clipper. Blocks are saved to your Are.na channels (sign-in required).

const {
  app, BrowserWindow, globalShortcut, Tray, Menu, ipcMain, screen,
  shell, nativeImage, clipboard, nativeTheme, systemPreferences,
} = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile, execFileSync } = require('child_process');
const net = require('net');
const arena = require('./api');
const logo = require('./logo');

const SHORTCUT = 'CommandOrControl+Shift+A';
// The other capture tools work from anywhere too, spelling a-r-e-n-a: ⇧⌘A region, R record, E window, N files.
// While the app runs these keys are taken from every other app (e.g. ⇧⌘R hard reload, ⇧⌘N new folder).
const GLOBAL_KEYS = { window: 'Command+Shift+E', record: 'Command+Shift+R', pick: 'Command+Shift+N' };
const SIZE = { width: 350, height: 526 };
let win = null;
let tray = null;
let suppressBlur = false;
let menuOpen = false;  // the ⋯ menu is up: clicks on it aren't "away"
let awayWatch = null;
let detached = false;   // dragged away from the menu bar → stays open like a detached NSPopover
let lastHidden = 0;
let NOTCHED = false;    // the whole panel lives in the notch instead of under a menu bar icon (default)
let GLASS = false;      // native translucent look (menu bar only; the notch stays black)
const EAR = 12;         // room either side of the panel for the notch's curved "ears"

// ---------- files ----------

function uniqueFile(dir, name) {
  const ext = path.extname(name);
  const base = path.basename(name, ext).slice(0, 80) || 'block';
  let candidate = `${base}${ext}`;
  for (let n = 2; fs.existsSync(path.join(dir, candidate)); n++) candidate = `${base}-${n}${ext}`;
  return candidate;
}

// ---------- menu bar icon (the Are.na mark as a template image, rasterized at 2x) ----------

function logoIcon() {
  // 24×16pt slot, mark 20pt wide, drawn @2x
  const img = nativeImage.createFromBuffer(logo.templatePNG(48, 32, 40), { scaleFactor: 2 });
  img.setTemplateImage(true);
  return img;
}

// ---------- front browser tab (what the web clipper would see) ----------

const SAFARI = ['Safari', 'Safari Technology Preview'];
const CHROMIUM = ['Google Chrome', 'Google Chrome Canary', 'Arc', 'Brave Browser', 'Microsoft Edge', 'Chromium', 'Vivaldi', 'Opera'];

function frontAppName() {
  try {
    const asn = execFileSync('lsappinfo', ['front']).toString().trim();
    const out = execFileSync('lsappinfo', ['info', '-only', 'name', asn]).toString();
    return (out.match(/="(.+)"/) || [])[1] || null;
  } catch { return null; }
}

// What's selected in Finder (the local-folder equivalent of the browser's current tab).
// The first call asks for permission to control Finder.
function finderSelection() {
  const script = `tell application "Finder"
    set out to ""
    repeat with f in (get selection)
      set out to out & POSIX path of (f as alias) & linefeed
    end repeat
    return out
  end tell`;
  return new Promise((resolve) => {
    execFile('osascript', ['-e', script], { timeout: 2500 }, (err, out) =>
      resolve(err ? [] : out.split('\n').map((l) => l.trim()).filter(Boolean)));
  });
}

function frontTab(appName) {
  let script;
  if (SAFARI.includes(appName)) {
    script = `tell application "${appName}" to return (URL of current tab of front window) & linefeed & (name of current tab of front window)`;
  } else if (CHROMIUM.includes(appName)) {
    script = `tell application "${appName}" to return (URL of active tab of front window) & linefeed & (title of active tab of front window)`;
  } else return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile('osascript', ['-e', script], { timeout: 2500 }, (err, out) => {
      if (err) return resolve(null);
      const [url, ...title] = out.trim().split('\n');
      resolve(/^https?:/.test(url) ? { url, title: title.join(' ').trim(), app: appName } : null);
    });
  });
}

// ---------- window ----------

// Agentation (agentation/mount.jsx): a feedback toolbar for annotating the UI for a coding agent.
// Off unless the app is started with ARENA_AGENTATION=1 (build it first: npm run agentation).
function withAgentation(w, appName) {
  if (!process.env.ARENA_AGENTATION) return;
  w.webContents.on('did-finish-load', () => {
    w.webContents.executeJavaScript(`(() => {
      const s = document.createElement('script');
      s.src = 'vendor/agentation.js';
      s.dataset.app = ${JSON.stringify(appName)};
      document.body.appendChild(s);
    })()`).catch(() => {});
  });
}

function createWindow() {
  const g = notchDisplay();
  win = new BrowserWindow({
    ...SIZE,
    ...(NOTCHED ? { width: SIZE.width + EAR * 2 } : {}),
    minWidth: 320,
    minHeight: 380,
    show: false,
    frame: false,
    resizable: false,   // fixed size: only the app resizes it (snapping, Done screen)
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    type: 'panel',
    ...(NOTCHED
      ? { transparent: true, hasShadow: false, roundedCorners: false, movable: false, enableLargerThanScreen: true }
      : GLASS
        ? { hasShadow: true, roundedCorners: true, transparent: true, backgroundColor: '#00000000', vibrancy: 'popover', visualEffectState: 'active' }
        : { hasShadow: true, roundedCorners: true, backgroundColor: nativeTheme.shouldUseDarkColors ? '#000000' : '#ffffff' }),
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  if (NOTCHED) win.setAlwaysOnTop(true, 'status');
  withAgentation(win, 'mac.are.na panel');
  win.loadFile('index.html', NOTCHED ? { query: { notch: '1', nw: String(g.notchW), nh: String(g.notchH) } }
    : GLASS ? { query: { look: 'glass' } } : {});
  win.on('blur', hideIfAway);
  // Belt and braces: a panel window doesn't always get 'blur' (e.g. shown without ever
  // becoming key), so while it's open, check that it still has focus.
  win.on('show', () => {
    clearInterval(awayWatch);
    awayWatch = setInterval(() => { if (!win.isVisible()) return clearInterval(awayWatch); if (!win.isFocused()) hideIfAway(); }, 300);
  });
  win.on('moved', () => { if (NOTCHED) return; detached = true; win.webContents.send('detached', true); });
  if (!NOTCHED && !GLASS) nativeTheme.on('updated', () => win.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#000000' : '#ffffff'));
}

// Clicked somewhere else → hide (even if the panel was dragged off the menu bar).
function hideIfAway() {
  if (suppressBlur || menuOpen || !win.isVisible() || win.webContents.isDevToolsOpened()) return;
  if (BrowserWindow.getFocusedWindow() === win) return;
  hide();
}

function positionUnderTray() {
  if (NOTCHED) {   // hang from the top edge, centred on the notch
    const { d } = notchDisplay();
    const [w] = win.getSize();
    return win.setPosition(Math.round(d.bounds.x + (d.bounds.width - w) / 2), d.bounds.y);
  }
  const b = tray.getBounds();
  const anchor = b.width ? { x: b.x + b.width / 2, y: b.y + b.height } : screen.getCursorScreenPoint();
  const { workArea } = screen.getDisplayNearestPoint(anchor);
  const [w] = win.getSize();
  const x = Math.round(Math.min(Math.max(anchor.x - w / 2, workArea.x + 8), workArea.x + workArea.width - w - 8));
  win.setPosition(x, workArea.y + 6);
}

function fadeIn() {
  let o = 0;
  win.setOpacity(0);
  const t = setInterval(() => {
    o = Math.min(1, o + 0.25);
    if (!win.isDestroyed()) win.setOpacity(o);
    if (o >= 1) clearInterval(t);
  }, 16);
}

function show(payload = {}) {
  const wasVisible = win.isVisible();
  if (!wasVisible) {
    detached = false;
    win.setSize(SIZE.width + (NOTCHED ? EAR * 2 : 0), win.getSize()[1]);
    positionUnderTray();
  }
  clearTimeout(collapsing); collapsing = null;
  tray?.setHighlightMode?.('always');
  if (hotWin && !hotWin.isDestroyed()) hotWin.hide();
  app.focus({ steal: true });
  win.show();
  win.focus();
  if (!wasVisible && !NOTCHED) fadeIn();
  win.webContents.send('opened', { ...payload, fresh: !wasVisible });
}

let collapsing = null;
function hide() {
  if (!win || !win.isVisible() || collapsing) return;
  const done = () => {
    collapsing = null;
    win.hide();
    uncompact();
    lastHidden = Date.now();
    win.webContents.send('closed');
    showHotspot();
  };
  if (!NOTCHED) return done();
  win.webContents.send('collapse');   // shrink back into the notch, then hide
  collapsing = setTimeout(done, 280);
}

// ---------- notch hotspot ----------
// An invisible target over the camera notch: hover swells it and shows ✱✱, click opens the panel.

let hotWin = null;
function showHotspot() {
  if (!NOTCHED) return;
  const { d, notched, notchW, notchH } = notchDisplay();
  const w = notchW + 40, h = notchH + 30;
  if (!hotWin || hotWin.isDestroyed()) {
    hotWin = new BrowserWindow({
      width: w, height: h, show: false, frame: false, transparent: true, hasShadow: false,
      resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
      focusable: false, skipTaskbar: true, alwaysOnTop: true, type: 'panel', acceptFirstMouse: true,
      enableLargerThanScreen: true, roundedCorners: false,
      webPreferences: { preload: path.join(__dirname, 'notch-preload.js') },
    });
    hotWin.setAlwaysOnTop(true, 'status');
    hotWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    hotWin.setIgnoreMouseEvents(true, { forward: true });
    hotWin.loadFile('hotspot.html', { query: { nw: String(notchW), nh: String(notchH), notched: notched ? '1' : '0' } });
  }
  hotWin.setBounds({ x: Math.round(d.bounds.x + (d.bounds.width - w) / 2), y: d.bounds.y, width: w, height: h });
  hotWin.showInactive();
}
ipcMain.on('hot:hover', (_e, on) => {
  if (!hotWin || hotWin.isDestroyed()) return;
  if (on) hotWin.setIgnoreMouseEvents(false); else hotWin.setIgnoreMouseEvents(true, { forward: true });
});
ipcMain.on('hot:open', () => {
  if (hotWin && !hotWin.isDestroyed()) hotWin.setIgnoreMouseEvents(true, { forward: true });
  if (Date.now() - lastHidden < 300) return;
  open();
});

async function open(payload = {}) {
  // Read the front app *before* we take focus, like the web clipper reading the current tab.
  const front = frontAppName();
  show(payload);
  if (payload.paths || payload.text) return;
  const tab = front && front !== app.getName() ? await frontTab(front) : null;
  win.webContents.send('source', tab);
}

// ⌘⇧A: go straight into a region capture (like ⌘⇧4), then show the shot as a corner preview
// (default) or, with After Capture › Open Panel, drop the panel down with it in the Images view.
// Pressing ⌘⇧A while the panel is open captures another region and adds it to the grid.
let capturing = false;
async function captureThenOpen(mode = 'region') {   // mode: 'region' (⌘⇧A) or 'window'
  if (capturing) return;
  capturing = true;
  const wasVisible = win.isVisible();
  // In Finder with files selected, ⌘⇧A works like the web clipper on a page: the panel opens
  // with those files, ready to connect. With nothing selected it captures as usual.
  if (!wasVisible && frontAppName() === 'Finder') {
    const paths = await finderSelection();
    if (paths.length) { capturing = false; return show({ paths }); }
  }
  // Default: the shot pops up as a small preview card in the bottom-right corner (like CleanShot)
  // instead of opening the full panel. With the panel already open, ⌘⇧A still adds to it.
  if (!wasVisible && afterCapture() === 'preview') {
    const shot = await grab(mode);
    capturing = false;
    if (shot) showPeek(shot);   // Esc during capture: nothing happens
    return;
  }
  const front = wasVisible ? null : frontAppName();
  suppressBlur = true;
  if (wasVisible) win.hide();
  const shot = await grab(mode);
  suppressBlur = false;
  capturing = false;
  show({ keep: wasVisible, shot });
  if (!wasVisible) {
    const tab = front && front !== app.getName() ? await frontTab(front) : null;
    win.webContents.send('source', tab);
  }
}

async function grab(mode) {
  // mode: 'window' (click a window, like ⌘⇧4 then Space) or 'region' (drag a selection)
  const file = path.join(os.tmpdir(), `arena-shot-${Date.now()}.png`);
  const args = mode === 'window' ? ['-i', '-w', '-o', '-x', file] : ['-i', '-s', '-x', file];
  await new Promise((resolve) => execFile('/usr/sbin/screencapture', args, () => resolve()));
  if (!fs.existsSync(file)) return null;
  const dataURL = `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;
  fs.unlinkSync(file);
  return dataURL;
}

function toggle() {
  if (win.isVisible() && win.isFocused()) return hide();
  if (Date.now() - lastHidden < 300) return; // the click that blurred us shouldn't reopen us
  open();
}

// ---------- tray ----------

function createTray() {
  tray = new Tray(logoIcon());
  tray.setIgnoreDoubleClickEvents(true);
  tray.on('click', () => (recording ? stopRecording() : toggle()));
  tray.on('right-click', () => tray.popUpContextMenu(appMenu()));
  tray.on('drag-enter', () => { if (!win.isVisible()) open(); });
  tray.on('drop-files', (_e, files) => show({ paths: files }));
  tray.on('drop-text', (_e, text) => show({ text }));
}

function panelAct(act) {
  if (!win.isVisible()) show({ keep: true });
  win.webContents.send('act', act);
}

function appMenu() {
  const signedIn = arena.isSignedIn();
  return Menu.buildFromTemplate([
    // the panel's five Desktop tools; the last three open the panel and run there.
    // Only ⌘⇧A is global; the others are the panel's own keys (index.html), shown here, not registered.
    { label: 'Capture Region…', accelerator: SHORTCUT, click: () => captureThenOpen('region') },
    { label: 'Record Screen…', accelerator: GLOBAL_KEYS.record, registerAccelerator: false, click: () => recordThenOpen() },
    { label: 'Capture Window…', accelerator: GLOBAL_KEYS.window, registerAccelerator: false, click: () => captureThenOpen('window') },
    { label: 'Choose Files…', accelerator: GLOBAL_KEYS.pick, registerAccelerator: false, click: () => panelAct('pick') },
    { label: 'Paste Text', accelerator: 'Command+V', registerAccelerator: false, click: () => panelAct('paste') },
    { type: 'separator' },
    {
      label: 'After Capture',
      submenu: [
        { label: 'Show Preview in Corner', type: 'radio', checked: afterCapture() === 'preview', click: () => setPref('afterCapture', 'preview') },
        { label: 'Open Panel', type: 'radio', checked: afterCapture() === 'panel', click: () => setPref('afterCapture', 'panel') },
      ],
    },
    { type: 'separator' },
    { label: 'Open Are.na in Browser', click: () => shell.openExternal('https://www.are.na/') },
    { type: 'separator' },
    {
      label: 'Open at Login', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin,
      click: (m) => app.setLoginItemSettings({ openAtLogin: m.checked }),
    },
    { type: 'separator' },
    { label: 'Quit mac.are.na', accelerator: 'Command+Q', click: () => app.quit() },
    { type: 'separator' },
    signedIn
      ? { label: 'Sign Out', click: () => { arena.signOut(); forgetChannels(); resetPanelSize(); win.webContents.send('auth-changed'); } }
      : { label: 'Sign In…', click: () => { win.webContents.send('auth-changed', { signin: true }); show({ keep: true }); } },
  ]);
}

// ---------- ipc ----------

// auth — everything goes to the Are.na API, so you have to be signed in
ipcMain.handle('auth:status', () => arena.status());
ipcMain.handle('auth:token', async (_e, t) => { forgetChannels(); return arena.signInWithToken(t); });
// The panel hides like any other click-away while the browser is up; the success (or error)
// page's button brings it back via setReturnHandler below.
ipcMain.handle('auth:oauth', async () => {
  const user = await arena.signInWithOAuth({ pageStyle: signinPage() }); forgetChannels(); return user;
});
const bringBack = () => { app.focus({ steal: true }); show({ keep: true }); };
arena.setReturnHandler(bringBack);
// mac-are-na://open (the sign-in page's button, when the sign-in server has already gone) opens the panel
app.on('open-url', (e, url) => { e.preventDefault(); if (/^mac-are-na:/i.test(url)) app.isReady() ? bringBack() : app.once('ready', () => setTimeout(bringBack, 300)); });
ipcMain.handle('auth:signout', () => { arena.signOut(); forgetChannels(); resetPanelSize(); });
ipcMain.on('open-url', (_e, url) => { if (/^https:\/\/(www\.)?are\.na\//.test(url)) shell.openExternal(url); });
ipcMain.handle('clipboard:text', async () => String((await clipboard.readText()) || '').trim());


// Channel list cache. Fetching it from Are.na is ~14 requests and a few seconds, so the panel and
// the corner card get the last known list instantly (it's kept on disk across launches), and a
// fresh one is fetched behind it and pushed to every open window ('channels:updated').
// Concurrent asks share one fetch.
const CHANNELS_FILE = () => path.join(app.getPath('userData'), 'channels-cache.json');
const STALE_MS = 20 * 1000;
let chans = null;      // { mode, at, list }
let chanFetch = null;
const chanMode = () => (arena.isSignedIn() ? 'remote' : null);
function cachedChannels() {
  if (!chans) { try { chans = JSON.parse(fs.readFileSync(CHANNELS_FILE(), 'utf8')); } catch { chans = { mode: null }; } }
  return chans.mode === chanMode() ? chans : null;
}
function storeChannels(list) {
  chans = { mode: chanMode(), at: Date.now(), list };
  try { fs.writeFileSync(CHANNELS_FILE(), JSON.stringify(chans)); } catch {}
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('channels:updated', list);
}
function forgetChannels() {
  chans = { mode: null }; chanFetch = null;
  try { fs.unlinkSync(CHANNELS_FILE()); } catch {}
}
function fetchChannels() {
  if (chanFetch) return chanFetch;
  const mode = chanMode();
  const p = chanFetch = (async () => {
    try {
      const list = mode ? await arena.listChannels() : [];
      if (chanMode() === mode) storeChannels(list);
      return list;
    } finally { if (chanFetch === p) chanFetch = null; }
  })();
  return chanFetch;
}
function refreshChannelsSoon() { fetchChannels().catch(() => {}); }

ipcMain.handle('channels:list', () => {
  const c = cachedChannels();
  if (!c) return fetchChannels();
  if (Date.now() - c.at > STALE_MS) refreshChannelsSoon();
  return c.list;
});
const signedInOrThrow = () => { if (!arena.isSignedIn()) throw new Error('Sign in to Are.na first'); };
ipcMain.handle('channels:search', (_e, q) => (arena.isSignedIn() ? arena.searchChannels(q) : []));
ipcMain.handle('channels:create', async (_e, { title, status }) => {
  signedInOrThrow();
  const ch = await arena.createChannel(title, status);
  const c = cachedChannels();
  if (c) storeChannels([ch, ...c.list.filter((x) => x.slug !== ch.slug)]);
  return ch;
});
ipcMain.handle('blocks:save', async (_e, { items, channels }) => {
  // the channels you just used move to the top of "recent" right away; the real order follows
  const c = cachedChannels();
  if (c) storeChannels([...channels.map((sl) => c.list.find((x) => x.slug === sl)).filter(Boolean),
    ...c.list.filter((x) => !channels.includes(x.slug))]);
  signedInOrThrow();
  const res = await arena.saveBlocks(items, channels);
  refreshChannelsSoon();
  return res;
});

ipcMain.handle('screenshot', async (_e, mode) => {
  suppressBlur = true;
  win.hide();
  const dataURL = await grab(mode);
  show({ keep: true });
  suppressBlur = false;
  return dataURL;
});

// Where macOS saves screenshots (Screenshot app › Options › Save to; Desktop by default).
function captureFolder() {
  try {
    const loc = execFileSync('defaults', ['read', 'com.apple.screencapture', 'location'], { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString().trim().replace(/^~/, os.homedir());
    if (loc && fs.existsSync(loc)) return loc;
  } catch {}
  return app.getPath('desktop');
}

// Record Screen, CleanShot-style: drag the area to record on our own overlay (region.html), then
// screencapture records exactly that rectangle (-v -R; no toolbar, no system picker, no click
// circles). A thin outline marks the area and a small Are.na-style bar (recbar.html) sits just outside it;
// clicking the menu bar icon also stops. Stopping sends SIGINT, which makes screencapture finish
// the file. Then it's turned into a GIF (toGif).
let recording = null;   // { proc, frame, bar }
// While recording, screencapture dims everything outside the area with a full-screen window at
// level 1498 (measured); screen-saver is 1000, so +600 keeps the outline and Stop bar above it.
const ABOVE_RECORDER = 600;

function regionWindow(bounds, file, extra = {}) {
  const w = new BrowserWindow({
    ...bounds, frame: false, transparent: true, hasShadow: false, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, show: false,
    enableLargerThanScreen: true, acceptFirstMouse: true, alwaysOnTop: true,
    webPreferences: { preload: path.join(__dirname, 'region-preload.js') }, ...extra,
  });
  w.setAlwaysOnTop(true, 'screen-saver');
  w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  if (file) w.loadFile(file);
  return w;
}

// Resolves with the chosen rectangle in global screen points, or null if cancelled.
function pickRegion() {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const ov = regionWindow(display.bounds, 'region.html');
  return new Promise((resolve) => {
    let done = false;
    const finish = (rect) => {
      if (done) return; done = true;
      ipcMain.removeListener('region:done', onDone); ipcMain.removeListener('region:cancel', onCancel);
      if (!ov.isDestroyed()) ov.destroy();
      resolve(rect && { x: rect.x + display.bounds.x, y: rect.y + display.bounds.y, width: rect.width, height: rect.height });
    };
    const onDone = (e, rect) => { if (e.sender === ov.webContents) finish(rect); };
    const onCancel = (e) => { if (e.sender === ov.webContents) finish(null); };
    ipcMain.on('region:done', onDone); ipcMain.on('region:cancel', onCancel);
    ov.on('closed', () => finish(null));
    ov.once('ready-to-show', () => { app.focus({ steal: true }); ov.show(); ov.focus(); });
  });
}

function stopRecording() {
  if (recording && recording.proc.exitCode === null) recording.proc.kill('SIGINT');
}
ipcMain.on('region:stop', stopRecording);

const RECORDINGS = path.join(os.tmpdir(), 'arena-recordings');

// Pick an area and record it until Stop. Resolves with the finished .mov, or null if cancelled.
async function recordRegion() {
  fs.mkdirSync(RECORDINGS, { recursive: true });
  const file = path.join(RECORDINGS, `Screen Recording ${new Date().toISOString().slice(0, 19).replace(/:/g, '.')}.mov`);
  const r = await pickRegion();
  if (!r) return null;

  // outline just outside the area (never in the video), and the Stop bar below it (above if no room)
  const disp = screen.getDisplayMatching(r).bounds;
  // the outline: one click-through window just around the area, 4px corners like the rest. Its
  // middle is empty, and content protection keeps the window itself out of the recording.
  const frame = [regionWindow({ x: r.x - 3, y: r.y - 3, width: r.width + 6, height: r.height + 6 }, null,
    { focusable: false, roundedCorners: false, backgroundColor: '#00000000' })];
  frame[0].setIgnoreMouseEvents(true);
  frame[0].setAlwaysOnTop(true, 'screen-saver', ABOVE_RECORDER);
  frame[0].setContentProtection(true);
  frame[0].loadURL('data:text/html,' + encodeURIComponent('<html style="background:transparent"><body style="margin:0;height:100vh;'
    + 'box-sizing:border-box;border:1px solid rgba(0,0,0,.45);border-radius:5px;background:transparent">'
    + '<div style="height:100%;box-sizing:border-box;border:1px solid #fff;border-radius:4px"></div></body></html>'));
  frame[0].once('ready-to-show', () => frame[0].showInactive());
  const BW = 178, BH = 32;
  const below = r.y + r.height + 10 + BH <= disp.y + disp.height;
  const bar = regionWindow({
    x: Math.round(Math.min(Math.max(r.x + r.width / 2 - BW / 2, disp.x + 4), disp.x + disp.width - BW - 4)),
    y: below ? r.y + r.height + 10 : Math.max(disp.y + 30, r.y - BH - 10), width: BW, height: BH,
  }, 'recbar.html', { focusable: false, roundedCorners: false });   // transparent window; the bar draws its own 4px corners
  bar.webContents.once('did-finish-load', () => bar.webContents.executeJavaScript(
    `document.getElementById('mark').innerHTML = ${JSON.stringify(logo.svg(11))}`).catch(() => {}));
  // fully opaque and above everything else on screen, the outline included
  bar.setOpacity(1);
  bar.setContentProtection(true);
  bar.setAlwaysOnTop(true, 'screen-saver', ABOVE_RECORDER);
  bar.once('ready-to-show', () => { bar.showInactive(); bar.moveTop(); });

  const proc = execFile('/usr/sbin/screencapture', ['-v', '-x', '-R', `${r.x},${r.y},${r.width},${r.height}`, file], () => {});
  recording = { proc, frame, bar };
  tray.setTitle(' ■');   // the menu bar icon now stops the recording
  await new Promise((resolve) => proc.on('exit', resolve));
  for (const w of [...frame, bar]) if (!w.isDestroyed()) w.destroy();
  recording = null;
  tray.setTitle('');
  try { if (fs.statSync(file).size > 0) return file; } catch {}   // Stop (SIGINT) means the file is already finished
  return null;
}

// Record from the panel: the result lands in its Desktop view (GIF by default; the video if that fails).
ipcMain.handle('record', async () => {
  if (recording) { stopRecording(); return null; }
  suppressBlur = true;
  win.hide();
  const mov = await recordRegion();
  suppressBlur = false;
  show({ keep: true });
  if (!mov) return null;
  win.webContents.send('record-saving', true);
  const out = (await toGif(mov, RECORDINGS)) || mov;
  win.webContents.send('record-saving', false);
  return out;
});

// Record from the menu / ⌃⇧⌘R: like ⌘⇧A, the result goes to the corner card when After Capture is
// "Show Preview in Corner" and the panel is closed; otherwise it opens in the panel.
async function recordThenOpen() {
  if (recording) return stopRecording();
  if (win.isVisible() || afterCapture() !== 'preview') return panelAct('record');
  const mov = await recordRegion();
  if (!mov) return;
  const gif = await toGif(mov, RECORDINGS);
  if (gif) showPeek({ path: gif }); else show({ paths: [mov] });
}

// Recordings become GIFs (so they play inline on Are.na as Image blocks), using ffmpeg if it's
// installed (Homebrew). 12 fps, at most 960px wide, one palette made for the clip. Returns null,
// so the .mov is used, when there's no ffmpeg, conversion fails, or the GIF passes 50 MB.
const FFMPEG = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((p) => fs.existsSync(p));
const GIF_MAX = 50 * 1024 * 1024;
function toGif(video, dir) {
  if (!FFMPEG) return null;
  const gif = path.join(dir, `${path.basename(video, path.extname(video))}.gif`);
  const vf = 'fps=12,scale=\'min(960,iw)\':-2:flags=lanczos,split[a][b];'
    + '[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle';
  return new Promise((resolve) => execFile(FFMPEG, ['-y', '-loglevel', 'error', '-i', video, '-vf', vf, '-loop', '0', gif],
    { timeout: 5 * 60 * 1000 }, (err) => {
      let ok = !err;
      try { ok = ok && fs.statSync(gif).size > 0 && fs.statSync(gif).size <= GIF_MAX; } catch { ok = false; }
      if (!ok) { try { fs.rmSync(gif, { force: true }); } catch {} }
      resolve(ok ? gif : null);
    }));
}

ipcMain.handle('clipboard:peek', async () => {
  const img = clipboard.readImage();
  if (!img.isEmpty()) return { dataURL: img.toDataURL() };
  const text = String((await clipboard.readText()) || '').trim();
  return text ? { text } : null;
});

ipcMain.handle('file:preview', async (_e, p) => {
  // Animated formats: hand back the file itself (≤ 20 MB) so GIFs/WebPs play in the grid.
  const ext = path.extname(p).slice(1).toLowerCase();
  if ((ext === 'gif' || ext === 'webp') && fs.statSync(p).size <= 20 * 1024 * 1024) {
    return `data:image/${ext};base64,${fs.readFileSync(p).toString('base64')}`;
  }
  // Quick Look thumbnail: HEIC, PDF, video, docs — anything Finder can preview.
  try {
    const img = await nativeImage.createThumbnailFromPath(p, { width: 240, height: 240 });
    if (!img.isEmpty()) return img.toDataURL();
  } catch {}
  const img = nativeImage.createFromPath(p);
  return img.isEmpty() ? null : img.resize({ width: 240 }).toDataURL();
});

ipcMain.handle('front-tab', async () => {
  const front = frontAppName();
  return front && front !== app.getName() ? frontTab(front) : null;
});

// ⋯ in the panel: the app menu (Tab still switches Web / Desktop)
ipcMain.on('menu', (_e, { x, y }) => {
  const menu = appMenu();
  menuOpen = true;
  menu.popup({ window: win, x, y, callback: () => { menuOpen = false; } });
});
ipcMain.on('hide', hide);
// The panel asks to grow/shrink by < 1 channel row so the list ends on a whole row (see snapToRows).
// Header drag, done by hand instead of -webkit-app-region: drag (which ignores CSS cursors, so no grab hand).
// While the mouse is down, follow the cursor; the renderer says when it's let go.
let dragging = null;
ipcMain.on('drag', (_e, phase) => {
  if (!win || NOTCHED) return;
  if (phase === 'start') {
    clearInterval(dragging?.timer);
    const c = screen.getCursorScreenPoint(), [wx, wy] = win.getPosition();
    const d = { dx: c.x - wx, dy: c.y - wy, moved: false };
    d.timer = setInterval(() => {
      if (win.isDestroyed()) return clearInterval(d.timer);
      const p = screen.getCursorScreenPoint(), [x, y] = win.getPosition();
      const nx = p.x - d.dx, ny = p.y - d.dy;
      if (nx !== x || ny !== y) { win.setPosition(nx, ny); d.moved = true; }
    }, 8);
    dragging = d;
  } else if (dragging) {
    clearInterval(dragging.timer);
    if (dragging.moved) { detached = true; win.webContents.send('detached', true); }
    dragging = null;
  }
});
ipcMain.on('resize-by', (_e, dy) => {
  if (!win || !Number.isFinite(dy) || Math.abs(dy) > 400) return;
  const [w, h] = win.getSize();
  const [, minH] = win.getMinimumSize();
  win.setSize(w, Math.max(minH, Math.round(h + dy)));
});
// Signed out: back to the panel's default size (it may have grown to fit media)
function resetPanelSize() {
  if (!win) return;
  compactFrom = null;
  win.setMinimumSize(320, 380);
  win.setSize(SIZE.width + (NOTCHED ? EAR * 2 : 0), SIZE.height);
  if (win.isVisible() && !detached) positionUnderTray();
}
// Done screen: shrink the panel to fit it, and put the old height back once it closes.
let compactFrom = null;
function uncompact() {
  if (compactFrom === null) return;
  win.setMinimumSize(320, 380);
  win.setSize(win.getSize()[0], compactFrom);
  compactFrom = null;
}
ipcMain.on('compact', (_e, h) => {
  if (!win || !Number.isFinite(h) || h < 60 || h > 2000) return;
  if (compactFrom === null) compactFrom = win.getSize()[1];
  win.setMinimumSize(320, Math.round(h));
  win.setSize(win.getSize()[0], Math.round(h));
});

// ---------- prefs ----------

const PREFS = () => path.join(app.getPath('userData'), 'prefs.json');
let prefs = null;
function pref(k) {
  if (!prefs) { try { prefs = JSON.parse(fs.readFileSync(PREFS(), 'utf8')); } catch { prefs = {}; } }
  return prefs[k];
}
function setPref(k, v) {
  pref(k); prefs[k] = v;
  try { fs.writeFileSync(PREFS(), JSON.stringify(prefs, null, 2)); } catch {}
}
// ---------- Finder › Add to Are.na ----------
// The "Add to Are.na" Quick Action (right-click in Finder) writes the chosen paths, one per line,
// to this socket; the panel opens with them, as if they'd been dropped on the menu bar icon.
const ADD_SOCK = () => path.join(app.getPath('userData'), 'add.sock');
function addPaths(lines) {
  const paths = lines.map((l) => l.trim()).filter((p) => p && path.isAbsolute(p) && fs.existsSync(p));
  console.log(`Add to Are.na: ${paths.length} item${paths.length === 1 ? '' : 's'}`);
  if (paths.length) show({ paths });
}
function listenForAdds() {
  try { fs.unlinkSync(ADD_SOCK()); } catch {}
  net.createServer((c) => {
    let buf = '';
    c.setEncoding('utf8');
    c.on('error', () => {});
    c.on('data', (d) => {
      buf += d;
      if (buf.includes('\n\n')) { c.end(); addPaths(buf.split('\n')); buf = ''; }   // blank line = end of list
    });
  }).on('error', (e) => console.error('Add to Are.na listener:', e.message)).listen(ADD_SOCK());
}
// launched by the Quick Action while the app wasn't running: electron . --add <paths…>
// Finder's top-level "Add to Are.na" (the Finder Sync extension in finder/) posts this with the
// selected paths, one per line, as the notification's object.
function listenForFinder() {
  systemPreferences.subscribeNotification?.('na.are.desktop.add', (_e, _info, object) => {
    if (typeof object === 'string') addPaths(object.split('\n'));
  });
}
const launchAdds = () => { const i = process.argv.indexOf('--add'); return i < 0 ? [] : process.argv.slice(i + 1); };

const doneStyle = () => pref('doneStyle') || 'panel';   // 'notch' | 'panel'
const afterCapture = () => pref('afterCapture') || 'preview';
const signinPage = () => (pref('signinPage') === 'detailed' ? 'detailed' : 'quiet');   // the browser page after OAuth (auth-page.js)   // 'preview' | 'panel'

// ---------- corner preview ----------
// After ⌘⇧A the shot slides in at the bottom right of the screen it was taken on, like CleanShot's
// Quick Access Overlay: Copy / Save / drag it out, or connect it to a channel right there. Each shot
// is its own small window; newer ones sit at the bottom and push older ones up.

const PEEK = { width: 296, pad: 14, margin: 6, gap: 10, max: 4 };
const SHOTS = path.join(os.tmpdir(), 'arena-shots');
const peeks = [];   // oldest first: { win, file, name, h, display }
const peekFor = (e) => peeks.find((p) => !p.win.isDestroyed() && p.win.webContents === e.sender);

function recordingName(ext, d = new Date()) {
  return shotName(d).replace(/^Screenshot/, 'Screen Recording').replace(/\.png$/, ext);
}
function shotName(d = new Date()) {
  const p2 = (n) => String(n).padStart(2, '0');
  return `Screenshot ${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} at ${p2(d.getHours())}.${p2(d.getMinutes())}.${p2(d.getSeconds())}.png`;
}

function showPeek(shot) {
  // shot: a screenshot's data URL, or { path } for a file (a recording's GIF, shown animated)
  fs.mkdirSync(SHOTS, { recursive: true });
  const isFile = typeof shot === 'object';
  const name = uniqueFile(SHOTS, isFile ? recordingName(path.extname(shot.path)) : shotName());
  const file = path.join(SHOTS, name);
  if (isFile) fs.copyFileSync(shot.path, file);
  else fs.writeFileSync(file, Buffer.from(shot.split(',')[1], 'base64'));
  const dataURL = isFile ? require('url').pathToFileURL(file).href : shot;
  const { width: w, height: h } = nativeImage.createFromPath(file).getSize();

  const pw = new BrowserWindow({
    width: PEEK.width + PEEK.pad * 2, height: 200, show: false, frame: false, transparent: true, hasShadow: false,
    resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: true, alwaysOnTop: true, type: 'panel', acceptFirstMouse: true, roundedCorners: false,
    webPreferences: { preload: path.join(__dirname, 'peek-preload.js') },
  });
  pw.setAlwaysOnTop(true, 'floating');
  pw.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  const peek = { win: pw, file, name, h: 0, display: screen.getDisplayNearestPoint(screen.getCursorScreenPoint()) };
  peeks.push(peek);
  pw.on('closed', () => {
    peeks.splice(peeks.indexOf(peek), 1);
    layoutPeeks();
  });
  withAgentation(pw, 'mac.are.na corner card');
  pw.loadFile('peek.html');
  pw.webContents.once('did-finish-load', () => pw.webContents.send('peek:init', { dataURL, file, name, w, h }));

  // too many on screen: the oldest slides away
  const live = peeks.filter((p) => !p.leaving);
  if (live.length > PEEK.max) { live[0].leaving = true; live[0].win.webContents.send('peek:dismiss'); }
}

function layoutPeeks() {
  // stack per display, newest at the bottom
  const bottoms = new Map();
  for (const p of [...peeks].reverse()) {
    if (p.win.isDestroyed() || !p.h) continue;
    const wa = p.display.workArea;
    const W = PEEK.width + PEEK.pad * 2;
    const bottom = bottoms.get(p.display.id) ?? wa.y + wa.height - PEEK.margin + PEEK.pad;
    const y = bottom - p.h;
    const bounds = { x: wa.x + wa.width - PEEK.margin + PEEK.pad - W, y, width: W, height: p.h };
    const first = !p.win.isVisible();
    p.win.setBounds(bounds, !first);
    if (first) p.win.showInactive();   // never steal focus from what you were doing
    bottoms.set(p.display.id, y + PEEK.pad * 2 - PEEK.gap);
  }
}

ipcMain.on('peek:size', (e, h) => {
  const p = peekFor(e);
  if (!p || !Number.isFinite(h) || h < 40 || h > 1200 || p.h === h) return;
  p.h = h;
  layoutPeeks();
});
ipcMain.on('peek:focus', (e) => {
  const p = peekFor(e);
  if (!p || p.win.isFocused()) return;
  app.focus({ steal: true });
  p.win.focus();
});
ipcMain.on('peek:drag', (e) => {
  const p = peekFor(e);
  if (!p) return;
  const icon = nativeImage.createFromPath(p.file);
  e.sender.startDrag({ file: p.file, icon: icon.resize({ width: 96 }) });
});
ipcMain.handle('peek:copy', (e) => {
  const p = peekFor(e);
  if (p) clipboard.writeImage(nativeImage.createFromPath(p.file));
});
ipcMain.handle('peek:save', (e) => {
  const p = peekFor(e);
  if (!p) return null;
  const dir = captureFolder();   // wherever macOS screenshots go (Desktop by default)
  const dest = path.join(dir, uniqueFile(dir, p.name));
  fs.copyFileSync(p.file, dest);
  return path.basename(dir);
});
ipcMain.on('peek:expand', (e) => {
  const p = peekFor(e);
  if (!p) return;
  if (!/\.png$/i.test(p.file)) { const paths = [p.file]; p.win.destroy(); return show({ keep: win.isVisible(), paths }); }
  const shot = `data:image/png;base64,${fs.readFileSync(p.file).toString('base64')}`;
  p.win.destroy();
  show({ keep: win.isVisible(), shot });
});
ipcMain.on('peek:open', (_e, where) => {
  if (where?.url && /^https:\/\/(www\.)?are\.na\//.test(where.url)) shell.openExternal(where.url);
});
ipcMain.on('peek:closed', (e) => { const p = peekFor(e); if (p) p.win.destroy(); });
app.on('will-quit', () => { try { fs.rmSync(SHOTS, { recursive: true, force: true }); } catch {} });

// ---------- notch ----------
// After connecting, a black shape grows out of the camera notch, says where the block went,
// and tucks back in. On a Mac without a notch it grows out of the top edge of the screen.

const NOTCH = { width: 420, body: 66, ms: 5000 };
let notchWin = null, notchOpen = null;

function notchDisplay() {
  const all = screen.getAllDisplays();
  const bar = (d) => d.workArea.y - d.bounds.y;   // menu bar height; ~37pt on notched MacBooks
  const d = all.find((x) => x.internal && bar(x) >= 32) || screen.getPrimaryDisplay();
  const notched = d.internal && bar(d) >= 32;
  // the camera housing is ~185pt wide; start a little inside it so the shape seems to come out of it
  return { d, notched, notchH: notched ? bar(d) : 0, notchW: notched ? 176 : 120 };
}

function ensureNotch() {
  if (notchWin && !notchWin.isDestroyed()) return notchWin;
  notchWin = new BrowserWindow({
    width: NOTCH.width, height: 120, show: false, frame: false, transparent: true, hasShadow: false,
    resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
    focusable: false, skipTaskbar: true, alwaysOnTop: true, type: 'panel', acceptFirstMouse: true,
    enableLargerThanScreen: true, roundedCorners: false,
    webPreferences: { preload: path.join(__dirname, 'notch-preload.js') },
  });
  notchWin.setAlwaysOnTop(true, 'screen-saver');
  notchWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  notchWin.loadFile('notch.html');
  return notchWin;
}

async function showNotch(info) {
  const nw = ensureNotch();
  if (nw.webContents.isLoading()) await new Promise((r) => nw.webContents.once('did-finish-load', r));
  const { d, notched, notchH, notchW } = notchDisplay();
  const h = notchH + NOTCH.body;
  nw.setBounds({ x: Math.round(d.bounds.x + (d.bounds.width - NOTCH.width) / 2), y: d.bounds.y, width: NOTCH.width, height: h });
  notchOpen = info.open || null;
  nw.showInactive();
  nw.webContents.send('notch:show', {
    notched, notchH, notchW, ms: NOTCH.ms,
    line1: info.line1 || 'Connected', line2: info.line2 || '', thumb: info.thumb || null, canOpen: !!notchOpen,
  });
}
ipcMain.on('notch:open', () => {
  if (!notchOpen) return;
  if (notchOpen.url && /^https:\/\/(www\.)?are\.na\//.test(notchOpen.url)) shell.openExternal(notchOpen.url);
});
ipcMain.on('notch:closed', () => { if (notchWin && !notchWin.isDestroyed()) notchWin.hide(); });

// The panel reports a finished connect; returns which confirmation it should show itself.
ipcMain.handle('done', (_e, info) => {
  if (doneStyle() !== 'notch') return 'panel';
  hide();
  setTimeout(() => showNotch(info || {}), NOTCHED ? 260 : 0);
  return 'notch';
});

// ---------- lifecycle ----------

// The app is called mac.are.na; its data (sign-in, prefs, channel cache, the Add to Are.na socket)
// stays in ~/Library/Application Support/Are.na, where it has always been.
app.setPath('userData', path.join(app.getPath('appData'), 'Are.na'));
app.setName('mac.are.na');
app.whenReady().then(() => {
  // Our own app menu: Electron's default one has Reload (⌘R) and Close Window (⌘W), which would
  // take keys from the panel. Edit keeps copy/paste working.
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] },
    { role: 'editMenu' },
  ]));
  // In the Dock with the app icon (assets/icon.png, from `npm run icon`), so you can see it's
  // running; clicking it opens the panel, right-clicking offers the main actions.
  if (process.platform === 'darwin') {
    app.dock.setIcon(path.join(__dirname, 'assets', 'icon.png'));
    app.dock.setMenu(Menu.buildFromTemplate([
      { label: 'Capture Region', click: () => captureThenOpen() },
      { label: 'Open Panel', click: () => open() },
    ]));
    app.on('activate', () => { if (!win.isVisible()) open(); });
    app.on('did-resign-active', () => { if (win && !win.isDestroyed()) hideIfAway(); });
  }
  // floating 'panel' windows can switch the app to a background-only (no Dock icon) app, so ask
  // for the Dock icon once every window exists, and again whenever a new card window appears
  const showInDock = () => { if (process.platform === 'darwin') app.dock.show().then(() => app.dock.setIcon(path.join(__dirname, 'assets', 'icon.png'))).catch(() => {}); };
  showInDock();
  app.on('browser-window-created', () => setTimeout(showInDock, 50));
  NOTCHED = (pref('surface') || 'menubar') === 'notch';
  GLASS = !NOTCHED && pref('look') === 'glass';
  if (NOTCHED) nativeTheme.themeSource = 'dark';   // the notch is black
  createWindow();
  listenForAdds();
  listenForFinder();
  arena.status().then(() => refreshChannelsSoon()).catch(() => {});   // warm the channel list
  if (launchAdds().length) win.webContents.once('did-finish-load', () => setTimeout(() => addPaths(launchAdds()), 300));
  if (NOTCHED) showHotspot(); else createTray();
  if (!globalShortcut.register(SHORTCUT, () => captureThenOpen('region'))) console.error(`Could not register ${SHORTCUT} — another app owns it.`);
  // ⇧⌘E is also the panel's Edit key: while the panel has focus it keeps that meaning
  const globalActs = { window: () => (win.isVisible() && win.isFocused() ? win.webContents.send('act', 'edit') : captureThenOpen('window')), record: () => recordThenOpen(), pick: () => panelAct('pick') };
  for (const [act, key] of Object.entries(GLOBAL_KEYS)) {
    if (!globalShortcut.register(key, globalActs[act])) console.error(`Could not register ${key} — another app owns it.`);
  }
  console.log(`Are.na ready in the ${NOTCHED ? 'notch' : 'menu bar'}. ⌘⇧A to connect.`);
  if (process.env.ARENA_OPEN) setTimeout(() => open(), 1500);   // debug: open the panel on launch
  if (process.env.ARENA_NOTCH) setTimeout(() => showNotch({ line1: 'Connected to Inbox', line2: 'Are.na', open: { url: 'https://www.are.na/' } }), 1200);
  if (process.env.ARENA_PEEK) {
    // Debug: show the corner preview for a PNG or GIF, e.g. ARENA_PEEK=/path/shot.png npm start
    // (ARENA_PEEK_SNAP=/tmp/p.png also writes a picture of the card once it has settled)
    setTimeout(() => {
      const f = process.env.ARENA_PEEK;   // a .gif opens like a recording
      showPeek(/\.gif$/i.test(f) ? { path: f } : `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`);
      if (process.env.ARENA_PEEK_SNAP) setTimeout(async () => {
        if (process.env.ARENA_EVAL) { await peeks.at(-1).win.webContents.executeJavaScript(process.env.ARENA_EVAL); await new Promise((r) => setTimeout(r, 500)); }
        fs.writeFileSync(process.env.ARENA_PEEK_SNAP, (await peeks.at(-1).win.webContents.capturePage()).toPNG());
        console.log('peek snapshot written', JSON.stringify(peeks.at(-1).win.getBounds()));
      }, 1200);
    }, 1000);
  }
  if (process.env.ARENA_SNAP) {
    // Debug: open the panel and write a PNG of it, e.g. ARENA_SNAP=/tmp/x.png npm start
    win.webContents.once('did-finish-load', () => {
      show();
      win.webContents.send('source', { url: 'https://desktop.are.na/', title: 'Are.na' });
      setTimeout(async () => {
        if (process.env.ARENA_EVAL) await win.webContents.executeJavaScript(process.env.ARENA_EVAL);
        await new Promise((r) => setTimeout(r, 300));
        fs.writeFileSync(process.env.ARENA_SNAP, (await win.webContents.capturePage()).toPNG());
        console.log('snapshot written');
      }, 800);
    });
  }
});

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', (e) => e.preventDefault());
