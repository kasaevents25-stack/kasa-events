// One renderer for everything: thumbnails, the live preview and the exported PNG.
// It always draws on a 1080x1920 canvas; the preview is the same canvas scaled by CSS,
// so what the customer sees and what is exported are the same pixels.
import { autoText, shown } from './names.js';
export const W = 1080, H = 1920;
export const FONTS = {
  classic: { group: 'c', name: 'קלאסי', scale: 1, lh: 1.02 },
  elegant: { group: 'c', name: 'מלכותי', scale: 0.84, lh: 1.12 },
  script: { group: 'h', name: 'כתב יד', scale: 1.06, lh: 1.05 },
  clean: { group: 'n', name: 'נקי', scale: 0.84, lh: 1.14 },
  soft: { group: 'n', name: 'עגול', scale: 0.84, lh: 1.14 },
  story: { group: 'c', name: 'סיפורי', scale: 0.88, lh: 1.14 },
  romantic: { group: 'h', name: 'רומנטי', scale: 1, lh: 1.12 },
  flow: { group: 'h', name: 'זורם', scale: 0.98, lh: 1.1 },
  thin: { group: 'n', name: 'עדין', scale: 0.9, lh: 1.14 },
  bold: { group: 'f', name: 'בולט', scale: 0.84, lh: 1.14 },
  drawn: { group: 'h', name: 'מאויר', scale: 1.3, lh: 1 },
  tall: { group: 'f', name: 'גבוה', scale: 1.3, lh: 0.98 },
  fashion: { group: 'c', name: 'אופנתי', scale: 0.92, lh: 1.14 },
  french: { group: 'c', name: 'צרפתי', scale: 0.98, lh: 1.12 },
  drama: { group: 'c', name: 'דרמטי', scale: 0.88, lh: 1.12 },
  noble: { group: 'h', name: 'אצילי', scale: 1, lh: 1.14 },
  personal: { group: 'h', name: 'אישי', scale: 1.04, lh: 1.12 },
  modern: { group: 'n', name: 'מודרני', scale: 0.8, lh: 1.16 },
  retro: { group: 'n', name: 'רטרו', scale: 0.88, lh: 1.14 },
  joy: { group: 'n', name: 'שמח', scale: 0.88, lh: 1.14 },
  sport: { group: 'f', name: 'ספורטיבי', scale: 0.78, lh: 1.16 },
  party: { group: 'f', name: 'מסיבה', scale: 0.76, lh: 1.18 },
  digital: { group: 'f', name: 'דיגיטלי', scale: 1.16, lh: 1.04 },
};
export const FONT_GROUPS = { c: 'קלאסי ואלגנטי', h: 'כתב יד', n: 'נקי ומודרני', f: 'בולט ומסיבתי' };
const SAMPLE = 'אבגשלAbgS&31.12.2026';
export const canvas = (w = W, h = H) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const HEB = /[\u0590-\u05ff]/;
const dirOf = (s) => { const m = s.match(/[A-Za-z\u00c0-\u024f\u0590-\u05ff]/); return m && HEB.test(m[0]) ? 'rtl' : 'ltr'; };

export async function loadFont(id) {
  const f = `60px "Design ${id}"`;
  const got = await document.fonts.load(f, SAMPLE);
  if (!got.length || !document.fonts.check(f, SAMPLE)) throw new Error('font');
}
const images = new Map();
export function loadImage(url) {
  if (!images.has(url)) {
    images.set(url, new Promise((ok, no) => {
      const i = new Image();
      i.onload = () => (i.decode ? i.decode().then(() => ok(i), () => ok(i)) : ok(i));
      i.onerror = () => { images.delete(url); no(new Error('image')); };
      i.src = url;
    }));
  }
  return images.get(url);
}

