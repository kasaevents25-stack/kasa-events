// The 9:16 preview: demo video (or a drawn backdrop) with the design canvas on top.
import { h, icon } from './ui.js';
import { canvas, draw, photoId, prepare } from './render.js';
export function createStage({ demo, logo, url, note = true }) {
  const cv = canvas(), ctx = cv.getContext('2d');
  cv.className = 'art'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'תצוגה מקדימה של העיצוב על הסרטון');
  let video = null, btn = null;
  if (demo) {
    video = h('video', { playsinline: '', autoplay: '', loop: true, preload: 'auto', poster: demo.endsWith('/dk-loop.mp4') ? demo.replace('.mp4', '.jpg') : null }); video.muted = true; video.setAttribute('muted', ''); video.src = demo;
    // It starts by itself. Phones refuse that for a video that is not on the page yet, or in battery saving mode,
    // so it is tried again when it is ready, when the page returns, and on the first touch anywhere.
    let stopped = false, blocked = false;
    btn = h('button.round', { type: 'button', onclick: () => { stopped = !video.paused; if (stopped) video.pause(); else video.play().catch(() => {}); show(); } });
    const show = () => { const off = video.paused && (stopped || blocked); btn.replaceChildren(icon(off ? 'play' : 'pause')); btn.setAttribute('aria-label', off ? 'הפעלת הסרטון' : 'עצירת הסרטון'); };
    const start = () => { if (stopped || !video.paused || !video.isConnected) return; video.play().then(() => { blocked = false; show(); }, (e) => { blocked = e.name === 'NotAllowedError'; show(); }); };
    for (const n of ['play', 'pause']) video.addEventListener(n, show);
    for (const n of ['loadeddata', 'canplay']) video.addEventListener(n, start);
    const off = new AbortController(), again = (e) => { if (!video.isConnected) return off.abort(); if (!btn.contains(e.target)) start(); };
    requestAnimationFrame(() => { start(); for (const n of ['touchend', 'click', 'visibilitychange']) document.addEventListener(n, again, { capture: true, passive: true, signal: off.signal }); });
    show();
  }
  const grow = h('button.round', { type: 'button', 'aria-label': 'הגדלת התצוגה', onclick: () => { const big = box.classList.toggle('big'); grow.replaceChildren(icon(big ? 'close' : 'grow')); grow.setAttribute('aria-label', big ? 'סגירת התצוגה המוגדלת' : 'הגדלת התצוגה'); } }, icon('grow'));
  const example = h('span.example', { hidden: true }, 'תמונה להמחשה');
  const sel = h('div.sel', { hidden: true }), grip = h('button.grip', { type: 'button', hidden: true, 'aria-label': 'גרירה להגדלה או להקטנה' }, icon('resize'));
  const frame = h(`div.frame${demo ? '' : '.mock'}`, video, cv, example, sel, grip);
  const caption = !demo && note && h('p.hint');
  const box = h('div.stage', h('div.holder', frame, h('div.tools', btn, grow)), caption);
  let run = 0;
  const api = {
    el: box, cv, boxes: [], select: null,
    grip,
    /** Dashed outline around what will move, with a corner arrow where the size can change. */
    outline() { const b = api.select && api.boxes.areas?.[api.select]; sel.hidden = !b; grip.hidden = !b || !['photo', 'names', 'date'].includes(api.select); if (b) {
      // Beside the corner, never on top of a small date. Near the frame's edge it takes the opposite corner.
      const O = 50, M = 56, put = (near, far, lo, hi) => Math.min(hi, Math.max(lo, near >= lo && near <= hi ? near : far));
      grip.style.left = `${(put(b.r + O, b.l - O, M, 1080 - M) / 1080) * 100}%`; grip.style.top = `${(put(b.t - O, b.b + O, M, 1920 - M) / 1920) * 100}%`;
       const P = 10; sel.style.left = `${((b.l - P) / 1080) * 100}%`; sel.style.top = `${((b.t - P) / 1920) * 100}%`; sel.style.width = `${((b.r - b.l + P * 2) / 1080) * 100}%`; sel.style.height = `${((b.b - b.t + P * 2) / 1920) * 100}%`; } }, ready: Promise.resolve(),
    update(t, d, opt = { placeholder: true }) {
      const me = ++run;
      // One label only: without a demo video the background and the photo share it.
      const ex = !!(opt.placeholder && t.photo && !photoId(d.photo));
      example.hidden = !ex || !!caption;
      if (caption) caption.textContent = ex ? 'הרקע והתמונה להמחשה בלבד' : 'הרקע להמחשה בלבד';
      api.ready = prepare(t, d, logo, url, opt).then((res) => { if (me === run) { api.boxes = draw(ctx, t, d, logo, res, opt); api.outline(); cv.dataset.ready = me; box.classList.remove('err'); } },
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
    const res = await prepare(t, d, null, url, { placeholder: true }); const text = draw(sctx, t, d, null, res, { placeholder: true });
    // Widen the crop when long names need more room than the usual view.
    let [x, y, vw, vh] = t.view; const L = Math.min(x, ...text.map((b) => b.l - 34)), R = Math.max(x + vw, ...text.map((b) => b.r + 34)); x = L; vw = R - L;
    const k = Math.min(w / vw, ht / vh), x2 = c.getContext('2d'); x2.imageSmoothingQuality = 'high';
    x2.drawImage(shared, x, y, vw, vh, (w - vw * k) / 2, (ht - vh * k) / 2, vw * k, vh * k);
    c.dataset.ready = 1;
  }).catch(() => {});
  return c;
}
