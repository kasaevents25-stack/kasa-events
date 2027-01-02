import { h, fill, icon, api, ApiError, dialog, toast, mmss, player, readPhoto } from './ui.js';
import { FONTS, fullFrame, sample, defaults, exportPng } from './render.js';
import { TWO, TYPES, joinNames, formatDate, shown } from './names.js';
import { createStage, thumb } from './stage.js';

const root = document.getElementById('app');
const call = api();
const STATUS = { awaiting_details: 'ממתין למילוי', not_started: 'טרם התחילו', in_progress: 'בתהליך', awaiting_processing: 'ממתין לעיבוד', submitted: 'נשלח לבדיקה', approved: 'מאושר' };
const ERRS = { name_missing: 'חסר שם.', bad_date: 'התאריך לא תקין.', wrong_password: 'הסיסמה לא נכונה.', too_many: 'יותר מדי ניסיונות. נסו שוב בעוד רבע שעה.', password_missing: 'עוד לא הוגדרה סיסמת ניהול (ADMIN_PASSWORD, לפחות 12 תווים) ב-Vercel.', not_configured: 'בסיס הנתונים עוד לא חובר ב-Vercel.', storage_missing: 'אחסון הקבצים (Blob) עוד לא חובר ב-Vercel.', title_missing: 'כתבו שם לשיר לפני שמציגים אותו ללקוחות.', link_missing: 'ההודעה חייבת לכלול {link}.', bad_media: 'הקובץ לא נתמך. שיר: MP3 או M4A. סרטון: MP4.', not_submitted: 'האירוע לא ממתין לאישור.', locked: 'האירוע נעול. קודם פותחים אותו מחדש.', too_large: 'הקובץ גדול מדי.', bad_template: 'יש ערך לא תקין בתבנית.' };
const msg = (e) => ERRS[e.code] || e.message;
const guard = (fn) => async (...a) => { const b = a[0]?.currentTarget; if (b) b.disabled = true; try { await fn(...a); } catch (e) { if (e.code === 'login') return login(); toast(msg(e), true); } finally { if (b) b.disabled = false; } };
const btn = (label, fn, cls = '.ghost') => h(`button.btn${cls}`, { type: 'button', onclick: guard(fn) }, label);
/** Until the customer fills in the details the event has a temporary name. */
const pair = (e) => (e.name1 ? joinNames(e.name1, e.name2) : `אירוע חדש #${e.num}`);
const linkOf = (token) => `${location.origin}/my-event#${token}`;
let me;
sample.url = sample.couple;
/** Cuts empty transparent margins, so the logo's size and position refer to the logo itself. */
function trim(c) {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let l = c.width, t = c.height, r = 0, b = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 8) { const p = (i - 3) / 4, x = p % c.width, y = (p / c.width) | 0; if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; }
  if (r <= l || b <= t) return c;
  const o = document.createElement('canvas'); o.width = r - l + 1; o.height = b - t + 1; o.getContext('2d').drawImage(c, -l, -t); return o;
}

function shell(tab, ...kids) {
  player.stop();
  const t = [['events', 'אירועים'], ['songs', 'שירים'], ['templates', 'תבניות'], ['settings', 'לוגו, סרטון והודעה']];
  root.className = 'wrap admin';
  fill(root, h('header.top', h('span.brand', { dir: 'ltr' }, 'Kasa ', h('b', 'Events')), h('button.link', { type: 'button', onclick: guard(async () => { await call('own/logout', { body: {} }); login(); }) }, 'יציאה')),
    h('nav.tabs.main', { 'aria-label': 'ניהול' }, t.map(([id, n]) => h('button', { type: 'button', 'aria-pressed': String(id === tab), onclick: () => { location.hash = id; } }, n))),
    me.storage ? null : h('div.note', h('b', 'אחסון הקבצים עוד לא חובר'), 'אפשר ליצור אירועים ולנהל שירים, אבל העלאת תמונות ואישור עיצוב לא יעבדו עד שמחברים Blob ב-Vercel.'),
    h('main', kids));
}
function login() {
  player.stop();
  const p = h('input', { type: 'password', autocomplete: 'current-password', required: true, id: 'pw' });
  const go = async (e) => { e.preventDefault(); try { await call('login', { body: { password: p.value } }); await boot(); } catch (x) { toast(msg(x), true); p.select(); } };
  root.className = 'wrap admin';
  root.replaceChildren(h('form.login', { onsubmit: go }, h('span.brand', { dir: 'ltr' }, 'Kasa ', h('b', 'Events')), h('h1', 'כניסה לניהול'), h('label.field', 'סיסמה', p), h('button.btn.gold', { type: 'submit' }, 'כניסה')));
  p.focus();
}