/* ---------- ornaments (drawn, so they stay sharp and recolour with the palette) ---------- */
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const mix = (hex, k) => { const n = parseInt(hex.slice(1), 16); const to = k > 0 ? 255 : 0, a = Math.abs(k); return `rgb(${[16, 8, 0].map((s) => { const v = (n >> s) & 255; return Math.round(v + (to - v) * a); }).join()})`; };
const cache = new Map();
function cached(key, draw) {
  if (!cache.has(key)) { if (cache.size > 24) cache.delete(cache.keys().next().value); const c = canvas(); draw(c.getContext('2d')); cache.set(key, c); }
  return cache.get(key);
}
function dust(x, o, color) {
  const r = rng(7), R = o.size / 2;
  for (let i = 0; i < 5200; i++) {
    const a = r() * Math.PI * 2, g = (r() + r() + r() - 1.5) / 1.5;
    const wide = i % 5 === 0;
    const d = R + g * (wide ? 46 : 17) * (o.size / 450);
    const s = wide ? 0.7 + r() * 1.5 : 1 + r() * 2.1;
    x.globalAlpha = (wide ? 0.35 : 0.65) + r() * 0.35;
    x.fillStyle = mix(color, r() * 0.75 - 0.25);
    x.beginPath(); x.arc(o.x + Math.cos(a) * d, o.y + Math.sin(a) * d, s, 0, 7); x.fill();
  }
  x.globalAlpha = 1;
}
function leaf(x, px, py, a, len, w) {
  x.save(); x.translate(px, py); x.rotate(a);
  x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(len * 0.25, -w, len * 0.75, -w * 0.8, len, 0); x.bezierCurveTo(len * 0.7, w * 0.55, len * 0.25, w * 0.6, 0, 0); x.fill(); x.restore();
}
function leaves(x, o, color) {
  const R = o.size / 2, k = o.size / 450;
  x.strokeStyle = x.fillStyle = color; x.lineCap = 'round';
  x.lineWidth = 2.6 * k; x.beginPath(); x.arc(o.x, o.y, R, 0, 7); x.stroke();
  for (const [from, dir] of [[Math.PI * 0.62, 1], [-Math.PI * 0.38, 1]]) {
    for (let i = 0; i < 12; i++) {
      const a = from + dir * i * 0.118, size = (34 + 20 * Math.sin((i / 11) * Math.PI)) * k;
      const px = o.x + Math.cos(a) * R, py = o.y + Math.sin(a) * R, t = a + (dir * Math.PI) / 2;
      leaf(x, px, py, t - 0.75, size, size * 0.3);
      if (i % 2 === 0) leaf(x, px, py, t + 0.8, size * 0.82, size * 0.27);
    }
    const e = from + dir * 12 * 0.118; leaf(x, o.x + Math.cos(e) * R, o.y + Math.sin(e) * R, e + Math.PI / 2, 40 * k, 10 * k);
  }
}
function border(x, o, color) {
  const w = o.size, h = H - (W - o.size), l = (W - w) / 2, t = (H - h) / 2, c = 74;
  x.strokeStyle = color;
  const line = (inset, lw) => {
    const a = l + inset, b = t + inset, e = l + w - inset, f = t + h - inset;
    x.lineWidth = lw; x.beginPath();
    x.moveTo(a + c, b); x.lineTo(e - c, b); x.arcTo(e - c, b + c, e, b + c, c); x.lineTo(e, f - c); x.arcTo(e - c, f - c, e - c, f, c);
    x.lineTo(a + c, f); x.arcTo(a + c, f - c, a, f - c, c); x.lineTo(a, b + c); x.arcTo(a + c, b + c, a + c, b, c); x.closePath(); x.stroke();
  };
  line(0, 4); line(16, 1.6);
}
function rings(x, cx, cy, size, color) {
  const r = size * 0.3, off = size * 0.19, lw = size * 0.052;
  const ring = (sx, a, b) => {
    x.save(); x.translate(cx + sx * off, cy); x.rotate(sx * 0.22);
    const g = x.createLinearGradient(-r, -r, r, r);
    [[0, 0.35], [0.35, -0.12], [0.6, 0.45], [1, -0.28]].forEach(([p, k]) => g.addColorStop(p, mix(color, k)));
    x.strokeStyle = g; x.lineWidth = lw; x.beginPath(); x.ellipse(0, 0, r, r * 0.84, 0, a, b); x.stroke(); x.restore();
  };
  ring(-1, 0, 7); ring(1, 0, 7); ring(-1, -1.15, 0.25);
}

