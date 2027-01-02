// The 9:16 preview: demo video (or a drawn backdrop) with the design canvas on top.
import { h, icon } from './ui.js';
import { canvas, draw, photoId, prepare } from './render.js';
export function createStage({ demo, logo, url, note = true }) {
  const cv = canvas(), ctx = cv.getContext('2d');
  cv.className = 'art'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'תצוגה מקדימה של העיצוב על הסרטון');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let video = null, btn = null;
  if (demo) {
    video = h('video', { playsinline: '', loop: true, preload: 'auto' }); video.muted = true; video.setAttribute('muted', ''); video.src = demo;
    btn = h('button.round', { type: 'button', onclick: () => (video.paused ? video.play().catch(() => {}) : video.pause()) });
    const p = () => { btn.replaceChildren(icon(video.paused ? 'play' : 'pause')); btn.setAttribute('aria-label', video.paused ? 'הפעלת הסרטון' : 'עצירת הסרטון'); };
    video.addEventListener('play', p); video.addEventListener('pause', p); p();
    if (!calm) video.play?.().catch(() => {});
  }
  const grow = h('button.round', { type: 'button', 'aria-label': 'הגדלת התצוגה', onclick: () => { const big = box.classList.toggle('big'); grow.replaceChildren(icon(big ? 'close' : 'grow')); grow.setAttribute('aria-label', big ? 'סגירת התצוגה המוגדלת' : 'הגדלת התצוגה'); } }, icon('grow'));
  const example = h('span.example', { hidden: true }, 'תמונה להמחשה');
  const frame = h(`div.frame${demo ? '' : '.mock'}`, video, cv, example);
  const box = h('div.stage', h('div.holder', frame, h('div.tools', btn, grow)), !demo && note && h('p.hint', 'הרקע להמחשה בלבד. בסרטונים שלכם יופיעו האורחים.'));
  let run = 0;
  const api = {
    el: box, cv, boxes: [], ready: Promise.resolve(),
    update(t, d, opt = { placeholder: true }) {
      const me = ++run;
      example.hidden = !(opt.placeholder && t.photo && !photoId(d.photo));
      api.ready = prepare(t, d, logo, url, opt).then((res) => { if (me === run) { api.boxes = draw(ctx, t, d, logo, res, opt); cv.dataset.ready = me; box.classList.remove('err'); } },
        () => { if (me === run) box.classList.add('err'); });
      return api.ready;
    },
  };
  return api;
}
const shared = canvas(), sctx = shared.getContext('2d', { willReadFrequently: false });
let queue = Promise.resolve();
/** Thumbnail: the real design, cropped to the part where the artwork is. */
export function thumb(t, d, logo, url, w = 400, ht = 340) {
  const c = canvas(w, ht); c.className = 'thumb'; c.setAttribute('aria-hidden', 'true');
  queue = queue.then(async () => {
    const res = await prepare(t, d, null, url, { placeholder: true }); draw(sctx, t, d, null, res, { placeholder: true });
    const [x, y, vw, vh] = t.view, k = Math.min(w / vw, ht / vh), x2 = c.getContext('2d'); x2.imageSmoothingQuality = 'high';
    x2.drawImage(shared, x, y, vw, vh, (w - vw * k) / 2, (ht - vh * k) / 2, vw * k, vh * k);
    c.dataset.ready = 1;
  }).catch(() => {});
  return c;
}