/* ---------- events ---------- */
async function events() {
  const { events: list } = await call('own/events');
  let f = 'all';
  const rows = h('div.rows'), sel = h('div.tabs', { role: 'group', 'aria-label': 'סינון' });
  const paint = () => {
    sel.replaceChildren(...[['all', 'הכל'], ['todo', 'מחכים לי'], ['open', 'אצל הלקוח'], ['approved', 'מאושרים']].map(([id, n]) => h('button', { type: 'button', 'aria-pressed': String(f === id), onclick: () => { f = id; paint(); } }, n)));
    const show = list.filter((e) => f === 'all' || (f === 'todo' ? ['submitted', 'awaiting_processing'].includes(e.status) : f === 'open' ? ['awaiting_details', 'not_started', 'in_progress'].includes(e.status) : e.status === f));
    rows.replaceChildren(...(show.length ? show.map((e) => h('button.ev', { type: 'button', onclick: () => { location.hash = `event=${e.id}`; } }, h('b', h('bdi', pair(e))), h('small', e.name1 ? [TYPES[e.type], ' · ', h('bdi', { dir: 'ltr' }, formatDate(e.date))] : e.notes ? h('bdi', e.notes.split('\n')[0].slice(0, 60)) : 'הלקוח עוד לא מילא פרטים', !e.token && ' · הקישור מבוטל'), h(`span.st.${e.status}`, STATUS[e.status]))) : [h('p.empty', list.length ? 'אין אירועים בסינון הזה.' : 'עוד אין אירועים. לחצו על "יצירת קישור ללקוח" ושלחו אותו בוואטסאפ.')]));
  };
  shell('events', h('div.title', h('h1', 'אירועים'), btn('יצירת קישור ללקוח', create, '.gold')), sel, rows); paint();
}
let createKey = null;
/** One press, one event. If the connection drops, pressing again completes the same request and does not add another event. */
async function create() {
  createKey ||= crypto.randomUUID();
  const r = await call('own/eventCreate', { body: { key: createKey } });
  createKey = null;
  location.hash = `event=${r.id}`; toast('הקישור מוכן לשליחה.');
}
function eventForm(e, onSave) {
  const v = { type: e.type || '', name1: e.name1, name2: e.name2 }, names = h('div.formgrid.wide');
  const paint = () => { const two = TWO.includes(v.type), f = (k, l) => h('label.field', l, h('input', { type: 'text', dir: 'auto', maxlength: two ? 38 : 60, value: v[k], oninput: (x) => { v[k] = x.target.value; } })); fill(names, f('name1', two ? 'שם ראשון' : 'השם שיופיע בעיצוב'), two && f('name2', 'שם שני')); };
  const type = h('select', { onchange: (x) => { v.type = x.target.value; paint(); } }, h('option', { value: '', disabled: true, selected: !v.type }, 'בחירה'), Object.entries(TYPES).map(([k, n]) => h('option', { value: k, selected: k === v.type }, n)));
  const date = h('input', { type: 'date', dir: 'ltr', value: e.date || '' }), phone = h('input', { type: 'tel', dir: 'ltr', maxlength: 20, value: e.phone || '' }), notes = h('textarea', { rows: 3, maxlength: 1000, value: e.notes || '' });
  paint();
  return h('form', { onsubmit: guard(async (x) => { x.preventDefault(); await onSave({ ...v, name2: TWO.includes(v.type) ? v.name2 : '', date: date.value, phone: phone.value, notes: notes.value }); }) },
    h('div.formgrid', h('label.field', 'סוג האירוע', type), h('label.field', 'תאריך האירוע', date), names, h('label.field.wide', 'הערות פנימיות (הלקוח לא רואה)', notes), h('label.field', 'טלפון הלקוח, לרישום שלכם (לא חובה)', phone)),
    h('div.acts', h('button.btn.gold', { type: 'submit' }, 'שמירה')));
}