/** Strokes one path several times: a soft thick line and fine lines around it. */
function poly(x, cx, cy, R, n, rot, lw) { x.lineWidth = lw; x.beginPath(); for (let i = 0; i <= n; i++) { const a = rot + (i / n) * Math.PI * 2; x[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * R, cy + Math.sin(a) * R); } x.closePath(); x.stroke(); }
function spark(x, px, py, r) { x.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 - Math.PI / 2, q = i % 2 ? r * 0.16 : r; x[i ? 'lineTo' : 'moveTo'](px + Math.cos(a) * q, py + Math.sin(a) * q); } x.closePath(); x.fill(); }
function geometric(x, o, color) {
  const R = o.size / 2, k = o.size / 450; x.strokeStyle = x.fillStyle = color; x.lineJoin = 'round';
  poly(x, o.x, o.y, R, 6, Math.PI / 6, 3.6 * k); poly(x, o.x, o.y, R * 1.05, 6, 0.05, 1.6 * k); poly(x, o.x, o.y, R * 1.05, 6, Math.PI / 3 - 0.05, 1.6 * k);
  for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + (i / 6) * Math.PI * 2; x.beginPath(); x.arc(o.x + Math.cos(a) * R, o.y + Math.sin(a) * R, 6.5 * k, 0, 7); x.fill(); }
}
function heart(x, o, color) {
  const r = rng(11), k = o.size / 450, at = (t) => [o.x + 15.2 * Math.sin(t) ** 3 * 14.6 * k, o.y - (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2.4) * 14.6 * k];
  x.strokeStyle = color; x.lineWidth = 3.4 * k; x.lineJoin = 'round'; x.beginPath(); for (let i = 0; i <= 240; i++) { const p = at((i / 240) * Math.PI * 2); x[i ? 'lineTo' : 'moveTo'](...p); } x.closePath(); x.stroke();
  for (let i = 0; i < 2600; i++) {
    const [px, py] = at(r() * Math.PI * 2), g = ((r() + r() + r() - 1.5) / 1.5) * 24 * k, a = r() * Math.PI * 2;
    x.globalAlpha = 0.35 + r() * 0.6; x.fillStyle = mix(color, r() * 0.75 - 0.25); x.beginPath(); x.arc(px + Math.cos(a) * g, py + Math.sin(a) * g, (0.7 + r() * 1.7) * k, 0, 7); x.fill();
  }
  x.globalAlpha = 1;
}
function flower(x, px, py, R, rot, color) {
  for (const [n, q, w, tone] of [[6, 1, 0.5, 0.1], [5, 0.62, 0.4, 0.45]]) for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2 + (q < 1 ? 0.5 : 0); x.save(); x.translate(px, py); x.rotate(a); x.fillStyle = mix(color, tone + (i % 2) * 0.12);
    x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(R * q * 0.3, -R * w, R * q, -R * w * 0.9, R * q, 0); x.bezierCurveTo(R * q, R * w * 0.9, R * q * 0.3, R * w, 0, 0); x.fill();
    x.strokeStyle = mix(color, -0.35); x.lineWidth = Math.max(1, R * 0.028); x.stroke(); x.restore();
  }
  x.fillStyle = mix(color, -0.3); x.beginPath(); x.arc(px, py, R * 0.15, 0, 7); x.fill();
}
/** A bunch: one large flower, two small ones and leaves that follow the line on both sides. */
function bunch(x, px, py, k, rot, color) {
  const g = (d, a) => [px + Math.cos(rot + a) * d * k, py + Math.sin(rot + a) * d * k];
  x.fillStyle = color;
  for (const s of [1, -1]) for (const [d, a, l] of [[50, 0.1, 64], [44, 0.55, 50], [44, -0.4, 50], [96, 0.02, 46], [92, 0.32, 38]]) { const q = g(d, s === 1 ? a : Math.PI - a); leaf(x, q[0], q[1], s === 1 ? rot + a * 1.3 : rot + Math.PI - a * 1.3, l * k, l * 0.27 * k); }
  flower(x, ...g(62, 0.12), 27 * k, rot, color); flower(x, ...g(60, Math.PI - 0.16), 23 * k, rot + 1, color); flower(x, px, py, 47 * k, rot + 0.3, color);
}
function flowers(x, o, color) {
  const R = o.size / 2, k = o.size / 450; x.strokeStyle = color;
  x.lineWidth = 3 * k; x.beginPath(); x.arc(o.x, o.y, R, 0, 7); x.stroke(); x.lineWidth = 1.4 * k; x.beginPath(); x.arc(o.x, o.y, R - 11 * k, 0, 7); x.stroke();
  for (const a of [Math.PI * 0.75, -Math.PI * 0.25]) bunch(x, o.x + Math.cos(a) * R, o.y + Math.sin(a) * R, k * 0.92, a + Math.PI / 2, color);
}
function stars(x, o, color) {
  const r = rng(5), R = o.size / 2, k = o.size / 450; x.strokeStyle = color; x.lineWidth = 2.2 * k; x.beginPath(); x.arc(o.x, o.y, R, 0, 7); x.stroke();
  for (let i = 0; i < 46; i++) { const a = (i / 46) * Math.PI * 2 + r() * 0.1, d = R + (r() - 0.42) * 46 * k, big = i % 6 === 0; x.fillStyle = mix(color, r() * 0.6 - 0.1); spark(x, o.x + Math.cos(a) * d, o.y + Math.sin(a) * d, (big ? 23 + r() * 9 : 7 + r() * 9) * k); }
}
/** Stepped frame around the names, in the spirit of the 1920s. */
function deco(x, o, color) {
  const w = o.size, h = w * 0.6, k = w / 800; x.strokeStyle = x.fillStyle = color; x.lineJoin = 'miter';
  const box = (i, s, lw) => { const l = o.x - w / 2 + i, t = o.y - h / 2 + i, r = o.x + w / 2 - i, b = o.y + h / 2 - i; x.lineWidth = lw; x.beginPath(); [[l + 2 * s, t], [r - 2 * s, t], [r - 2 * s, t + s], [r - s, t + s], [r - s, t + 2 * s], [r, t + 2 * s], [r, b - 2 * s], [r - s, b - 2 * s], [r - s, b - s], [r - 2 * s, b - s], [r - 2 * s, b], [l + 2 * s, b], [l + 2 * s, b - s], [l + s, b - s], [l + s, b - 2 * s], [l, b - 2 * s], [l, t + 2 * s], [l + s, t + 2 * s], [l + s, t + s], [l + 2 * s, t + s]].forEach((p, n) => x[n ? 'lineTo' : 'moveTo'](...p)); x.closePath(); x.stroke(); };
  box(0, 24 * k, 4 * k); box(14 * k, 24 * k, 1.6 * k);
  for (const s of [-1, 1]) { // fans on the top and bottom edges
    const y = o.y + (s * h) / 2; x.save(); x.globalCompositeOperation = 'destination-out'; x.fillRect(o.x - 74 * k, y - 20 * k, 148 * k, 40 * k); x.restore();
    x.lineWidth = 2.2 * k; for (let i = 0; i <= 8; i++) { const a = Math.PI + (i / 8) * Math.PI, q = (i % 2 ? 48 : 62) * k; x.beginPath(); x.moveTo(o.x + Math.cos(a) * 15 * k, y + 20 * k * s + s * -Math.sin(a) * -15 * k); x.lineTo(o.x + Math.cos(a) * q, y + 20 * k * s + s * Math.sin(a) * q); x.stroke(); }
    x.beginPath(); x.arc(o.x, y + 20 * k * s, 11 * k, 0, 7); x.fill();
  }
}
function corners(x, o, color) {
  const w = o.size, h = H - (W - w), l = (W - w) / 2, t = (H - h) / 2, r = l + w, b = t + h; x.strokeStyle = color; x.lineWidth = 3; x.strokeRect(l, t, w, h); x.lineWidth = 1.4; x.strokeRect(l + 14, t + 14, w - 28, h - 28);
  // Opposite corners only, so the logo and the names keep their room
  for (const [px, py, s] of [[r, t, 1], [l, b, -1]]) {
    x.save(); x.translate(px, py); x.scale(s, s); x.globalCompositeOperation = 'destination-out'; x.fillRect(-150, -8, 160, 40); x.fillRect(-32, -8, 42, 180); x.globalCompositeOperation = 'source-over';
    x.fillStyle = color; for (const [lx, ly, a, n] of [[-120, 30, Math.PI, 104], [-112, 52, 2.75, 84], [-40, 128, Math.PI / 2, 104], [-64, 122, 2, 84], [-150, 20, 3.4, 66], [-22, 162, 1.25, 66], [-95, 90, 2.35, 74]]) leaf(x, lx, ly, a, n, n * 0.26);
    flower(x, -128, 38, 36, 0.4, color); flower(x, -38, 128, 34, 1.3, color); flower(x, -58, 54, 66, 0.2, color); x.restore();
  }
}
const ORNAMENTS = { dust, leaves, border, geometric, heart, flowers, stars, deco, corners };
/** Frames around the whole video stay in place, like the logo. */
export const fullFrame = (o) => !!o && ['border', 'corners'].includes(o.kind);
const SPREAD = { deco: [0.5, 0.36], heart: [0.52, 0.52], geometric: [0.54, 0.54], flowers: [0.58, 0.58] };

