// Small helpers shared by both pages. All text goes through textContent, never innerHTML.
export function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { kids.unshift(props); props = null; }
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && !['list', 'form', 'type'].includes(k) && typeof v !== 'string') el[k] = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((c) => c != null && c !== false));
  return el;
}
/** Like replaceChildren, but skips null/false and flattens lists. */
export const fill = (el, ...kids) => el.replaceChildren(...kids.flat(4).filter((c) => c != null && c !== false && c !== ''));
const P = {
  play: 'M8 5.5v13l11-6.5z', pause: 'M7 5h3.6v14H7zM13.4 5H17v14h-3.6z', check: 'M5 12.5l4.6 4.5L19 7.5', back: 'M9 5l7 7-7 7', next: 'M15 5l-7 7 7 7', undo: 'M9 7L4 12l5 5M4 12h10a5 5 0 010 10h-2',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 9.5h.01', grow: 'M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6', resize: 'M13 4h7v7M11 20H4v-7M20 4L4 20', close: 'M6 6l12 12M18 6L6 18', note: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM19 16a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z', star: 'M12 4l2.3 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.8 2.7 1.1-5.4-4-3.7 5.4-.6z', plus: 'M12 5v14M5 12h14',
};
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.classList.add('ic', `ic-${name}`);
  p.setAttribute('d', P[name]); s.append(p); return s;
}
export const ERR = {
  offline: 'אין חיבור לאינטרנט. ננסה שוב אוטומטית.', bad_link: 'הקישור לא פעיל. בקשו מ-Kasa Events קישור חדש.', locked: 'הבחירות כבר נשלחו, ולכן הן נעולות לעריכה.', stale: 'העיצוב עודכן ממכשיר אחר.',
  too_large: 'הקובץ גדול מדי.', bad_image: 'הקובץ הזה אינו תמונה נתמכת. נסו JPG או PNG.', too_many_files: 'הועלו יותר מדי תמונות לאירוע הזה. פנו אלינו ונעזור.', awaiting: 'התמונה עדיין אצלנו לעיבוד. נעדכן אתכם כשהיא מוכנה.',
  details_missing: 'קודם ממלאים את פרטי האירוע.', name_missing: 'חסר שם.', bad_date: 'התאריך לא תקין.', bad_type: 'בחרו את סוג האירוע.',
  not_configured: 'השירות עדיין לא הופעל.', storage_missing: 'אחסון הקבצים עדיין לא חובר.', server: 'משהו השתבש אצלנו. נסו שוב בעוד רגע.', song_missing: 'חסרה בחירת שיר.', design_missing: 'חסרה בחירת עיצוב.', photo_missing: 'קודם צריך להעלות תמונה.',
};
export class ApiError extends Error { constructor(code, data, status) { super(ERR[code] || ERR.server); this.code = code; this.data = data; this.status = status; } }
export function api(head = {}) {
  return async (r, { body, raw, query = {}, keepalive } = {}) => {
    const post = body !== undefined || raw !== undefined;
    let res;
    try {
      res = await fetch(`/api/studio?${new URLSearchParams({ r, ...query })}`, { method: post ? 'POST' : 'GET', headers: { ...head, ...(post ? { 'x-ks': '1', 'Content-Type': raw ? 'application/octet-stream' : 'application/json' } : {}) }, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined), cache: 'no-store', credentials: 'same-origin', keepalive });
    } catch { throw new ApiError('offline'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(data.error || 'server', data, res.status);
    return data;
  };
}
export function dialog(title, text, actions) {
  return new Promise((done) => {
    const d = h('dialog.dlg', { 'aria-label': title }, h('h2', title), typeof text === 'string' ? h('p', text) : text,
      h('div.row', actions.map(([label, val, cls]) => h(`button.btn${cls || '.ghost'}`, { type: 'button', onclick: () => { d.close(); done(val); d.remove(); } }, label))));
    d.addEventListener('cancel', () => { done(null); d.remove(); });
    document.body.append(d); d.showModal();
  });
}
let toastT;
export function toast(msg, bad) {
  document.querySelector('.toast')?.remove(); clearTimeout(toastT);
  const t = h(`div.toast${bad ? '.bad' : ''}`, { role: bad ? 'alert' : 'status' }, msg);
  document.body.append(t); toastT = setTimeout(() => t.remove(), bad ? 6000 : 3200);
}
export const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export function parseTime(v) { const m = v.trim().match(/^(?:(\d{1,2})[:.])?(\d{1,2})$/); return m && +m[2] < 60 ? (+m[1] || 0) * 60 + +m[2] : null; }

/** The one audio player of the page: starting a song always stops the previous one. */
const audio = new Audio(); audio.preload = 'none';
let current = null;
const paint = () => document.querySelectorAll('[data-play]').forEach((b) => {
  const on = b.dataset.play === current && !audio.paused;
  if (b.dataset.on === String(on)) return;
  b.dataset.on = on; b.replaceChildren(icon(on ? 'pause' : 'play')); b.setAttribute('aria-label', `${on ? 'עצירה' : 'השמעה'}: ${b.dataset.name}`);
});
['play', 'pause', 'ended', 'emptied'].forEach((e) => audio.addEventListener(e, paint));
audio.addEventListener('error', () => { if (current) { current = null; paint(); toast('לא הצלחנו להשמיע את הקובץ הזה.', true); } });
export const player = {
  el: audio, get id() { return current; },
  async toggle(id, src, at) {
    if (current === id && !audio.paused && at == null) return audio.pause();
    if (current !== id) { audio.pause(); current = id; audio.src = at ? `${src}#t=${at}` : src; } else if (at != null) audio.currentTime = at;
    try { await audio.play(); } catch (e) { if (e.name === 'NotAllowedError') toast('לחצו שוב כדי להשמיע.'); }
  },
  stop() { audio.pause(); },
  button: (id, name, src, at) => { const b = h('button.play', { type: 'button', 'data-play': id, 'data-name': name, onclick: (e) => { e.stopPropagation(); player.toggle(id, src, at?.()); } }); queueMicrotask(paint); return b; },
};

/** Reads a phone photo, fixes rotation, limits size and drops location data. */
export async function readPhoto(file, max = 2200) {
  if (file.size > 40e6) throw new Error('התמונה גדולה מדי (מעל 40MB).');
  const u = URL.createObjectURL(file), i = new Image();
  try { i.src = u; await i.decode(); } catch {
    const heic = /hei[cf]/i.test(file.type + file.name);
    throw new Error(heic ? 'הדפדפן הזה לא יודע לפתוח תמונות HEIC. אפשר לפתוח את הקישור ב-Safari באייפון, או לשלוח לעצמכם את התמונה בוואטסאפ ולהעלות משם.' : 'לא הצלחנו לפתוח את הקובץ. נסו תמונת JPG או PNG.');
  } finally { setTimeout(() => URL.revokeObjectURL(u), 30000); }
  if (Math.min(i.naturalWidth, i.naturalHeight) < 200) throw new Error('התמונה קטנה מדי ותצא מטושטשת. בחרו תמונה גדולה יותר.');
  const png = /png|webp/i.test(file.type);
  for (let m = max; m > 600; m *= 0.8) {
    const k = Math.min(1, m / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height);
    let alpha = false;
    if (png) { const t = document.createElement('canvas'); t.width = t.height = 64; const y = t.getContext('2d'); y.drawImage(c, 0, 0, 64, 64); alpha = y.getImageData(0, 0, 64, 64).data.some((v, n) => n % 4 === 3 && v < 128); }
    const b = await new Promise((ok) => c.toBlob(ok, alpha ? 'image/png' : 'image/jpeg', 0.92));
    if (b && b.size < 4e6) return { blob: b, alpha, canvas: c };
  }
  throw new Error('לא הצלחנו להקטין את התמונה. נסו תמונה אחרת.');
}