async function copy(t) { try { await navigator.clipboard.writeText(t); toast('הועתק.'); } catch { const i = h('textarea.sr', { value: t }); document.body.append(i); i.select(); const ok = document.execCommand('copy'); i.remove(); toast(ok ? 'הועתק.' : 'ההעתקה נחסמה. סמנו את הקישור והעתיקו ידנית.', !ok); } }
/** No number on purpose: WhatsApp opens its own contact list. Without names the greeting stays natural. */
const message = (e, token) => (e.name1 ? me.message.replaceAll('{names}', pair(e)) : me.message.replace(/[ \t]*\{names\}/g, '')).replaceAll('{link}', linkOf(token));
const wa = (e, token) => `https://wa.me/?text=${encodeURIComponent(message(e, token))}`;
const fileName = (e) => `${pair(e)} ${formatDate(e.date)}`.trim().concat('.png').replace(/[\\/:*?"<>|&]/g, '').replace(/\s+/g, ' ');
const save = (href, name) => { const a = h('a', { href, download: name }); document.body.append(a); a.click(); a.remove(); };

async function event(id) {
  const d = await call('own/event', { query: { id } }), e = { ...d.event, phone: d.phone, notes: d.notes }, again = () => event(id);
  const url = (x) => d.files[x], sent = ['submitted', 'approved'].includes(e.status), a = sent && d.approval;
  const design = a ? a.snapshot.design : e.state?.design, t = a ? a.snapshot.template : d.templates.find((x) => x.id === design?.templateId), logo = a ? a.snapshot.logo : d.logo;
  const song = a ? a.snapshot.song : e.state?.song && { ...e.state.song, ...d.song };
  let stage = null;
  if (design && t) { stage = createStage({ demo: url(d.demo), logo, url }); stage.update(t, design, {}); }
  const post = (r, body, ask, yes = 'כן', cls = '.gold') => async () => { if (ask && !await dialog(ask[0], ask[1], [[yes, true, cls], ['ביטול', false]])) return; await call(r, { body: { id, ...body } }); await again(); };
  const cutIn = h('input.sr', { type: 'file', accept: 'image/png,image/webp', id: 'cut', onchange: guard(async (x) => { const file = x.target.files[0]; if (!file) return; const r = await readPhoto(file, 1600); if (!r.alpha) return toast('בקובץ הזה אין רקע שקוף. צריך PNG אחרי הסרת רקע.', true); await call('own/processed', { raw: r.blob, query: { id } }); toast('התמונה עודכנה בעיצוב, והלקוח יכול להמשיך.'); await again(); }) });
  const songText = !song ? 'עוד לא נבחר' : song.mode === 'surprise' ? 'ביקשו שנבחר עבורם' : [song.title || 'לפי הקישור', song.artist].filter(Boolean).join(' · ');
  shell('events',
    h('button.link', { type: 'button', onclick: () => { location.hash = 'events'; } }, 'חזרה לרשימה'),
    h('div.title', h('h1', h('bdi', pair(e))), h(`span.st.${e.status}`, STATUS[e.status])),
    e.name1 ? h('p.sub', TYPES[e.type], ' · ', h('bdi', { dir: 'ltr' }, formatDate(e.date))) : h('p.sub', 'שלחו את הקישור. השם והתאריך יתעדכנו כאן כשהלקוח ימלא אותם.'), e.notes && h('p.sub', 'הערה: ', h('bdi', e.notes)),
    h('h2', 'קישור אישי'),
    d.token ? [h('div.linkbox', linkOf(d.token)), h('div.acts', btn('העתקת קישור', () => copy(linkOf(d.token)), '.gold'), h('a.btn.ghost', { href: wa(e, d.token), target: '_blank', rel: 'noopener noreferrer' }, 'שיתוף בוואטסאפ'),
      btn('ביטול הקישור', post('own/link', { revoke: true }, ['לבטל את הקישור?', 'הלקוח לא יוכל להיכנס עד שתיצרו קישור חדש. הבחירות שלו נשמרות.'], 'לבטל את הקישור'), '.danger'))]
      : [h('p.empty', 'הקישור מבוטל, והלקוח לא יכול להיכנס.'), btn('יצירת קישור חדש', post('own/link', {}), '.gold')],
    e.name1 && h('h2', 'הבחירות של הלקוח'),
    e.name1 && h('div.two', stage ? h('div.look', stage.el) : h('p.empty', 'עוד לא נבחר עיצוב.'), h('div',
      h('div.sum', h('div', h('small', 'שיר'), h('b', h('bdi', songText)), song && song.mode !== 'surprise' && h('span', 'תחילת הקטע: ', h('bdi', { dir: 'ltr' }, mmss(song.start || 0))), song?.link && h('a.link', { href: song.link, target: '_blank', rel: 'noopener noreferrer nofollow' }, 'פתיחת הקישור ששלחו'))),
      design && t && h('div.sum', h('div', h('small', 'עיצוב'), h('b', t.name), h('span', h('bdi', shown(design, design.text.names))), h('span', h('bdi', design.text.date)), design.text.caption && h('span', h('bdi', shown(design, design.text.caption))), h('span', `${FONTS[design.font].name} · ${t.palettes.find((p) => p.id === design.palette)?.name}`))),
      e.status === 'awaiting_processing' && h('div.note', h('b', 'הלקוח ביקש שתסירו את הרקע'), 'הורידו את תמונת המקור למטה, הסירו רקע, והעלו כאן PNG שקוף.'),
      h('div.acts',
        e.status === 'submitted' && btn('אישור סופי', post('own/approve'), '.gold'),
        a && h('a.btn.gold', { href: `${a.png}&dl=${encodeURIComponent(fileName(e))}`, download: fileName(e) }, 'הורדת PNG סופי'),
        !a && design && t && btn('הורדת טיוטה (PNG)', async () => { const b = await exportPng(t, design, logo, url); const u = URL.createObjectURL(b); save(u, `טיוטה ${fileName(e)}`); setTimeout(() => URL.revokeObjectURL(u), 20000); }),
        sent && btn('פתיחה מחדש לעריכה', post('own/reopen', {}, ['לפתוח מחדש?', 'האישור הקיים יבוטל, והלקוח יצטרך לאשר שוב.'], 'לפתוח')),
        !sent && h('a.btn.ghost', { href: `/my-event#admin=${id}`, target: '_blank', rel: 'noopener' }, 'עריכת העיצוב'),
        !sent && design?.photo && [cutIn, h('label.btn.ghost', { for: 'cut' }, 'העלאת תמונה אחרי הסרת רקע')]),
      !logo.fileId && design && h('p.hint', 'עוד לא הועלה לוגו, ולכן הוא לא מופיע בעיצוב ובקובץ.'))),
    d.pics.length > 0 && [h('h2', 'תמונות שהועלו'), h('div.pics', d.pics.map((p) => h('figure', h('a', { href: `${p.url}&dl=photo`, download: '' }, h('img', { src: p.url, alt: p.kind === 'cut' ? 'תמונה בלי רקע' : 'תמונת מקור', loading: 'lazy' })), p.kind === 'cut' ? 'בלי רקע' : 'מקור')))],
    d.history.length > 0 && [h('h2', 'היסטוריית אישורים'), h('div.rows', d.history.map((x) => h('div.ev', h('b', new Date(x.created_at).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })), h('small', x.revoked_at ? 'בוטל' : x.approved_at ? 'אושר סופית' : 'ממתין לאישור'), h('a.link', { href: `${x.url}&dl=${encodeURIComponent(fileName(e))}`, download: fileName(e) }, 'הקובץ'))))],
    h('details', h('summary', 'פרטי האירוע והערות פנימיות'), h('p.hint', e.name1 ? 'תיקון כאן מעדכן גם את העיצוב, חוץ מטקסט שהלקוח שינה ידנית וקובץ שכבר אושר.' : 'אין צורך למלא: הלקוח ממלא לבד. אפשר לכתוב כאן הערה כדי לזכור למי שלחתם את הקישור.'), eventForm(e, async (v) => {
      const r = await call('own/eventUpdate', { body: { id, ...v } });
      toast(sent && r.event.rev !== e.rev ? 'הפרטים נשמרו. הקובץ שכבר אושר לא השתנה.' : r.kept.length ? 'נשמר. בעיצוב נשאר הטקסט שהלקוח כתב ידנית.' : 'נשמר.'); await again();
    })),
    h('details', h('summary', 'מחיקת האירוע'), h('p.hint', 'מוחק לצמיתות את האירוע, התמונות והקבצים שלו.'), h('div.acts', btn('מחיקה לצמיתות', async () => { if (!await dialog(`למחוק את ${pair(e)}?`, 'אי אפשר לשחזר אחרי המחיקה.', [['למחוק', true, '.danger'], ['ביטול', false]])) return; await call('own/eventDelete', { body: { id } }); location.hash = 'events'; toast('האירוע נמחק.'); }, '.danger'))));
}