/* ---------- photo ---------- */
/** A cut-out stands freely on the video. Any other photo is seen through a window: a soft frame or a circle. */
export const isWindow = (box, cut) => !cut || box.shape !== 'soft';
/** The picture inside its box. shift and scale are fractions of the box. */
export function photoRect(img, box, p, cut) {
  const fit = cut ? Math.min(box.w / img.width, box.h / img.height) : Math.max(box.w / img.width, box.h / img.height);
  const s = cut ? p.s : Math.max(1, p.s), w = img.width * fit * s, h = img.height * fit * s;
  let x = p.x, y = p.y;
  if (!cut) { const mx = (w - box.w) / 2 / box.w, my = (h - box.h) / 2 / box.h; x = Math.min(mx, Math.max(-mx, x)); y = Math.min(my, Math.max(-my, y)); } // always fills the window
  else if (box.shape !== 'soft') { x = Math.min(0.5, Math.max(-0.5, x)); y = Math.min(0.5, Math.max(-0.5, y)); }
  return { x: box.x + (box.w - w) / 2 + x * box.w, y: (cut ? box.y + box.h - h : box.y + (box.h - h) / 2) + y * box.h, w, h };
}
/** The box after the customer resized the whole photo. A cut-out grows from its feet, a window from its middle. */
function sized(box, s, win) {
  if (s === 1) return box;
  const w = Math.round(box.w * s), h = Math.round(box.h * s);
  return { ...box, x: Math.round(box.x + (box.w - w) / 2), y: Math.round(win ? box.y + (box.h - h) / 2 : box.y + box.h - h), w, h };
}
/** Visible area of the photo, before moving. */
function photoArea(img, box, p, cut) {
  if (!img || isWindow(box, cut)) return { l: box.x, t: box.y, r: box.x + box.w, b: box.y + box.h };
  const q = photoRect(img, box, p, true); return { l: q.x, t: q.y, r: q.x + q.w, b: q.y + q.h };
}
/** Path of an arched window or a straight frame. A positive inset goes inwards. */
function framed(x, shape, l, t, w, h, inset) {
  const a = l + inset, b = t + inset, c = l + w - inset, d = t + h - inset, R = (c - a) / 2; x.beginPath();
  if (shape === 'arch') { x.moveTo(a, d); x.lineTo(a, b + R); x.arc(a + R, b + R, R, Math.PI, 0); x.lineTo(c, d); x.closePath(); } else x.rect(a, b, c - a, d - b);
}
function drawPhoto(ctx, img, box, p, cut, accent) {
  const pad = 2, win = isWindow(box, cut), r = photoRect(img, box, p, cut);
  // A free cut-out gets a canvas around the picture itself, so nothing ever hides it.
  const o = win ? { x: box.x, y: box.y, w: box.w, h: box.h } : { x: Math.floor(r.x), y: Math.floor(r.y), w: Math.ceil(r.w) + 1, h: Math.ceil(r.h) + 1 };
  const c = canvas(o.w + pad * 2, o.h + pad * 2), x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, r.x - o.x + pad, r.y - o.y + pad, r.w, r.h);
  x.globalCompositeOperation = 'destination-in';
  if (box.shape === 'circle') { x.beginPath(); x.arc(c.width / 2, c.height / 2, Math.min(box.w, box.h) / 2 - 5, 0, 7); x.fill(); }
  else if (box.shape !== 'soft') { framed(x, box.shape, pad, pad, box.w, box.h, 5); x.fill(); }
  else {
    const l = Math.max(pad, r.x - o.x + pad), t = Math.max(pad, r.y - o.y + pad), e = Math.min(c.width - pad, r.x + r.w - o.x + pad), f = Math.min(c.height - pad, r.y + r.h - o.y + pad);
    const fade = (x0, y0, x1, y1, a, b) => { const g = x.createLinearGradient(x0, y0, x1, y1); a && (g.addColorStop(0, 'transparent'), g.addColorStop(a, '#000')); b && (g.addColorStop(1 - b, '#000'), g.addColorStop(1, 'transparent')); x.fillStyle = g; x.fillRect(0, 0, c.width, c.height); };
    // A cut-out only melts into the caption below. A full photo is softened on every side.
    if (cut) { fade(l, 0, e, 0, 0.06, 0.06); fade(0, t, 0, f, 0.01, 0.3); }
    else { fade(l, 0, e, 0, 0.16, 0.16); fade(0, t, 0, f, 0.13, 0.3); }
  }
  ctx.drawImage(c, o.x - pad, o.y - pad);
  if (box.shape === 'circle') {
    const R = Math.min(box.w, box.h) / 2, cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    ctx.strokeStyle = accent; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(cx, cy, R - 3, 0, 7); ctx.stroke();
    ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(cx, cy, R + 9, 0, 7); ctx.stroke();
  } else if (box.shape !== 'soft') {
    ctx.strokeStyle = accent; ctx.lineWidth = 5; framed(ctx, box.shape, box.x, box.y, box.w, box.h, 3); ctx.stroke(); ctx.lineWidth = 1.8; framed(ctx, box.shape, box.x, box.y, box.w, box.h, -11); ctx.stroke();
  }
}

