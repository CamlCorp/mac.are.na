// Draws the menu icon for "Add to Are.na": the Are.na mark (logo.js) in white on a black disc
// with a thin white ring, 32×32 px (16pt @2x), supersampled. Usage: node finder/icon.js out.png
const fs = require('fs');
const logo = require('../logo');

const N = 32, C = N / 2, R = 15.5, RING = 1.2, S = 4;
const mark = logo.coverage(N, N, 22);   // mark 22px wide, centred
const buf = Buffer.alloc(N * N * 4);
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  let disc = 0, ring = 0;
  for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
    const r = Math.hypot(x + (sx + 0.5) / S - C, y + (sy + 0.5) / S - C);
    if (r <= R) { disc++; if (r > R - RING) ring++; }
  }
  const i = y * N + x, a = disc / (S * S);
  const white = a ? Math.min(1, ring / disc + mark[i]) : 0;
  buf[i * 4] = buf[i * 4 + 1] = buf[i * 4 + 2] = Math.round(white * 255);
  buf[i * 4 + 3] = Math.round(a * 255);
}
fs.writeFileSync(process.argv[2], logo.png(N, N, buf));