/* ---------- uploads of audio and video go straight to the private storage ---------- */
async function sendMedia(kind, file, onP) {
  const ext = file.name.split('.').pop().toLowerCase(), mime = { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'video/mp4' }[ext];
  if (!mime || (kind === 'demo') !== (ext === 'mp4')) throw new ApiError('bad_media');
  const s = await call('own/uploadStart', { body: { kind, mime, size: file.size } });
  await new Promise((ok, no) => { const x = new XMLHttpRequest(); x.open('PUT', s.url); x.setRequestHeader('Content-Type', mime); x.upload.onprogress = (e) => onP?.(Math.round((e.loaded / e.total) * 100)); x.onload = () => (x.status < 300 ? ok() : no(new ApiError('server'))); x.onerror = () => no(new ApiError('offline')); x.send(file); });
  return call('own/uploadDone', { body: { kind, mime, path: s.path, name: file.name } });
}
const filePick = (id, label, accept, fn) => [h('input.sr', { type: 'file', id, accept, onchange: async (e) => { const f = e.target.files[0], l = e.target.nextElementSibling; if (!f) return; const t = l.textContent; try { await fn(f, (p) => { l.textContent = `מעלה ${p}%`; }); } catch (x) { toast(msg(x), true); } finally { l.textContent = t; e.target.value = ''; } } }), h('label.btn.ghost', { for: id }, label)];