/* ---------- text ---------- */
function width(ctx, s) { const m = ctx.measureText(s); return Math.max(m.width, m.actualBoundingBoxLeft + m.actualBoundingBoxRight); }
function wrap(ctx, s, max, lines) {
  const words = s.split(/\s+/);
  if (width(ctx, s) <= max) return [s];
  if (lines < 2 || words.length < 2) return null;
  // Most balanced split into two lines
  let best = null;
  for (let i = 1; i < words.length; i++) {
    if (words[i - 1] === '&' && i < words.length) continue; // keep & with the second name
    const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
    const m = Math.max(width(ctx, a), width(ctx, b));
    if (m <= max && (!best || m < best.m)) best = { m, l: [a, b] };
  }
  return best?.l || null;
}
function splitNames(s) {
  let m = s.match(/^(.+?)\s*&\s*(.+)$/); if (m) return [m[1], `& ${m[2]}`];
  m = s.match(/^(.+?)\s+(ו\S.*)$/); return m ? [m[1], m[2]] : null;
}
function fit(ctx, s, item, max, font, k) {
  const f = FONTS[font], set = (z) => { ctx.font = `${z}px "Design ${font}"`; };
  ctx.direction = dirOf(s);
  const full = item.size * f.scale * k;
  const forced = item.split && splitNames(s);
  const done = (z, lines) => ({ lines, size: z, dir: ctx.direction, lh: z * f.lh });
  // One line while it stays close to full size, then two lines, then smaller. Text is never cut.
  if (!forced) for (let z = full; z >= full * (item.lines > 1 ? 0.74 : 0.12); z *= 0.97) { set(z); if (width(ctx, s) <= max) return done(z, [s]); }
  for (let z = full; z >= 8; z *= 0.97) {
    set(z);
    const l = forced ? (forced.every((t) => width(ctx, t) <= max) ? forced : null) : wrap(ctx, s, max, item.lines);
    if (l) return done(z, l);
  }
  set(8); return done(8, [s]);
}
const GAP = { names: 14, initials: 8, date: 16, caption: 14, rings: 10 };
/** The customer's size choice. Names and initials share one, the date has its own. */
const scaleOf = (d, role) => (role === 'date' ? d.scale?.date : role === 'names' || role === 'initials' ? d.scale?.names : 1) || 1;
function rowsOf(ctx, a, d, k) {
  const rows = []; let total = 0;
  for (const it of a.items) {
    if (it.role === 'rings') { rows.push({ it, h: it.size * 0.58 * k.base, size: it.size * k.base }); } else {
      const s = shown(d, (d.text[it.role] || '').trim());
      if (!s) continue;
      const own = k[it.role === 'initials' ? 'names' : it.role] || 1;
      const wide = a.anchor === 'middle' ? Math.min(1.12, Math.max(1, own)) : 1; // a little extra room when enlarged inside a ring
      const t = fit(ctx, s, it, (it.role === 'date' && it.rule ? a.w - 200 : a.w) * wide, d.font, k.base * own);
      rows.push({ it, h: t.lh * t.lines.length, ...t });
    }
  }
  rows.forEach((r, i) => { r.gap = i ? GAP[r.it.role] * k.base + (r.it.rule ? 6 : 0) : 0; total += r.h + r.gap; });
  return { rows, total };
}
function layout(ctx, a, d) {
  // First the normal size, then the customer's choice, so one slider never changes the other text.
  const k = { base: 1, names: 1, date: 1 };
  let r = rowsOf(ctx, a, d, k);
  for (let n = 0; n < 40 && r.total > a.h; n++) { k.base *= 0.95; r = rowsOf(ctx, a, d, k); }
  const names = scaleOf(d, 'names'), date = scaleOf(d, 'date');
  if (names === 1 && date === 1) return r;
  const room = a.anchor === 'middle' ? a.h * 1.08 : a.h < 300 ? a.h * 1.25 : a.h + 190; // a low limit means a photo sits right above
  k.names = names; k.date = date; r = rowsOf(ctx, a, d, k);
  for (let n = 0; n < 40 && r.total > room && k.names > 0.3; n++) { k.names *= 0.95; r = rowsOf(ctx, a, d, k); }
  return r;
}
function drawText(ctx, a, d, pal, out, paint = true, off = null) {
  const { rows, total } = layout(ctx, a, d);
  let y = a.anchor === 'bottom' ? a.y - total : a.y - total / 2;
  for (const r of rows) {
    y += r.gap;
    const m = off && off[r.it.role === 'date' ? 'date' : 'names'];
    if (m) { ctx.save(); ctx.translate(m.x, m.y); }
    if (r.it.role === 'rings') { out.push({ role: 'rings', l: a.x - r.size / 2, r: a.x + r.size / 2, t: y, b: y + r.h }); if (paint) rings(ctx, a.x, y + r.h / 2, r.size, pal.accent === '#FFFFFF' ? '#E9E9E9' : pal.accent); if (m) ctx.restore(); y += r.h; continue; }
    ctx.font = `${r.size}px "Design ${d.font}"`; ctx.direction = r.dir; ctx.textAlign = a.align; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = pal.text;
    ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 1;
    r.lines.forEach((l, i) => {
      const by = y + r.lh * i + r.lh * 0.78;
      if (paint) ctx.fillText(l, a.x, by);
      const q = ctx.measureText(l);
      out.push({ role: r.it.role, l: a.x - q.actualBoundingBoxLeft, r: a.x + q.actualBoundingBoxRight, t: by - q.actualBoundingBoxAscent, b: by + q.actualBoundingBoxDescent, size: r.size });
    });
    if (paint && r.it.rule && a.align === 'center') {
      const half = width(ctx, r.lines[0]) / 2 + 26, cy = y + r.lh * 0.5, len = Math.min(96, a.w / 2 - half);
      ctx.strokeStyle = pal.accent; ctx.lineWidth = 2.5; ctx.beginPath();
      if (len > 12) { ctx.moveTo(a.x - half, cy); ctx.lineTo(a.x - half - len, cy); ctx.moveTo(a.x + half, cy); ctx.lineTo(a.x + half + len, cy); ctx.stroke(); }
    }
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    if (m) ctx.restore();
    y += r.h;
  }
}

