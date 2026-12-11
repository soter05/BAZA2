// Generates the PWA icons: a dark bunker-style circle with a stylized "B".
// Run with: node scripts/generate-icons.js
const fs = require('node:fs');
const path = require('node:path');
const { PNG } = require('pngjs');

function hexToRgb(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

// Blend src over dst (both [r,g,b,a]) with normal alpha compositing
function blend(dst, src) {
  const sa = src[3] / 255;
  const da = dst[3] / 255;
  const oa = sa + da * (1 - sa);
  if (oa === 0) return [0, 0, 0, 0];
  const out = [0, 1, 2].map((i) => (src[i] * sa + dst[i] * da * (1 - sa)) / oa);
  return [...out, oa * 255];
}

function mix(c1, c2, t) {
  return c1.map((v, i) => v + (c2[i] - v) * t);
}

// Signed distance helpers: negative = inside
const circleSd = (px, py, cx, cy, r) => Math.hypot(px - cx, py - cy) - r;
const roundRectSd = (px, py, x0, y0, x1, y1, r) => {
  const qx = Math.abs(px - (x0 + x1) / 2) - (x1 - x0) / 2 - r;
  const qy = Math.abs(py - (y0 + y1) / 2) - (y1 - y0) / 2 - r;
  const ax = Math.max(qx, 0);
  const ay = Math.max(qy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) + r;
};

// Smooth alpha over an SD edge for clean anti-aliased edges
const coverage = (sd, size) => Math.max(0, Math.min(1, 0.5 - sd / size));

function renderIcon(size) {
  const png = new PNG({ width: size, height: size });
  const cx = size / 2;
  const cy = size / 2;
  const R = size * 0.48; // outer circle radius

  const bgColor = hexToRgb('#17212b'); // panel color
  const bgLight = hexToRgb('#202b38'); // raised color, subtle top-light gradient
  const accent = hexToRgb('#64b5ef'); // app accent blue
  const accentDown = hexToRgb('#5288c1');
  const white = [255, 255, 255, 255];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Normalized coords (-1..1)
      const nx = (x + 0.5) / size * 2 - 1;
      const ny = (y + 0.5) / size * 2 - 1;

      let px = [0, 0, 0, 0]; // transparent background outside the circle

      const circleCov = coverage(circleSd(x + 0.5, y + 0.5, cx, cy, R), 1.2);
      if (circleCov > 0) {
        // Vertical gradient on the disc: lighter top-left to darker bottom
        const t = Math.max(0, Math.min(1, (ny + 1) / 2));
        const disc = mix(bgLight, bgColor, t);
        px = [...disc, 255 * circleCov];

        // Accent ring inset near the rim
        const ringCov = coverage(Math.abs(circleSd(x + 0.5, y + 0.5, cx, cy, R * 0.94)) - size * 0.012, 1.2);
        if (ringCov > 0) {
          px = blend(px, [...mix(accent, accentDown, t), 255 * ringCov * circleCov]);
        }

        // Stylized "B": a strong stem with two rounded bowls and cutouts
        const px0 = x + 0.5;
        const py0 = y + 0.5;
        const stem = roundRectSd(px0, py0, cx - size * 0.2, cy - size * 0.22, cx - size * 0.07, cy + size * 0.22, size * 0.025);
        const topBowl = roundRectSd(px0, py0, cx - size * 0.12, cy - size * 0.22, cx + size * 0.22, cy - size * 0.015, size * 0.09);
        const bottomBowl = roundRectSd(px0, py0, cx - size * 0.12, cy + size * 0.015, cx + size * 0.24, cy + size * 0.22, size * 0.09);
        const bCov = coverage(Math.min(stem, topBowl, bottomBowl), 1.2);
        if (bCov > 0) px = blend(px, [...white, 255 * bCov * circleCov]);

        const topHole = roundRectSd(px0, py0, cx - size * 0.04, cy - size * 0.15, cx + size * 0.12, cy - size * 0.075, size * 0.025);
        const bottomHole = roundRectSd(px0, py0, cx - size * 0.04, cy + size * 0.075, cx + size * 0.14, cy + size * 0.15, size * 0.025);
        for (const hole of [topHole, bottomHole]) {
          const holeCov = coverage(hole, 1.2);
          if (holeCov > 0) px = blend(px, [...disc, 255 * holeCov * circleCov]);
        }
      }

      const idx = (size * y + x) << 2;
      const [r, g, b, a] = px;
      png.data[idx] = Math.round(r);
      png.data[idx + 1] = Math.round(g);
      png.data[idx + 2] = Math.round(b);
      png.data[idx + 3] = Math.round(a);
    }
  }
  return PNG.sync.write(png, { colorType: 6 }); // 8-bit RGBA
}

const outDir = path.join(__dirname, '..', 'public');
for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512]]) {
  const buf = renderIcon(size);
  fs.writeFileSync(path.join(outDir, name), buf);
  console.log(`wrote ${name} (${size}x${size}, ${buf.length} bytes)`);
}