/* ---------- songs ---------- */
async function songs() {
  const L = await call('own/library'), again = songs;
  const row = (s, i) => {
    const title = h('input', { type: 'text', dir: 'auto', value: s.title, maxlength: 120, placeholder: 'שם השיר', 'aria-label': 'שם השיר' }), artist = h('input', { type: 'text', dir: 'auto', value: s.artist, maxlength: 120, placeholder: 'אמן', 'aria-label': 'אמן' });
    const act = h('input', { type: 'checkbox', checked: s.active }), rec = h('input', { type: 'checkbox', checked: s.recommended });
    const put = (x = {}) => call('own/song', { body: { id: s.id, title: title.value, artist: artist.value, active: act.checked, recommended: rec.checked, ...x } });
    const ch = async () => { try { await put(); Object.assign(s, { title: title.value, active: act.checked }); toast('נשמר.'); } catch (e) { act.checked = false; toast(msg(e), true); } };
    [title, artist, act, rec].forEach((x) => x.addEventListener('change', ch));
    return h('div.songr', h('div.line', s.audio ? player.button(s.id, s.title || s.note || 'שיר', s.audio) : h('span.noaudio', 'אין קובץ'), h('div.in', title, artist)),
      s.note && h('p.hint', 'המוזיקה מתוך ', s.note), h('div.meta', h('label.ck', act, 'מוצג ללקוחות'), h('label.ck', rec, 'המלצה מהסרטונים'), filePick(`f${i}`, s.hasFile ? 'החלפת קובץ' : 'העלאת קובץ שיר', '.mp3,.m4a,audio/mpeg,audio/mp4', async (f, p) => { const r = await sendMedia('song', f, p); await put({ fileId: r.id }); await again(); }),
        h('button.link', { type: 'button', onclick: guard(async () => { if (await dialog('להסיר את השיר?', 'השיר יוסר מהרשימה. מה שלקוחות כבר אישרו נשאר שמור.', [['להסיר', true, '.danger'], ['ביטול', false]])) { await call('own/song', { body: { id: s.id, remove: true } }); await again(); } }) }, 'הסרה')));
  };
  const todo = L.songs.filter((s) => !s.title), rest = L.songs.filter((s) => s.title);
  shell('songs', h('div.title', h('h1', 'שירים'), btn('שיר חדש', async () => { await call('own/song', { body: { title: 'שיר חדש' } }); await again(); }, '.gold')),
    h('p.sub', 'השינויים נשמרים לבד. קובץ שיר: MP3 או M4A, עד 20MB.'),
    todo.length > 0 && [h('h2', 'חסר להם שם'), h('p.hint', 'אלה השירים מהסרטונים שכבר באתר. השמיעו, כתבו שם ואמן, וסמנו "מוצג ללקוחות".'), todo.map(row)], rest.length > 0 && [h('h2', 'הרשימה'), rest.map((s, i) => row(s, i + 1000))]);
}