/* ---------- whole design ---------- */
export const pick = (t, d) => ({ arr: t.arrangements.find((a) => a.id === d.arrangement) || t.arrangements[0], pal: t.palettes.find((p) => p.id === d.palette) || t.palettes[0] });
export const photoBox = (t, d) => pick(t, d).arr.photo || t.photo;
export const photoId = (p) => (p ? (p.useCut && p.cut ? p.cut : p.source || p.cut) : null);

/** Example photo for previews only. It is never loaded for an exported file. */
export const sample = { url: null, couple: '/app/brand/sample-couple.webp' };

/** Loads everything the design needs. Throws if something is missing, so a half-loaded file is never exported. */
export async function prepare(t, d, logo, url, opt = {}) {
  const res = { sample: null, photo: null, asset: null, logo: null };
  const get = async (id) => { const u = url(id); if (!u) throw new Error('image'); return loadImage(u); };
  const jobs = [loadFont(d.font)];
  if (t.photo && photoId(d.photo)) jobs.push(get(photoId(d.photo)).then((i) => { res.photo = i; }));
  else if (t.photo && opt.placeholder && sample.url) jobs.push(loadImage(sample.url).then((i) => { res.sample = i; }, () => {}));
  if (t.asset?.fileId) jobs.push(get(t.asset.fileId).then((i) => { res.asset = i; }));
  if (logo?.fileId) jobs.push(get(logo.fileId).then((i) => { res.logo = i; }));
  await Promise.all(jobs);
  return res;
}
const union = (l) => l.reduce((a, b) => ({ l: Math.min(a.l, b.l), t: Math.min(a.t, b.t), r: Math.max(a.r, b.r), b: Math.max(a.b, b.b) }));
const shift = (b, m) => ({ ...b, l: b.l + m.x, r: b.r + m.x, t: b.t + m.y, b: b.b + m.y });
/** Keeps moved parts inside the frame. Zero is always allowed, so unmoved designs never change. */
function inside(m, b, over = 0, M = 26) {
  const ox = (b.r - b.l) * over, oy = (b.b - b.t) * over; // a photo may partly leave the frame, text may not
  const c = (v, lo, hi) => Math.min(Math.max(0, hi), Math.max(Math.min(0, lo), v));
  return { x: Math.round(c(m?.x || 0, M - b.l - ox, W - M - b.r + ox)), y: Math.round(c(m?.y || 0, M - b.t - oy, H - M - b.b + oy)) };
}
/**
 * Draws on a cleared 1080x1920 context and returns the boxes of every text line.
 * d.move: names, date and photo move alone, text moves names and date, all moves everything as one group.
 * The logo and a full-frame border always stay in place.
 */
