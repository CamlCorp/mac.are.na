import os from 'node:os';
// Records the lab's demo scene (design/lab.html?record) to design/scene/demo.mp4.
// Steps the animation frame by frame through headless Chrome (DevTools protocol) and pipes
// the frames into ffmpeg, so the video is smooth no matter how fast the machine is.
//
//   python3 -m http.server 5180 --bind 127.0.0.1     (from the project folder)
//   node design/record-demo.mjs [--wall=solar] [--art=book] [--fps=30] [--stills=1,4.5,8] [--story | --hero] [--out=name.mp4]
//
// --stills writes PNGs of those moments instead of a video (handy for checking).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const FPS = Number(args.fps || 30);
const STORY = 'story' in args;   // --story: 1080 × 1920 portrait (Instagram story)
const HERO = 'hero' in args;     // --hero: the website hero's shape, 955 × 900 pt at 1.6× (1528 × 1440)
const W = STORY ? 810 : HERO ? 955 : 1440, H = STORY ? 1440 : 900, SCALE = Number(args.scale || (STORY ? 1080 / 810 : HERO ? 1.6 : 1));
const OW = 2 * Math.round(W * (STORY || HERO ? SCALE : 1) / 2), OH = 2 * Math.round(H * (STORY || HERO ? SCALE : 1) / 2);
const URL_ = `http://127.0.0.1:${args.port || 5180}/design/lab.html?record${STORY ? '&story' : ''}${HERO ? '&hero' : ''}&v=${Date.now()}#wall=${args.wall || 'white'}&art=${args.art || 'book'}`;
const OUT = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'scene', args.out || 'demo.mp4');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9333 + Math.floor(Math.random() * 600);   // fresh port: never attach to a stale Chrome

const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${fs.mkdtempSync('/tmp/rec-')}`, 'about:blank'], { stdio: 'ignore' });
process.on('exit', () => chrome.kill());
process.on('uncaughtException', (e) => { console.error(e); process.exit(1); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function target() {
  for (let i = 0; i < 50; i++) {
    try { const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); const p = list.find((t) => t.type === 'page'); if (p) return p; } catch {}
    await sleep(100);
  }
  throw new Error('Chrome did not start');
}

const page = await target();
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const waits = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const n = ++id; waits.set(n, (m) => (m.error ? reject(new Error(m.error.message)) : resolve(m.result)));
  ws.send(JSON.stringify({ id: n, method, params }));
});
const evaluate = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.value;

try {
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: SCALE, mobile: false });
  await send('Page.enable');
  await send('Page.navigate', { url: URL_ });
  for (let i = 0; i < 100 && !(await evaluate('typeof window.seek === "function"')); i++) await sleep(100);
  // let every image finish loading
  await evaluate('Promise.all([...document.images].map((i) => i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; })))');
  await evaluate(`Promise.all([...document.querySelectorAll('[style*="background-image"]')].map((el) => new Promise((r) => {
    const m = getComputedStyle(el).backgroundImage.match(/url\\("?(.*?)"?\\)/); if (!m) return r(); const i = new Image(); i.onload = i.onerror = r; i.src = m[1]; })))`);
  const DUR = await evaluate('window.DEMO_DURATION');
  const shot = async (t) => {
    // seek() can re-create <img>s (dock icons); wait for each to load + decode, or it's a blank square in the frame
    await evaluate(`window.seek(${t}); Promise.all([...document.images].map((i) => i.decode().catch(() => {})))
      .then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, ${args.settle || 40})))))`);
    return Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
  };

  if (args.stills) {
    for (const t of args.stills.split(',').map(Number)) {
      const f = OUT.replace(/\.mp4$/, `-${t}.png`); fs.writeFileSync(f, await shot(t)); console.log(f);
    }
  } else {
    // frames go to a temp folder first, then one ffmpeg pass (piping PNGs straight in proved flaky)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mac-are-na-demo-'));
    const frames = Math.round(DUR * FPS);
    for (let f = 0; f < frames; f++) {
      fs.writeFileSync(path.join(dir, `${String(f).padStart(5, '0')}.png`), await shot(f / FPS));
      if (f % 30 === 0) process.stdout.write(`\rframe ${f}/${frames}`);
    }
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, '%05d.png'),
      '-vf', `scale=${OW}:${OH}:flags=lanczos`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'slow',
      '-movflags', '+faststart', OUT], { stdio: ['ignore', 'inherit', 'inherit'] });
    const code = await new Promise((r) => ff.on('close', r));
    fs.rmSync(dir, { recursive: true, force: true });
    if (code) throw new Error(`ffmpeg exited ${code}`);
    console.log(`\n${OUT}`);
  }
} finally {
  ws.close(); chrome.kill();
}