/* ---------- templates ---------- */
const DEMO = { name1: 'שובל', name2: 'אבי', date: '2026-12-31' };
async function templates() {
  const L = await call('own/library'), url = (x) => L.files[x];
  shell('templates', h('h1', 'תבניות'), h('p.sub', 'לחצו על תבנית כדי לערוך או להסתיר אותה.'), h('div.grid.adm', L.templates.map((t) => h(`button.card${t.active ? '' : '.off'}`, { type: 'button', onclick: () => editTemplate(t, L) }, h('span.pic', thumb(t, defaults(t, DEMO), L.logo, url)), h('span.cap', t.name, !t.active && ' (מוסתרת)')))));
}
function editTemplate(src, L) {
  const t = JSON.parse(JSON.stringify(src)), act = { v: t.active }; let arr = t.arrangements[0].id;
  const url = (x) => L.files[x], stage = createStage({ demo: url(L.demo), logo: L.logo, url });
  const show = () => stage.update(t, { ...defaults(t, DEMO), arrangement: arr, text: { ...defaults(t, DEMO).text, caption: 'מתחתנים!' } });
  const range = (label, o, k, lo, hi, step = 1) => { const out = h('output', String(o[k])); return h('label.range', label, h('input', { type: 'range', min: lo, max: hi, step, value: String(o[k]), oninput: (e) => { o[k] = +e.target.value; out.textContent = e.target.value; show(); } }), out); };
  const form = h('div');
  const ROLE = { names: 'שמות', initials: 'ראשי תיבות', date: 'תאריך', caption: 'כיתוב', rings: 'טבעות' };
  const paint = () => {
    const a = t.arrangements.find((x) => x.id === arr), box = a.photo || t.photo;
    form.replaceChildren(...[
      h('div.formgrid', h('label.field', 'שם התבנית', h('input', { type: 'text', maxlength: 40, value: t.name, oninput: (e) => { t.name = e.target.value; } }))),
      h('label.ck', h('input', { type: 'checkbox', checked: act.v, onchange: (e) => { act.v = e.target.checked; } }), 'מוצגת ללקוחות'),
      h('details', { open: true }, h('summary', 'טקסט ומיקום'), h('div.opts', t.arrangements.map((x) => h('button.chip', { type: 'button', 'aria-pressed': String(x.id === arr), onclick: () => { arr = x.id; paint(); show(); } }, x.name))),
        range('גובה במסך', a, 'y', 200, 1856), range('ימין-שמאל', a, 'x', 64, 1016), range('רוחב מרבי', a, 'w', 150, 952), a.items.map((i) => range(`גודל: ${ROLE[i.role]}`, i, 'size', 20, 260))),
      box && h('details', h('summary', 'אזור התמונה'), range('ימין-שמאל', box, 'x', 0, 900), range('גובה במסך', box, 'y', 0, 1700), range('רוחב', box, 'w', 160, 1080), range('גובה', box, 'h', 160, 1200), h('div.opts', [['soft', 'קצוות רכים'], ['circle', 'עיגול'], ['arch', 'קשת'], ['rect', 'מלבן']].map(([v, n]) => h('button.chip', { type: 'button', 'aria-pressed': String(box.shape === v), onclick: () => { box.shape = v; paint(); show(); } }, n)))),
      h('details', h('summary', 'מסגרת ועיטור'),
        h('div.opts', [['', 'בלי'], ['dust', 'אבק זהב'], ['leaves', 'עלים'], ['geometric', 'גאומטרי'], ['heart', 'לב'], ['flowers', 'פרחים'], ['stars', 'כוכבים'], ['deco', 'ארט דקו'], ['border', 'מסגרת מלאה'], ['corners', 'פינות פרחים']].map(([v, n]) => h('button.chip', { type: 'button', 'aria-pressed': String((t.ornament?.kind || '') === v), onclick: () => { const full = fullFrame({ kind: v }); t.ornament = v ? { kind: v, x: 540, y: full ? 960 : 1535, size: full ? 1000 : v === 'deco' ? 800 : 450 } : null; paint(); show(); } }, n))),
        t.ornament && [range('ימין-שמאל', t.ornament, 'x', 100, 980), !fullFrame(t.ornament) && range('גובה במסך', t.ornament, 'y', 200, 1800), range('גודל', t.ornament, 'size', 200, 1040)],
        h('p.hint', 'אפשר להעלות מסגרת או עיטור משלכם: PNG עם רקע שקוף ובלי טקסט. תמונה שיש בה טקסט לא תהיה ניתנת לעריכה.'),
        h('div.acts', filePick('orn', t.asset ? 'החלפת הקובץ' : 'העלאת PNG', 'image/png,image/webp', async (f) => { const r = await readPhoto(f, 1920); if (!r.alpha) throw new Error('בקובץ הזה אין שקיפות. צריך PNG עם רקע שקוף.'); const up = await call('own/image', { raw: r.blob }); L.files[up.id] = up.url; t.asset = { fileId: up.id, x: 90, y: 1085, w: 900, h: 800, above: true, ...(t.asset && { ...t.asset, fileId: up.id }) }; paint(); show(); }), t.asset && btn('הסרת הקובץ', () => { t.asset = null; paint(); show(); })),
        t.asset && [range('ימין-שמאל', t.asset, 'x', -200, 1000), range('גובה במסך', t.asset, 'y', -200, 1800), range('רוחב', t.asset, 'w', 80, 1080), range('גובה', t.asset, 'h', 80, 1920), h('label.ck', h('input', { type: 'checkbox', checked: t.asset.above, onchange: (e) => { t.asset.above = e.target.checked; show(); } }), 'מעל התמונה')]),
      h('details', h('summary', 'גופנים וצבעים לבחירת הלקוח'), h('div.meta', Object.entries(FONTS).map(([id, f]) => h('label.ck', h('input', { type: 'checkbox', checked: t.fonts.includes(id), onchange: (e) => { const s = new Set(t.fonts); e.target.checked ? s.add(id) : s.delete(id); if (!s.size) { e.target.checked = true; return toast('צריך לפחות גופן אחד.', true); } t.fonts = Object.keys(FONTS).filter((x) => s.has(x)); if (!s.has(t.font)) t.font = t.fonts[0]; show(); } }), f.name))),
        h('label.field', 'גופן התחלתי', h('select', { onchange: (e) => { t.font = e.target.value; show(); } }, t.fonts.map((f) => h('option', { value: f, selected: f === t.font }, FONTS[f].name)))), h('br'),
        t.palettes.map((p, i) => h('div.pal', h('input', { type: 'text', value: p.name, maxlength: 20, 'aria-label': 'שם הצבע', oninput: (e) => { p.name = e.target.value; } }), ...[['text', 'צבע טקסט'], ['accent', 'צבע עיטור']].map(([k, n]) => h('input', { type: 'color', value: p[k].toLowerCase(), 'aria-label': n, title: n, oninput: (e) => { p[k] = e.target.value.toUpperCase(); t.palette = p.id; show(); } })), h('button.play', { type: 'button', 'aria-label': `הסרת ${p.name}`, disabled: t.palettes.length < 2, onclick: () => { t.palettes.splice(i, 1); if (!t.palettes.some((x) => x.id === t.palette)) t.palette = t.palettes[0].id; paint(); show(); } }, icon('close')))),
        btn('הוספת צבע', () => { t.palettes.push({ id: `c${Date.now().toString(36)}`, name: 'צבע חדש', text: '#FFFFFF', accent: '#C9A84C' }); paint(); })),
    ].filter(Boolean));
  };
  const put = async () => { await call('own/template', { body: { template: t, active: act.v } }); toast('התבנית נשמרה.'); await templates(); };
  shell('templates', h('button.link', { type: 'button', onclick: guard(templates) }, 'חזרה לתבניות'), h('div.two', h('div.look', stage.el), h('div', form, h('div.acts', btn('שמירה', put, '.gold'), btn('שמירה כתבנית חדשה', async () => { t.id = `${t.family}-${Date.now().toString(36)}`; if (t.name === src.name) t.name += ' (עותק)'; await put(); })), h('p.hint', 'שינוי בתבנית לא משפיע על עיצובים שכבר אושרו.'))));
  paint(); show();
}