export function draw(ctx, t, d, logo, res, opt = {}) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.clearRect(0, 0, W, H); ctx.imageSmoothingQuality = 'high';
  const { arr, pal } = pick(t, d), o = t.ornament, as = t.asset;
  const words = (out, paint, off) => {
    drawText(ctx, arr, d, pal, out, paint, off);
    if (arr.below) drawText(ctx, { h: 60, anchor: 'middle', align: 'center', x: arr.below.x, y: arr.below.y, w: arr.below.w, items: [{ ...arr.below.item, lines: 1 }] }, d, pal, out, paint, off);
    return out;
  };
  const img = res.photo || (opt.placeholder && res.sample), cut = res.photo ? d.photo.useCut && !!d.photo.cut : true, p = res.photo ? d.photo : { x: 0, y: 0, s: 1 };
  const home = photoBox(t, d), size = res.photo ? Math.min(3, Math.max(0.3, d.move?.photo?.s || 1)) : 1, box = home && sized(home, size, isWindow(home, cut));
  const still = { x: 0, y: 0 };
  // What belongs to the group, and where it is before moving
  const flat = words([], false), parts = []; let photo = null, mp = still;
  if (box && (img || opt.placeholder)) {
    photo = photoArea(img, box, p, cut);
    if (res.photo) { mp = inside(d.move?.photo, photo, 0.5); photo = shift(photo, mp); }
    parts.push({ l: Math.max(0, photo.l), t: Math.max(0, photo.t), r: Math.min(W, photo.r), b: Math.min(H, photo.b) });
  }
  const fixedAsset = as && as.w >= 1000 && as.h >= 1700;
  if (o && !fullFrame(o)) { const [u, v] = (SPREAD[o.kind] || [0.56, 0.56]).map((n) => n * o.size); parts.push({ l: o.x - u, r: o.x + u, t: o.y - v, b: o.y + v }); }
  if (res.asset && !fixedAsset) parts.push({ l: as.x, t: as.y, r: as.x + as.w, b: as.y + as.h });
  const isDate = (b) => b.role === 'date', only = (f) => flat.filter(f), part = (l, m) => (l.length ? inside(m, union(l)) : still);
  const mn = part(only((b) => !isDate(b)), d.move?.names), md = part(only(isDate), d.move?.date);
  const own = flat.map((b) => shift(b, isDate(b) ? md : mn)), mt = part(own, d.move?.text);
  const all = own.map((b) => shift(b, mt)).concat(parts), ma = all.length ? inside(d.move?.all, union(all)) : still;
  const at = (m, fn) => { ctx.save(); ctx.translate(m.x, m.y); fn(); ctx.restore(); };
  const asset = () => at(fixedAsset ? still : ma, () => { const k = Math.min(as.w / res.asset.width, as.h / res.asset.height), w = res.asset.width * k, h = res.asset.height * k; ctx.drawImage(res.asset, as.x + (as.w - w) / 2, as.y + (as.h - h) / 2, w, h); });

  if (res.asset && !as.above) asset();
  if (box) at({ x: ma.x + mp.x, y: ma.y + mp.y }, () => { if (img) drawPhoto(ctx, img, box, p, cut, pal.accent); else if (opt.placeholder) placeholder(ctx, box, pal); });
  const f = o && ORNAMENTS[o.kind];
  if (f) at(fullFrame(o) ? still : ma, () => ctx.drawImage(cached(JSON.stringify([o, pal.accent]), (x) => f(x, o, pal.accent)), 0, 0));
  if (res.asset && as.above) asset();
  const mw = { x: ma.x + mt.x, y: ma.y + mt.y };
  let out; at(mw, () => { out = words([], true, mn === still && md === still ? null : { names: mn, date: md }); });
  if (res.logo) { const w = logo.w, h = (w * res.logo.height) / res.logo.width; ctx.drawImage(res.logo, logo.x - w / 2, logo.y - h / 2, w, h); }
  out = out.map((b) => shift(shift(b, isDate(b) ? md : mn), mw));
  out.move = { text: mt, all: ma, names: mn, date: md, photo: { ...mp, s: size } };
  const area = (f) => { const l = out.filter(f); return l.length ? union(l) : null; };
  out.areas = { text: area(() => true), names: area((b) => !isDate(b)), date: area(isDate), all: all.length ? shift(union(all), ma) : null, photo: photo && shift(photo, ma) };
  out.free = !!(res.photo && home && !isWindow(home, cut));
  return out;
}
function placeholder(ctx, b, pal) {
  const cx = b.x + b.w / 2, s = Math.min(b.w, b.h);
  ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = mix(pal.accent, -0.35);
  const person = (x, y, k) => { ctx.beginPath(); ctx.arc(x, y, s * 0.13 * k, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(x, y + s * 0.42 * k, s * 0.23 * k, s * 0.26 * k, 0, Math.PI, 0); ctx.fill(); };
  ctx.beginPath(); b.shape === 'circle' ? ctx.arc(cx, b.y + b.h / 2, s / 2 - 5, 0, 7) : ctx.rect(b.x, b.y, b.w, b.h); ctx.clip();
  const top = b.y + b.h - s * 0.62; person(cx - s * 0.17, top + s * 0.06, 0.92); person(cx + s * 0.16, top - s * 0.04, 1);
  ctx.restore();
  if (b.shape === 'circle') { ctx.strokeStyle = pal.accent; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(cx, b.y + b.h / 2, s / 2 - 3, 0, 7); ctx.stroke(); }
}
export async function exportPng(t, d, logo, url) {
  const res = await prepare(t, d, logo, url);
  const c = canvas();
  draw(c.getContext('2d'), t, d, logo, res);
  const b = await new Promise((ok) => c.toBlob(ok, 'image/png'));
  if (!b) throw new Error('export');
  return b;
}
export function defaults(t, ev, keep) {
  return {
    templateId: t.id, font: t.fonts.includes(keep?.font) ? keep.font : t.font, palette: t.palettes.some((p) => p.id === keep?.palette) ? keep.palette : t.palette,
    arrangement: t.arrangements[0].id, photo: keep?.photo || null, caps: !!keep?.caps, scale: { names: 1, date: 1, ...keep?.scale },
    text: keep?.text || { ...autoText(ev), caption: '' },
  };
}
