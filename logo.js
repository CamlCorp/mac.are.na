// The Are.na mark: one SVG path, used everywhere (panel, notch, hotspot, menu bar icon, Finder).
// HTML pages inline the same path; the menu bar and Finder icons need PNGs, so this file can also
// rasterize it (even-odd fill, supersampled) and encode a PNG without any dependencies.
const zlib = require('zlib');

const VIEWBOX = [0, 0, 150.4, 89];
const PATH = 'M148.93 62.356l-20.847-16.384c-1.276-1-1.276-2.642 0-3.645l20.848-16.38c1.28-1.002 1.815-2.695 1.19-3.76-.626-1.062-2.374-1.44-3.88-.84l-24.79 9.874c-1.507.606-2.927-.22-3.153-1.83L114.57 2.926C114.34 1.317 113.13 0 111.877 0c-1.247 0-2.456 1.317-2.68 2.925l-3.73 26.467c-.228 1.61-1.646 2.434-3.155 1.83l-24.38-9.71c-1.512-.602-3.975-.602-5.483 0l-24.384 9.71c-1.508.604-2.928-.22-3.154-1.83L41.186 2.925C40.956 1.317 39.748 0 38.5 0c-1.252 0-2.463 1.317-2.688 2.925l-3.73 26.467c-.226 1.61-1.645 2.434-3.153 1.83L4.14 21.35c-1.507-.603-3.252-.223-3.878.838-.625 1.066-.092 2.76 1.184 3.76l20.85 16.38c1.277 1.003 1.277 2.645 0 3.646L1.446 62.356C.166 63.358-.364 65.152.26 66.34c.627 1.19 2.372 1.668 3.877 1.064l24.567-9.866c1.51-.603 2.914.218 3.125 1.828l3.544 26.696c.214 1.607 1.618 2.923 3.12 2.923 1.5 0 2.905-1.315 3.12-2.923l3.55-26.696c.21-1.61 1.62-2.43 3.122-1.828l24.164 9.698c1.506.606 3.97.606 5.477 0l24.16-9.698c1.504-.603 2.91.218 3.125 1.828l3.55 26.696c.212 1.607 1.617 2.923 3.115 2.923 1.502 0 2.907-1.315 3.12-2.923l3.55-26.696c.216-1.61 1.62-2.43 3.124-1.828l24.57 9.866c1.5.604 3.25.125 3.876-1.063.627-1.186.094-2.98-1.185-3.982zM95.89 46.18L77.53 60.315c-1.285.99-3.393.99-4.674 0L54.49 46.18c-1.284-.99-1.294-2.62-.02-3.625l18.4-14.493c1.274-1.005 3.363-1.005 4.638 0l18.4 14.493c1.277 1.004 1.267 2.634-.02 3.626z';

// <svg> markup for pages; size by height, colour from currentColor
const svg = (height, attrs = '') =>
  `<svg viewBox="${VIEWBOX.join(' ')}" height="${height}" width="${(height * VIEWBOX[2] / VIEWBOX[3]).toFixed(1)}" fill="currentColor" fill-rule="evenodd" ${attrs}><path d="${PATH}"/></svg>`;

// ---------- path → polygons (M L H V C Z, absolute and relative; curves flattened) ----------

function polygons(d = PATH) {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g);
  const polys = [];
  let poly = null, x = 0, y = 0, sx = 0, sy = 0, cmd = null, i = 0;
  const num = () => parseFloat(tokens[i++]);
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    switch (cmd.toUpperCase()) {
      case 'M': {
        const nx = num() + (rel ? x : 0), ny = num() + (rel ? y : 0);
        x = sx = nx; y = sy = ny; poly = [[x, y]]; polys.push(poly);
        cmd = rel ? 'l' : 'L';   // further pairs are line-tos
        break;
      }
      case 'L': x = num() + (rel ? x : 0); y = num() + (rel ? y : 0); poly.push([x, y]); break;
      case 'H': x = num() + (rel ? x : 0); poly.push([x, y]); break;
      case 'V': y = num() + (rel ? y : 0); poly.push([x, y]); break;
      case 'C': {
        const ox = rel ? x : 0, oy = rel ? y : 0;
        const x1 = num() + ox, y1 = num() + oy, x2 = num() + ox, y2 = num() + oy, ex = num() + ox, ey = num() + oy;
        for (let t = 1; t <= 12; t++) {
          const u = t / 12, a = (1 - u) ** 3, b = 3 * (1 - u) ** 2 * u, c = 3 * (1 - u) * u * u, e = u ** 3;
          poly.push([a * x + b * x1 + c * x2 + e * ex, a * y + b * y1 + c * y2 + e * ey]);
        }
        x = ex; y = ey;
        break;
      }
      case 'Z': x = sx; y = sy; break;
      default: throw new Error(`logo: unsupported path command ${cmd}`);
    }
  }
  return polys;
}

// coverage 0..1 of the mark at each pixel of a w×h box (mark scaled to `width` px, centred).
// Scanline fill: S sub-rows per pixel, exact horizontal coverage; even-odd, so the centre
// diamond is a hole. Fast enough for 1024px app icons.
function coverage(w, h, width, S = 4, at = null) {
  const k = width / VIEWBOX[2];
  const ox = at ? at[0] : (w - width) / 2, oy = at ? at[1] : (h - VIEWBOX[3] * k) / 2;
  const edges = [];
  for (const p of polygons()) for (let j = 0; j < p.length; j++) {
    const [ax, ay] = p[j], [bx, by] = p[(j + 1) % p.length];
    if (ay !== by) edges.push([ax * k + ox, ay * k + oy, bx * k + ox, by * k + oy]);
  }
  const out = new Float32Array(w * h);
  for (let r = 0; r < h * S; r++) {
    const Y = (r + 0.5) / S, py = Math.floor(r / S), xs = [];
    for (const [ax, ay, bx, by] of edges) {
      if ((ay > Y) !== (by > Y)) xs.push(ax + ((bx - ax) * (Y - ay)) / (by - ay));
    }
    xs.sort((m, n) => m - n);
    for (let j = 0; j + 1 < xs.length; j += 2) {
      const x0 = Math.max(0, xs[j]), x1 = Math.min(w, xs[j + 1]);
      for (let px = Math.floor(x0); px < x1; px++) {
        const cover = Math.min(px + 1, x1) - Math.max(px, x0);
        if (cover > 0) out[py * w + px] += cover / S;
      }
    }
  }
  return out;
}

// ---------- PNG ----------

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function png(w, h, rgba) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// black mark on transparent (for macOS template images, which tint it to fit the menu bar)
function templatePNG(w, h, width) {
  const cov = coverage(w, h, width);
  const buf = Buffer.alloc(w * h * 4);
  cov.forEach((a, i) => { buf[i * 4 + 3] = Math.round(a * 255); });
  return png(w, h, buf);
}

module.exports = { VIEWBOX, PATH, svg, polygons, coverage, png, templatePNG };