/* ---------- logo, demo video, message ---------- */
async function setup() {
  const L = await call('own/library'), logo = { ...L.logo }, url = (x) => L.files[x], t = L.templates.find((x) => x.active) || L.templates[0];
  const stage = createStage({ demo: url(L.demo), logo, url }); const show = () => stage.update(t, defaults(t, DEMO));
  const put = (b) => call('own/setting', { body: b }).then(() => toast('נשמר.'));
  const range = (label, k, lo, hi) => { const out = h('output', String(logo[k])); return h('label.range', label, h('input', { type: 'range', min: lo, max: hi, value: String(logo[k]), oninput: (e) => { logo[k] = +e.target.value; out.textContent = e.target.value; show(); }, onchange: () => put({ logo }).catch((e) => toast(msg(e), true)) }), out); };
  const text = h('textarea', { rows: 8, value: L.message, maxlength: 1500 });
  shell('settings', h('h1', 'לוגו, סרטון והודעה'), h('div.two', h('div.look', stage.el), h('div',
    h('h2', 'הלוגו'), h('p.hint', 'PNG עם רקע שקוף. הלקוח רואה אותו ולא יכול להזיז או לשנות.'), h('div.acts', filePick('logo', L.logo.fileId ? 'החלפת לוגו' : 'העלאת לוגו', 'image/png,image/webp', async (f) => { const r = await readPhoto(f, 1600); if (!r.alpha && !await dialog('ללוגו הזה יש רקע', 'בקובץ אין שקיפות, ולכן יופיע מלבן מסביב ללוגו. עדיף PNG שקוף.', [['להשתמש בכל זאת', true], ['ביטול', false]])) return; const png = await new Promise((ok) => (r.alpha ? trim(r.canvas) : r.canvas).toBlob(ok, 'image/png')); const u = await call('own/image', { raw: png }); await put({ logo: { ...logo, fileId: u.id } }); await setup(); })),
    logo.fileId && [range('גודל', 'w', 60, 700), range('ימין-שמאל', 'x', 60, 1020), range('גובה במסך', 'y', 60, 1860)],
    h('h2', 'סרטון הדגמה'), h('p.hint', 'MP4 אנכי (9:16) בלי לוגו ובלי כיתוב, עד 60MB. עדיף 5–15 שניות.'), h('div.acts', filePick('demo', L.demo ? 'החלפת הסרטון' : 'העלאת סרטון', '.mp4,video/mp4', async (f, p) => { await checkVideo(f); const r = await sendMedia('demo', f, p); await put({ demo: { fileId: r.id } }); await setup(); }), L.demo && btn('הסרה', async () => { await put({ demo: { fileId: null } }); await setup(); })),
    h('h2', 'ההודעה ללקוח בוואטסאפ'), h('label.field', '{link} מוחלף בקישור. {names} מוחלף בשמות, ואם הלקוח עוד לא מילא אותם הוא פשוט לא מופיע.', text), h('div.acts', btn('שמירת ההודעה', async () => { await put({ message: text.value }); me.message = text.value; }, '.gold')))));
  show();
}
function checkVideo(f) { return new Promise((ok, no) => { const v = h('video', { preload: 'metadata' }), u = URL.createObjectURL(f); v.muted = true; v.onloadedmetadata = () => { URL.revokeObjectURL(u); Math.abs(v.videoWidth / v.videoHeight - 9 / 16) < 0.02 ? ok() : no(new Error(`הסרטון צריך להיות אנכי ביחס 9:16. הקובץ הזה הוא ${v.videoWidth}×${v.videoHeight}.`)); }; v.onerror = () => no(new Error('הדפדפן לא מצליח לנגן את הסרטון. צריך MP4 בקידוד H.264.')); v.src = u; }); }

/* ---------- routing ---------- */
async function route() {
  const x = location.hash.slice(1); scrollTo(0, 0);
  try { await (x.startsWith('event=') ? event(x.slice(6)) : ({ songs, templates, settings: setup }[x] || events)()); } catch (e) { if (e.code === 'login') login(); else toast(msg(e), true); }
}
let on = false;
async function boot() {
  try { me = await call('own/me'); } catch (e) { if (e.code === 'login') return login(); root.replaceChildren(h('main.center', h('h1', 'עוד לא הכל מחובר'), h('p.sub', msg(e)))); return; }
  if (!on) { on = true; addEventListener('hashchange', route); }
  await route();
}
boot();
