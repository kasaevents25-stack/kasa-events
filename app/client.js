import { h, fill, icon, api, ApiError, ERR, dialog, toast, mmss, parseTime, player, readPhoto } from './ui.js';
import { FONTS, FONT_GROUPS, sample, defaults, fullFrame, isWindow, photoBox, photoId, exportPng, loadImage, W } from './render.js';
import { COUPLE, TWO, TYPES, autoText, joinNames, langOf, toInitials, formatDate, shown, wording } from './names.js';
import { createStage, thumb } from './stage.js';

const root = document.getElementById('app');
const hash = new URLSearchParams(location.hash.slice(1));
const ownerOf = hash.get('admin');
const key = ownerOf ? '' : location.hash.slice(1);
const call = api(ownerOf ? { 'x-event-id': ownerOf } : { 'x-event-key': key });

let S, state, step, filter = 'all', past = [], lastKey = '', lastAt = 0;
const url = (id) => S.files[id];
const tpl = () => S.templates.find((t) => t.id === state.design?.templateId);
const clone = (x) => JSON.parse(JSON.stringify(x));
const locked = () => ['submitted', 'approved'].includes(S.event.status);

/* ---------- saving ---------- */
let dirty = false, busy = null, timer, retry = 0, failed = false;
const saveEl = h('p.save', { role: 'status', 'aria-live': 'polite' });
function paintSave(t, cls = '') { saveEl.textContent = t; saveEl.className = `save ${cls}`; }
function changed() { dirty = true; paintSave('שומר…'); clearTimeout(timer); timer = setTimeout(() => flush().catch(() => {}), 900); }
async function flush() {
  clearTimeout(timer);
  while (busy) await busy.catch(() => {});
  if (!dirty) return;
  dirty = false;
  busy = call('ev/save', { body: { rev: S.event.rev, state } });
  try {
    const r = await busy; S.event.rev = r.rev; S.event.status = r.status; retry = 0; failed = false;
    if (!dirty) paintSave('נשמר', 'ok');
  } catch (e) {
    if (e.code === 'stale' || e.code === 'locked') { paintSave(''); await reload(e.message); throw e; }
    dirty = true; failed = true;
    paintSave(e.code === 'offline' ? 'אין חיבור. השינויים עוד לא נשמרו' : 'השמירה נכשלה. מנסים שוב', 'bad');
    timer = setTimeout(() => flush().catch(() => {}), Math.min(30000, 2000 * 2 ** retry++));
    throw e;
  } finally { busy = null; }
}
addEventListener('online', () => failed && flush().catch(() => {}));
addEventListener('pagehide', () => { if (dirty && !busy) { call('ev/save', { body: { rev: S.event.rev, state }, keepalive: true }).then((r) => { S.event.rev = r.rev; }).catch(() => { dirty = true; }); dirty = false; } });
addEventListener('pageshow', (e) => { if (e.persisted) reload(); });
async function reload(msg) { S = await call('ev/get'); adopt(); render(); if (msg) toast(msg); }
const filled = () => !!(S.event.name1 && S.event.date);
function adopt() {
  sample.url = [...COUPLE, 'other'].includes(S.event.type) ? sample.couple : null;
  state = { step: 'song', song: null, design: null, lang: null, words: {}, ...S.event.state }; past = []; dirty = false;
  if (state.design && !tpl() && !locked()) state.design = null;
  step = locked() ? 'done' : !filled() ? 'details' : state.step === 'edit' && !state.design ? 'design' : state.step;
}

/* ---------- frame of every screen ---------- */
const STEPS = [['details', 'פרטים'], ['song', 'שיר'], ['design', 'עיצוב'], ['review', 'אישור']];
function go(s) { player.stop(); document.querySelector('.toast.bad')?.remove(); step = s; if (s !== 'details' && state.step !== s) { state.step = s; changed(); } render(); scrollTo(0, 0); root.querySelector('h1')?.focus({ preventScroll: true }); }
function logoEl() { return S.logo.fileId ? h('img.brand-img', { src: url(S.logo.fileId), alt: 'Kasa Events' }) : h('span.brand', { dir: 'ltr' }, 'Kasa ', h('b', 'Events')); }
function shell(kicker, title, sub, content, foot) {
  const e = S.event, cur = step === 'edit' ? 'design' : step;
  root.className = `wrap s-${step}`;
  fill(root,
    h('header.top', h('p.who', filled() && [h('bdi', joinNames(e.name1, e.name2)), h('span', ' · '), h('bdi', { dir: 'ltr' }, formatDate(e.date))]), logoEl()),
    step !== 'done' && filled() && h('nav.steps', { 'aria-label': 'שלבים' }, STEPS.map(([id, name]) => h('button', { type: 'button', 'aria-current': id === cur ? 'step' : null, onclick: () => tryGo(id) }, name))),
    ownerOf && h('p.owner', 'צפייה בתור מנהל. השינויים נשמרים באירוע של הלקוח.'),
    h('main', h('div.head', h('div', h('p.kicker', kicker), h('h1', { tabindex: '-1' }, title), sub && h('p.sub', sub)), step !== 'done' && saveEl), content),
    foot && h('div.foot', h('div.foot-in', foot)));
}
async function tryGo(id) {
  if (step === 'details' && id !== 'details' && leaveDetails && !await leaveDetails()) return;
  if (id === 'review' && !state.design) { toast('קודם בוחרים עיצוב.'); return go('design'); }
  go(id);
}
const cta = (label, fn, arrow) => h('button.btn.gold', { type: 'button', onclick: fn }, label, arrow && icon('next'));

/* ---------- step 1: details of the event ---------- */
const NAME_LABEL = { bar: 'שם חתן בר המצווה', bat: 'שם כלת בת המצווה', brit: 'השם שיופיע בעיצוב', birthday: 'שם חוגג או חוגגת יום ההולדת', business: 'שם החברה או האירוע' };
let leaveDetails = null;
function detailsStep() {
  const e = S.event, first = !filled(), v = { type: e.type || '', name1: e.name1, name2: e.name2, date: e.date || '' };
  const types = h('fieldset.opts.types'), names = h('div.names'), now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const date = h('input', { type: 'date', dir: 'ltr', id: 'd-date', value: v.date, required: true, oninput: (x) => { v.date = x.target.value; blank(); } });
  const blank = () => date.classList.toggle('blank', !date.value);
  const field = (k, label) => h('label.field', h('span', label), h('input', { type: 'text', dir: 'auto', id: `d-${k}`, maxlength: TWO.includes(v.type) ? 38 : 60, value: v[k], autocomplete: 'off', oninput: (x) => { v[k] = x.target.value; } }));
  const when = h('div.names', h('label.field', h('span', 'תאריך האירוע'), h('span.datebox', date, h('span.ph', { 'aria-hidden': 'true' }, 'בחירת תאריך'))), h('p.hint', 'התאריך משמש כאן רק לעיצוב. הוא לא קובע הזמנה ולא משנה הזמנה קיימת.'));
  const paint = () => {
    types.replaceChildren(h('legend', 'איזה אירוע חוגגים?'), ...Object.entries(TYPES).map(([id, n]) => h('button.chip', { type: 'button', 'aria-pressed': String(v.type === id), onclick: () => { v.type = id; paint(); } }, n)));
    when.hidden = !v.type;
    fill(names, v.type && (TWO.includes(v.type) ? [field('name1', 'שם ראשון'), field('name2', COUPLE.includes(v.type) ? 'שם שני' : 'שם שני (לא חובה)')] : field('name1', NAME_LABEL[v.type])), v.type && h('p.hint', 'כתבו בעברית או באנגלית, בדיוק כמו שתרצו לראות בסרטונים.'));
  };
  const bad = (m, el) => { toast(m, true); el?.focus(); return false; };
  const btn = cta(first ? 'המשך לבחירת שיר' : 'שמירת הפרטים', () => leaveDetails().then((ok) => ok && go(first ? 'song' : state.step)), true);
  leaveDetails = async () => {
    const two = TWO.includes(v.type), n = { type: v.type, name1: v.name1.trim(), name2: two ? v.name2.trim() : '', date: v.date };
    if (!n.type) return bad('בחרו את סוג האירוע.');
    if (!n.name1) return bad(two ? 'כתבו את השם הראשון.' : 'כתבו את השם שיופיע בעיצוב.', document.getElementById('d-name1'));
    if (COUPLE.includes(n.type) && !n.name2) return bad('כתבו את השם השני.', document.getElementById('d-name2'));
    if (!n.date) return bad('בחרו את תאריך האירוע.', date);
    if (n.date !== e.date && n.date < today) return bad('התאריך שבחרתם כבר עבר. בדקו את היום, החודש והשנה.', date);
    if (!first && ['type', 'name1', 'name2', 'date'].every((k) => n[k] === (e[k] || ''))) return true;
    btn.disabled = true;
    try {
      await flush();
      const r = await call('ev/details', { body: { rev: S.event.rev, ...n } });
      S.event = r.event; sample.url = [...COUPLE, 'other'].includes(r.event.type) ? sample.couple : null; state = { ...state, design: S.event.state.design ?? state.design, words: S.event.state.words || {} }; past = [];
      if (r.kept.includes('names') && state.lang && state.lang !== langOf(S.event)) toast(`הפרטים נשמרו. בעיצוב מופיעים השמות ${state.lang === 'en' ? 'באנגלית' : 'בעברית'}, אז כדאי לעדכן גם אותם.`);
      else if (r.kept.length) toast(`את ${r.kept.length > 1 ? 'השמות והתאריך' : r.kept[0] === 'names' ? 'השמות' : 'התאריך'} בעיצוב שיניתם קודם ידנית, ולכן הם נשארו. אפשר לעדכן אותם בשלב העיצוב.`);
      paintSave('נשמר', 'ok');
      return true;
    } catch (x) { if (x.code === 'stale') await reload(x.message); else if (x.code === 'locked') await reload(x.message); else toast(x.message, true); return false; } finally { btn.disabled = false; }
  };
  shell('01 / פרטים', 'קצת על האירוע שלכם', 'השמות והתאריך יופיעו בעיצוב של הסרטונים', h('div.details', types, names, when), btn);
  paint(); blank();
}

/* ---------- step 2: song ---------- */
function timeField(get, set, name, songId, src) {
  const inp = h('input', { type: 'text', inputmode: 'numeric', dir: 'ltr', maxlength: 5, value: mmss(get()), 'aria-label': `תחילת הקטע${name ? ` בשיר ${name}` : ''}, דקות ושניות`, onfocus: (e) => e.target.select(), onchange: (e) => { let v = e.target.value.trim(); if (/^\d{3,4}$/.test(v)) v = `${v.slice(0, -2)}:${v.slice(-2)}`; const t = parseTime(v); if (t == null) toast('כתבו זמן בדקות ושניות, למשל 00:42', true); else set(t); e.target.value = mmss(get()); } });
  const bump = (n) => () => { set(Math.max(0, get() + n)); inp.value = mmss(get()); };
  return h('div.time', h('div.time-l', h('span', 'תחילת הקטע'), src && h('button.link', { type: 'button', onclick: () => { if (player.id !== songId || !player.el.currentTime) return toast('השמיעו את השיר ולחצו כשמגיעים לרגע הנכון.'); set(Math.floor(player.el.currentTime)); inp.value = mmss(get()); toast(`הקטע יתחיל ב-${mmss(get())}`); } }, 'לקבוע לפי הנגינה')),
    h('div.stepper', { dir: 'ltr' }, h('button', { type: 'button', 'aria-label': 'חמש שניות אחורה', onclick: bump(-5) }, '−'), inp, h('button', { type: 'button', 'aria-label': 'חמש שניות קדימה', onclick: bump(5) }, '+')));
}
function songStep() {
  const song = () => state.song || {};
  const body = h('div.songs');
  const set = (s) => { state.song = s; changed(); paint(); };
  function row(s) {
    const on = song().mode === 'list' && song().songId === s.id, id = `s-${s.id}`;
    return h(`li.song${on ? '.on' : ''}`,
      h('div.song-row',
        h('label', { for: id }, h('input', { type: 'radio', name: 'song', id, checked: on, onchange: () => set({ mode: 'list', songId: s.id, start: 0 }) }), h('span.dot', icon('check')), h('span.song-t', h('bdi', s.title), s.artist && h('small', h('bdi', s.artist)))),
        s.audio ? player.button(s.id, s.title, s.audio, () => (song().songId === s.id && player.id !== s.id ? song().start : null)) : h('span.noaudio', 'אין השמעה')),
      on && timeField(() => song().start || 0, (v) => { state.song.start = v; changed(); }, s.title, s.id, s.audio));
  }
  function paint() {
    const focus = document.activeElement?.id;
    const rec = S.songs.filter((s) => s.recommended), rest = S.songs.filter((s) => !s.recommended), o = song();
    const field = (k, label, attrs) => h('label.field', h('span', label), h('input', { dir: 'auto', value: o[k] || '', oninput: (e) => { state.song[k] = e.target.value; changed(); }, ...attrs }));
    body.replaceChildren(...[
      rec.length && h('section', h('h2', 'המלצות מהסרטונים שלנו'), h('ul.list', rec.map(row))),
      rest.length && h('section', h('h2', rec.length ? 'עוד שירים' : 'השירים שלנו'), h('ul.list', rest.map(row))),
      !S.songs.length && h('p.empty', 'רשימת השירים עוד בהכנה. אפשר לכתוב לנו איזה שיר תרצו, או להשאיר לנו לבחור.'),
      h('section', h('ul.list',
        h(`li.song${o.mode === 'other' ? '.on' : ''}`, h('div.song-row', h('label', { for: 's-other' }, h('input', { type: 'radio', name: 'song', id: 's-other', checked: o.mode === 'other', onchange: () => set({ mode: 'other', title: '', artist: '', link: '', start: 0 }) }), h('span.dot', icon('check')), h('span.song-t', 'שיר אחר'))),
          o.mode === 'other' && h('div.other', field('title', 'שם השיר', { maxlength: 120 }), field('artist', 'אמן', { maxlength: 120 }),
            field('link', 'קישור לשיר (לא חובה)', { type: 'url', inputmode: 'url', dir: 'ltr', placeholder: 'https://', maxlength: 500, autocapitalize: 'off' }), h('p.hint', 'הקישור עוזר לנו לזהות את השיר. הוא לא מושמע כאן.'),
            timeField(() => song().start || 0, (v) => { state.song.start = v; changed(); }))),
        h(`li.song${o.mode === 'surprise' ? '.on' : ''}`, h('div.song-row', h('label', { for: 's-sur' }, h('input', { type: 'radio', name: 'song', id: 's-sur', checked: o.mode === 'surprise', onchange: () => set({ mode: 'surprise' }) }), h('span.dot', icon('check')), h('span.song-t', 'נשמח שתבחרו עבורנו')))))),
    ].filter(Boolean));
    if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
  }
  shell('02 / מוזיקה', 'איזה שיר ילווה אתכם?', 'השיר שיתנגן בסרטונים של האורחים', body, cta('המשך לעיצוב', () => { if (!songOk()) return toast(song().mode === 'other' ? 'כתבו שם של שיר או הדביקו קישור.' : 'בחרו שיר, או השאירו לנו לבחור.'); go('design'); }, true));
  paint();
}
function songOk() { const s = state.song; return !!s && (s.mode === 'surprise' || (s.mode === 'list' && S.songs.some((x) => x.id === s.songId)) || (s.mode === 'other' && !!(s.title?.trim() || /^https?:\/\/\S+\.\S+/i.test(s.link || '')))); }

/* ---------- language of the names on the design ---------- */
const LANG = { he: 'עברית', en: 'English' };
const lang = () => state.lang || langOf(S.event);
/** A design for this template, with the names in the chosen language. */
function fresh(t, keep) { const d = defaults(t, S.event, keep); if (!keep) { Object.assign(d.text, wording(S.event, state)); d.caps = !!state.caps; } return d; }
function askNames(to) {
  return new Promise((done) => {
    const two = TWO.includes(S.event.type), en = to === 'en', err = h('p.err', { role: 'alert' });
    const inp = (label) => h('input', { type: 'text', dir: en ? 'ltr' : 'rtl', lang: to, maxlength: two ? 38 : 60, autocomplete: 'off', autocapitalize: 'words', 'aria-label': label });
    const a = inp(two ? 'שם ראשון' : 'השם'), b = two && inp('שם שני'), L = en ? 'באנגלית' : 'בעברית';
    const end = (v) => { d.close(); d.remove(); done(v); };
    const ok = (s) => (en ? /[a-z]/i.test(s) && !/[\u0590-\u05ff]/.test(s) : /[\u05d0-\u05ea]/.test(s));
    const go = (e) => {
      e.preventDefault();
      const n1 = a.value.trim(), n2 = b ? b.value.trim() : '', need2 = b && S.event.name2;
      const bad = !ok(n1) ? a : (need2 || n2) && !ok(n2) ? b : null;
      if (bad) { err.textContent = `כתבו את השם ${L}.`; return bad.focus(); }
      const w = autoText({ name1: n1, name2: n2, type: S.event.type }); end({ names: w.names, initials: w.initials });
    };
    const d = h('dialog.dlg', { 'aria-label': `השמות ${L}` }, h('form', { onsubmit: go }, h('h2', `איך כותבים את ${two && S.event.name2 ? 'השמות' : 'השם'} ${L}?`), h('p.hint', 'כתבו בדיוק כמו שתרצו לראות בעיצוב.'),
      h('div.names', h('label.field', h('span', h('bdi', S.event.name1)), a), b && h('label.field', h('span', h('bdi', S.event.name2 || 'שם שני (לא חובה)')), b)), err,
      h('div.row', h('button.btn.gold', { type: 'submit' }, 'הצגה בעיצובים'), h('button.btn.ghost', { type: 'button', onclick: () => end(null) }, 'ביטול'))));
    d.addEventListener('cancel', () => { d.remove(); done(null); });
    document.body.append(d); d.showModal(); a.focus();
  });
}
async function setLang(to) {
  const from = lang(); if (to === from) return false;
  let w = state.words?.[to] || (to === langOf(S.event) ? wording(S.event, { lang: to }) : null);
  if (!w) { w = await askNames(to); if (!w) return false; }
  // Wording edited by hand is remembered, so switching back and forth loses nothing.
  const cur = state.design ? { names: state.design.text.names, initials: state.design.text.initials } : wording(S.event, state);
  state.words = { ...state.words, [from]: cur, [to]: w }; state.lang = to; past = [];
  if (state.design) state.design = { ...state.design, text: { ...state.design.text, ...w } };
  changed();
  if (to === 'en' && /[\u0590-\u05ff]/.test(state.design?.text.caption || '')) toast('השמות הוחלפו לאנגלית. הכיתוב הקצר נשאר בעברית, ואפשר לשנות אותו בכיתוב.');
  return true;
}
const capsOn = () => !!(state.design ? state.design.caps : state.caps);
function setCaps(v) { if (state.design) { record('caps'); state.design.caps = v; } state.caps = v; changed(); }
const langBar = (after) => h('div.lang', { role: 'group', 'aria-label': 'שפת השמות בעיצוב' }, h('span', 'שפת השמות'), h('div.lang-row', h('div.seg', Object.entries(LANG).map(([l, n]) => h('button', { type: 'button', lang: l, 'aria-pressed': String(lang() === l), onclick: async () => { if (await setLang(l)) after(); } }, n))),
  lang() === 'en' && h('button.chip.caps', { type: 'button', 'aria-pressed': String(capsOn()), onclick: () => { setCaps(!capsOn()); after(); } }, h('b', { 'aria-hidden': 'true', dir: 'ltr' }, 'AA'), 'אותיות גדולות')));

/* ---------- step 3: choosing a design ---------- */
function designStep() {
  const grid = h('div.grid'), tabs = h('div.tabs', { role: 'group', 'aria-label': 'סינון עיצובים' });
  const thumbs = new Map(), langs = h('div');
  const open = () => { if (!state.design) return toast('בחרו עיצוב כדי להמשיך.'); go('edit'); };
  function paint() {
    langs.replaceChildren(langBar(() => { thumbs.clear(); paint(); }));
    tabs.replaceChildren(...[['all', 'הכל'], ['photo', 'עם תמונה'], ['frame', 'מסגרות']].map(([id, n]) => h('button', { type: 'button', 'aria-pressed': String(filter === id), onclick: () => { filter = id; paint(); } }, n)));
    grid.replaceChildren(...S.templates.filter((t) => filter === 'all' || (filter === 'photo' ? !!t.photo : !t.photo)).map((t) => {
      const on = state.design?.templateId === t.id;
      if (!thumbs.has(t.id)) thumbs.set(t.id, thumb(t, fresh(t, state.design && { ...state.design, font: t.font, palette: t.palette }), S.logo, url));
      return h(`button.card${on ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(on), onclick: () => { if (!on) { state.design = fresh(t, state.design); past = []; changed(); paint(); } } }, h('span.pic', thumbs.get(t.id), on && h('span.dot.in', icon('check'))), h('span.cap', t.name));
    }));
  }
  shell('03 / עיצוב', 'הסגנון שלכם', 'כך ייראו השמות והתאריך על הסרטונים', [langs, tabs, grid, !photoId(state.design?.photo) && h('p.hint.under', 'התמונה בעיצובים היא להמחשה בלבד. אחרי הבחירה תוכלו להעלות תמונה שלכם.')], cta('התאמה אישית', open, true));
  paint();
}

/* ---------- step 3b: editing ---------- */
// What is being edited: a part of the design ('photo', 'names', 'date'), a group ('all', 'text'), 'style', or nothing.
let view = null, inner = false, opening = null;
function record(k) { const now = Date.now(); if (k !== lastKey || now - lastAt > 1200) { past.push(clone(state.design)); if (past.length > 60) past.shift(); } lastKey = k; lastAt = now; }
function editStep() {
  const t = tpl(); if (!t) return go('design');
  foldPhoto(t); view = opening; opening = null; inner = false;
  const stage = createStage({ demo: url(S.demo), logo: S.logo, url });
  const controls = h('div.controls'), tabs = h('div.tabs', { role: 'group', 'aria-label': 'מה לערוך' });
  const undo = h('button.tool', { type: 'button', onclick: () => { if (past.length) { state.design = past.pop(); state.caps = !!state.design.caps; lastKey = ''; after(); paint(); } } }, icon('undo'));
  undo.setAttribute('aria-label', 'ביטול השינוי האחרון');
  const reset = () => h('button.btn.ghost', { type: 'button', onclick: async () => { if (await dialog('לאפס את העיצוב?', 'השמות, הצבע, הגופן ומיקום התמונה יחזרו למצב ההתחלתי. התמונה שהעליתם תישאר.', [['לאפס', true, '.gold'], ['ביטול', false]])) { record('reset'); const p = state.design.photo; state.design = fresh(t); state.design.photo = p && { ...p, x: 0, y: 0, s: 1 }; after(); paint(); } } }, 'איפוס העיצוב');
  const after = () => { changed(); stage.update(t, state.design); undo.disabled = !past.length; };
  const edit = (k, fn) => { record(k); fn(state.design); after(); };
  /** Inside a frame or a circle, dragging in the photo tab chooses what is seen through it. */
  const windowed = () => { const p = state.design.photo, b = photoBox(t, state.design); return !!p && !!b && isWindow(b, p.useCut && !!p.cut); };
  const freshPhoto = (x) => { if (x.move) x.move = { ...x.move, photo: { x: 0, y: 0, s: 1 } }; };

  function text() {
    const d = state.design, roles = new Set((t.arrangements.find((a) => a.id === d.arrangement) || t.arrangements[0]).items.map((i) => i.role));
    const f = (k, label, max, extra) => h('label.field', h('span', label), h(`input${d.caps ? '.upper' : ''}`, { type: 'text', dir: 'auto', maxlength: max, value: d.text[k], autocomplete: 'off', oninput: (e) => edit(`t-${k}`, (x) => { const auto = k === 'names' && x.text.initials === toInitials(x.text.names); x.text[k] = e.target.value; if (auto) x.text.initials = toInitials(e.target.value); }), ...extra }));
    const size = (k, label, max) => h('label.field.zoom.size', h('span', label), h('input', { type: 'range', min: '50', max: String(max), step: '2', value: String(Math.round((d.scale?.[k] || 1) * 100)), oninput: (e) => edit(`s-${k}`, (x) => { x.scale = { names: 1, date: 1, ...x.scale, [k]: e.target.value / 100 }; }) }));
    return { f, size, roles };
  }
  /** Puts one part, or a whole group, back where the template had it. */
  function home() {
    const keys = view === 'all' ? ['all', 'text', 'names', 'date', 'photo'] : view === 'text' ? ['text', 'names', 'date'] : [view], m = state.design.move;
    const moved = m && keys.some((k) => m[k] && (m[k].x || m[k].y || (m[k].s ?? 1) !== 1));
    return h('button.btn.ghost', { type: 'button', disabled: !moved, onclick: () => { edit('home', (x) => { x.move = { ...x.move }; for (const k of keys) x.move[k] = k === 'photo' ? { x: 0, y: 0, s: 1 } : { x: 0, y: 0 }; }); paint(); } }, 'החזרה למקום המקורי');
  }
  const dragHint = (extra = '') => h('p.hint', `גררו בתצוגה כדי להזיז. החץ הזהוב בפינה מגדיל ומקטין.${extra}`);
  function names() {
    const { f, size, roles } = text(), ini = roles.has('initials');
    return [dragHint(), langBar(() => { stage.update(t, state.design); paint(); }), ini ? f('initials', 'ראשי תיבות', 12) : f('names', 'שמות', 80), size('names', ini ? 'גודל ראשי התיבות' : 'גודל השמות', 170), f('caption', 'כיתוב קצר (לא חובה)', 90, { placeholder: 'למשל: מתחתנים' }), home()];
  }
  function date() { const { f, size } = text(); return [dragHint(), f('date', 'תאריך', 40), size('date', 'גודל התאריך', 200), home()]; }
  function overview() {
    return [
      h('p.lead', `לחצו בתצוגה על ${t.photo ? 'התמונה, השמות או התאריך' : 'השמות או על התאריך'} כדי לערוך ולהזיז.`),
      h('p.hint', 'לחיצה על מקום ריק משחררת את הבחירה ומציגה את העיצוב נקי.'),
      t.photo && !photoId(state.design.photo) && h('button.btn.ghost', { type: 'button', onclick: () => select('photo') }, icon('image'), 'הוספת תמונה'),
      reset(),
    ];
  }
  function style() {
    const d = state.design;
    return [
      t.arrangements.length > 1 && h('fieldset.opts', h('legend', 'סידור'), t.arrangements.map((a) => h('button.chip', { type: 'button', 'aria-pressed': String(a.id === d.arrangement), onclick: () => { edit('arr', (x) => { x.arrangement = a.id; x.move = null; }); paint(); } }, a.name))),
      h('fieldset.opts', h('legend', 'צבע'), t.palettes.map((p) => { const a = h('span.sw'); a.style.background = p.text === p.accent ? p.text : `linear-gradient(135deg, ${p.text} 50%, ${p.accent} 50%)`; return h('button.swatch', { type: 'button', 'aria-pressed': String(p.id === d.palette), onclick: () => { edit('pal', (x) => { x.palette = p.id; }); paint(); } }, a, h('small', p.name)); })),
      Object.entries(FONT_GROUPS).filter(([id]) => t.fonts.some((f) => FONTS[f]?.group === id)).map(([id, g]) => h('fieldset.opts', h('legend', `גופן: ${g}`), t.fonts.filter((f) => FONTS[f]?.group === id).map((f) => h(`button.chip.f-${f}`, { type: 'button', 'aria-pressed': String(f === d.font), onclick: () => { edit('font', (x) => { x.font = f; }); paint(); } }, lang() === 'en' && h('bdi.abc', { dir: 'ltr', 'aria-hidden': 'true' }, 'Aa'), FONTS[f].name)))),
    ];
  }
  const grouped = !!t.photo || (!!t.ornament && !fullFrame(t.ornament));
  function group() {
    return [
      grouped && h('fieldset.opts', h('legend', 'מה להזיז?'), [['all', t.photo ? 'תמונה וטקסט יחד' : 'הכל יחד'], ['text', 'כל הטקסט']].map(([k, n]) => h('button.chip', { type: 'button', 'aria-pressed': String(view === k), onclick: () => select(k) }, n))),
      h('p.hint', 'גררו בתצוגה כדי להזיז. הלוגו נשאר במקום. לעריכה של חלק אחד, לחצו עליו בתצוגה.'), home(),
    ];
  }
  function photo() {
    const d = state.design, p = d.photo;
    if (!t.photo) return [h('p.empty', 'בעיצוב הזה אין תמונה. אפשר לבחור עיצוב אחר עם תמונה.'), h('button.btn.ghost', { type: 'button', onclick: () => { filter = 'photo'; go('design'); } }, 'לעיצובים עם תמונה')];
    const input = h('input.sr', { type: 'file', accept: 'image/jpeg,image/png,image/webp', id: 'pic', onchange: (e) => e.target.files[0] && upload(e.target.files[0], e.target) });
    const pick = h('label.btn.ghost', { for: 'pic' }, icon('image'), p ? 'החלפת תמונה' : 'העלאת תמונה מהטלפון');
    if (!p) return [input, pick, h('p.hint', 'הכי יפה בתמונה חדה שרואים בה את הפנים, עם רווח סביב הראש.')];
    const slider = h('input', { type: 'range', min: 30, max: 300, value: sizeOf('photo') * 100, 'aria-label': 'גודל התמונה', oninput: (e) => edit('zoom', () => setSize('photo', e.target.value / 100)) });
    stage.slider = slider;
    const wait = S.event.status === 'awaiting_processing';
    return [
      dragHint(),
      windowed() && h('fieldset.opts', h('legend', 'מה הגרירה מזיזה?'), [[false, 'את התמונה כולה'], [true, 'מה שרואים במסגרת']].map(([v, n]) => h('button.chip', { type: 'button', 'aria-pressed': String(inner === v), onclick: () => { inner = v; paint(); } }, n))),
      h('label.field.zoom', h('span', 'גודל'), slider),
      wait ? h('div.note', h('b', 'התמונה ממתינה לעיבוד אצלנו'), h('p', 'נסיר את הרקע ונעדכן אתכם. בינתיים אפשר להמשיך לערוך.'), h('button.link', { type: 'button', onclick: () => call('ev/cancelHelp', { body: {} }).then((r) => { S.event.status = r.status; paint(); }, (e) => toast(e.message, true)) }, 'בעצם אין צורך'))
        : p.cut ? h('fieldset.opts', h('legend', 'רקע התמונה'), [[true, 'בלי רקע'], [false, 'עם הרקע']].filter(([v]) => v || p.source).map(([v, n]) => h('button.chip', { type: 'button', 'aria-pressed': String(v === p.useCut), onclick: () => { edit('cut', (x) => { x.photo = { ...x.photo, useCut: v, x: 0, y: 0, s: 1 }; }); paint(); } }, n)))
          : h('button.btn.ghost', { type: 'button', onclick: cut }, 'הסרת הרקע מהתמונה'),
      !wait && p.source && h('button.link', { type: 'button', onclick: help }, p.cut ? 'הרקע לא הוסר יפה? נעשה את זה בשבילכם' : 'מעדיפים שאנחנו נסיר את הרקע?'),
      input, pick, home(),
    ];
  }
  const block = (t2) => { const bar = h('i'), b = h('div.busy', { role: 'status' }, h('p', t2), h('div.bar', bar)); controls.append(b); return { text: (x) => { b.firstChild.textContent = x; }, progress: (v) => { b.classList.toggle('known', v != null); bar.style.width = v == null ? '' : `${v * 100}%`; }, end: () => b.remove() }; };
  async function upload(file, input) {
    const b = block('מעלה את התמונה…');
    try {
      const r = await readPhoto(file);
      const f = await call('ev/photo', { raw: r.blob, query: { kind: 'source' } });
      S.files[f.id] = f.url;
      let id = null;
      if (r.alpha) { const c = await call('ev/photo', { raw: r.blob, query: { kind: 'cut' } }); S.files[c.id] = c.url; id = c.id; }
      edit('photo', (x) => { x.photo = { source: f.id, cut: id, useCut: !!id, x: 0, y: 0, s: 1 }; freshPhoto(x); });
      await flush().catch(() => {});
    } catch (e) { toast(e.message, true); } finally { b.end(); input.value = ''; if (step === 'edit') paint(); }
  }
  async function cut() {
    const b = block('מתחילים…'), source = state.design.photo.source;
    try {
      const img = await loadImage(url(source));
      const { removeBackground } = await import('./matte.js');
      const blob = await removeBackground(img, (s, v) => { b.text(s === 'load' ? 'טוען את הכלי להסרת רקע (פעם אחת בלבד)…' : 'מסיר את הרקע. זה לוקח כמה שניות…'); b.progress(s === 'load' ? v : null); });
      b.text('שומר…');
      const f = await call('ev/photo', { raw: blob, query: { kind: 'cut' } });
      S.files[f.id] = f.url;
      if (state.design.photo?.source !== source) return;
      edit('cutout', (x) => { Object.assign(x.photo, { cut: f.id, useCut: true, x: 0, y: 0, s: 1 }); freshPhoto(x); });
      await flush().catch(() => {});
      toast('הרקע הוסר. בדקו שהתוצאה נראית טוב.');
    } catch (e) { toast(e instanceof ApiError ? e.message : e.message === 'nobody' ? 'לא זיהינו אנשים בתמונה, אז הרקע לא הוסר.' : 'הסרת הרקע לא הצליחה במכשיר הזה. אפשר לבקש מאיתנו לעשות את זה.', true); } finally { b.end(); if (step === 'edit') paint(); }
  }
  async function help() {
    if (!await dialog('שנסיר את הרקע בשבילכם?', 'התמונה תעבור לטיפול שלנו, והעיצוב יחכה עד שנסיים. את האישור הסופי נותנים אחרי שהתמונה מוכנה.', [['כן, שלחו אלינו', true, '.gold'], ['ביטול', false]])) return;
    try { await flush(); const r = await call('ev/help', { body: {} }); S.event.status = r.status; paint(); } catch (e) { toast(e.message, true); }
  }
  function paint() {
    undo.disabled = !past.length;
    const g = view === 'all' || view === 'text', pic = !!t.photo && !!photoId(state.design.photo);
    tabs.replaceChildren(...[['photo', 'תמונה'], ['names', 'שמות'], ['date', 'תאריך'], ['all', 'הכל'], ['style', 'סגנון']].map(([id, n]) => h('button', { type: 'button', 'aria-pressed': String(id === view || (g && id === 'all')), onclick: () => select(id === 'all' ? (g ? view : grouped ? 'all' : 'text') : id) }, n)));
    controls.replaceChildren(...(view ? { photo, names, date, all: group, text: group, style }[view]() : overview()).flat().filter(Boolean));
    stage.mode = view === 'photo' ? (!pic ? null : inner && windowed() ? 'pan' : 'photo') : view === 'style' ? null : view;
    stage.select = stage.mode && view; stage.outline();
    stage.cv.classList.toggle('grab', !!stage.mode); stage.cv.tabIndex = stage.mode ? 0 : -1;
  }
  /** One entry for the tabs, the chips and taps on the preview. null lets go of everything. */
  function select(v) { if (v === view) return; if (v !== 'photo') inner = false; view = v; paint(); }
  stage.moved = paint;
  stage.pick = select;
  gestures(stage, () => t, edit);
  // Around the preview counts as an empty place too
  const look = h('div.look', { onclick: (e) => { if (!e.target.closest('.art,.grip,.tools')) select(null); } }, stage.el);
  shell('03 / התאמה אישית', 'בעיצוב שלכם', null, h('div.editor', look, h('div.side', h('div.bar-top', tabs, h('div.tools2', undo)), controls)),
    [h('button.btn.ghost.slim', { type: 'button', onclick: () => go('design') }, 'עיצוב אחר'), cta('המשך לאישור', () => go('review'), true)]);
  paint(); stage.update(t, state.design);
  if (S.event.clientNote === 'photo_ready' && !editStep.told) { editStep.told = true; toast('התמונה שלכם מוכנה, בלי הרקע.'); }
}
const LIMIT = { photo: [0.3, 3], names: [0.5, 1.7], date: [0.5, 2] };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sizeOf = (m) => { const d = state.design; return (m === 'photo' ? d.move?.photo?.s : d.scale?.[m]) || 1; };
/** One size per part: the sliders, the corner arrow and two fingers all change the same number. */
function setSize(m, v) {
  const d = state.design, s = clamp(v, ...LIMIT[m]);
  if (m === 'photo') d.move = { ...d.move, photo: { x: 0, y: 0, ...d.move?.photo, s } };
  else d.scale = { names: 1, date: 1, ...d.scale, [m]: s };
}
/** Older designs kept a free photo's place inside its box. Same picture, one way to store it. */
function foldPhoto(t) {
  const d = state.design, p = d?.photo, b = d && t && photoBox(t, d);
  if (!p || !b || isWindow(b, p.useCut && !!p.cut) || (!p.x && !p.y && p.s === 1)) return;
  const e = { x: 0, y: 0, s: 1, ...d.move?.photo };
  d.move = { ...d.move, photo: { x: e.x + p.x * b.w, y: e.y + p.y * b.h, s: clamp(e.s * p.s, ...LIMIT.photo) } };
  d.photo = { ...p, x: 0, y: 0, s: 1 };
}
/** Drag, pinch and the corner arrow, straight on the preview. Distances are converted to design pixels. */
function gestures(stage, t, edit) {
  const pts = new Map(), cv = stage.cv, grip = stage.grip;
  const active = () => cv.classList.contains('grab'), scale = () => W / cv.getBoundingClientRect().width;
  const showSize = () => { if (stage.slider && stage.select === 'photo') stage.slider.value = sizeOf('photo') * 100; };
  const settle = async () => { // remember the place that was really drawn, after the frame limits
    if (stage.mode !== 'pan') { await stage.ready; const m = stage.boxes.move; if (m && state.design.move) edit('move', (d) => { d.move = clone(m); }); }
    stage.moved?.();
  };
  let raw = null; // where the finger is; the design itself may be snapped to its original middle
  const begin = () => { raw = { x: 0, y: 0, ...state.design.move?.[stage.mode] }; };
  const nudge = (dx, dy) => { const m = stage.mode; raw.x += dx; raw.y += dy; edit('move', (d) => { d.move = { ...d.move, [m]: { ...d.move?.[m], x: Math.abs(raw.x) < 16 ? 0 : raw.x, y: raw.y } }; }); };
  const pan = (dx, dy, zoom = 1) => edit('pan', (d) => { const b = photoBox(t(), d), p = d.photo, lim = p.useCut && p.cut ? [0.5, 0.5] : [1, 2]; p.x = clamp(p.x + dx / b.w, -lim[1], lim[1]); p.y = clamp(p.y + dy / b.h, -lim[1], lim[1]); p.s = clamp(p.s * zoom, lim[0], 4); });
  /** The part under the finger. Small parts get a finger-sized area, and the smaller of two overlapping parts wins. */
  const reach = (k, e) => {
    const a = stage.boxes.areas?.[k]; if (!a) return null;
    const r = cv.getBoundingClientRect(), f = W / r.width, x = (e.clientX - r.left) * f, y = (e.clientY - r.top) * f;
    const px = Math.max(8 * f, (44 * f - (a.r - a.l)) / 2), py = Math.max(8 * f, (44 * f - (a.b - a.t)) / 2);
    const ox = Math.max(a.l - x, x - a.r, 0), oy = Math.max(a.t - y, y - a.b, 0);
    return ox <= px && oy <= py ? { k, off: Math.hypot(ox, oy), size: (a.r - a.l) * (a.b - a.t) } : null;
  };
  const hit = (e) => ['names', 'date', 'photo'].map((k) => reach(k, e)).filter(Boolean).sort((a, b) => a.off - b.off || a.size - b.size)[0]?.k || null;
  let press = null; // a touch is a tap until it travels a little
  cv.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, e);
    if (pts.size < 2) { press = { e, go: false, dead: false }; lastKey = ''; if (active()) begin(); } else if (active()) { press.go = true; press.dead = false; }
  });
  /** Dragging moves the chosen part, or the part that the finger started on. An empty place moves nothing. */
  const start = () => {
    press.go = true;
    if (active() && reach(stage.select, press.e)) return;
    const k = hit(press.e); if (k) stage.pick(k);
    if (k && active()) begin(); else press.dead = true;
  };
  cv.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !press) return;
    if (!press.go) { if (Math.hypot(e.clientX - press.e.clientX, e.clientY - press.e.clientY) < 6) return; start(); }
    if (press.dead) { pts.set(e.pointerId, e); return; }
    const prev = [...pts.values()], was = pts.get(e.pointerId); pts.set(e.pointerId, e);
    const now = [...pts.values()], k = scale() / now.length, dx = (e.clientX - was.clientX) * k, dy = (e.clientY - was.clientY) * k;
    const dist = (a) => Math.max(1, Math.hypot(a[0].clientX - a[1].clientX, a[0].clientY - a[1].clientY)), zoom = now.length === 2 ? dist(now) / dist(prev) : 1;
    if (stage.mode === 'pan') return pan(dx, dy, zoom);
    if (zoom !== 1 && LIMIT[stage.mode]) { edit('move', () => setSize(stage.mode, sizeOf(stage.mode) * zoom)); showSize(); }
    nudge(dx, dy);
  });
  for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, (e) => {
    if (!pts.delete(e.pointerId) || pts.size || !press) return;
    const p = press; press = null;
    if (!p.go) { if (n === 'pointerup') stage.pick(hit(p.e)); } else if (!p.dead) settle();
  });
  // Corner arrow: the farther from the part, the larger it gets
  let grab = null;
  grip.addEventListener('pointerdown', (e) => {
    const m = stage.select, a = stage.boxes.areas?.[m]; if (!a || !LIMIT[m]) return;
    e.preventDefault(); grip.setPointerCapture(e.pointerId); lastKey = '';
    const r = cv.getBoundingClientRect(), k = r.width / W, c = { x: r.left + ((a.l + a.r) / 2) * k, y: r.top + (m === 'photo' && stage.boxes.free ? a.b : (a.t + a.b) / 2) * k };
    grab = { m, c, from: Math.max(12, Math.hypot(e.clientX - c.x, e.clientY - c.y)), size: sizeOf(m) };
  });
  grip.addEventListener('pointermove', (e) => { if (!grab) return; edit('move', () => setSize(grab.m, (grab.size * Math.hypot(e.clientX - grab.c.x, e.clientY - grab.c.y)) / grab.from)); showSize(); });
  for (const n of ['pointerup', 'pointercancel']) grip.addEventListener(n, () => { if (grab) { grab = null; settle(); } });
  const step = (up) => { const m = stage.select; if (!LIMIT[m]) return; edit('move', () => setSize(m, sizeOf(m) * (up ? 1.04 : 0.96))); showSize(); };
  cv.addEventListener('wheel', (e) => { if (!active() || !LIMIT[stage.select]) return; e.preventDefault(); step(e.deltaY < 0); }, { passive: false });
  grip.addEventListener('keydown', (e) => { if (['ArrowUp', 'ArrowDown'].includes(e.key)) { e.preventDefault(); step(e.key === 'ArrowUp'); } });
  cv.addEventListener('keydown', (e) => { if (e.key === 'Escape') return stage.pick(null); const m = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key]; if (!m || !active()) return; e.preventDefault(); if (stage.mode === 'pan') pan(...m); else { begin(); nudge(...m); } settle(); });
}


/* ---------- step 4: review ---------- */
function songLine(s, list) {
  if (!s) return [h('b', 'עוד לא בחרתם שיר')];
  if (s.mode === 'surprise') return [h('b', 'אנחנו נבחר שיר בשבילכם')];
  const x = s.mode === 'list' ? (s.title ? s : list.find((i) => i.id === s.songId)) || { title: 'השיר הוסר מהרשימה' } : s;
  return [h('b', h('bdi', x.title || 'שיר לפי הקישור ששלחתם')), x.artist && h('span', h('bdi', x.artist)), h('span', 'תחילת הקטע: ', h('bdi', { dir: 'ltr' }, mmss(s.start || 0)))];
}
function reviewStep() {
  const t = tpl(); if (!t) return go('design');
  const d = state.design, stage = createStage({ demo: url(S.demo), logo: S.logo, url });
  const waiting = S.event.status === 'awaiting_processing', noPhoto = t.photo && !photoId(d.photo);
  const todo = [!songOk() && ['חסרה בחירת שיר', 'song'], noPhoto && ['בעיצוב הזה חסרה תמונה', 'edit']].filter(Boolean);
  const send = h('button.btn.gold', { type: 'button', disabled: waiting || !!todo.length, onclick: async () => {
    if (!await dialog('לאשר ולשלוח?', 'הבחירות יישלחו אלינו כמו שהן מופיעות כאן. אם תרצו לשנות אחר כך, תצטרכו לפתוח מחדש ולאשר שוב.', [['אישור ושליחה', true, '.gold'], ['עוד לא', false]])) return;
    send.disabled = true; send.textContent = 'שולח…';
    try {
      await flush();
      const png = await exportPng(t, state.design, S.logo, url);
      if (png.size > 4.1e6) throw new Error('הקובץ יצא כבד מדי. הקטינו מעט את התמונה ונסו שוב.');
      await call('ev/submit', { raw: png, query: { rev: S.event.rev } });
      await reload(); scrollTo(0, 0);
    } catch (e) { toast(e instanceof ApiError || /[א-ת]/.test(e.message) ? e.message : 'לא כל התמונות והגופנים נטענו. בדקו את החיבור ונסו שוב.', true); if (step === 'review') { send.disabled = false; send.textContent = 'אישור ושליחה'; } if (e.code === 'stale') reload(); }
  } }, 'אישור ושליחה');
  shell('04 / אישור', 'רגע לפני ששולחים', 'בדקו את השמות, התאריך והשיר', h('div.editor', h('div.look.tall', stage.el), h('div.side',
    h('div.sum', h('div', h('small', 'האירוע'), h('b', h('bdi', joinNames(S.event.name1, S.event.name2))), h('span', TYPES[S.event.type], ' · ', h('bdi', { dir: 'ltr' }, formatDate(S.event.date)))), h('button.link', { type: 'button', onclick: () => go('details') }, 'שינוי')),
    h('div.sum', h('div', h('small', 'השיר'), songLine(state.song, S.songs)), h('button.link', { type: 'button', onclick: () => go('song') }, 'שינוי')),
    h('div.sum', h('div', h('small', 'העיצוב'), h('b', t.name), h('span', h('bdi', shown(d, d.text.names))), h('span', h('bdi', d.text.date))), h('button.link', { type: 'button', onclick: () => go('edit') }, 'שינוי')),
    waiting && h('div.note', h('b', 'התמונה עדיין אצלנו לעיבוד'), h('p', 'אפשר יהיה לאשר אחרי שנסיים להסיר את הרקע. הכל שמור, ואפשר לסגור ולחזור בקישור.')),
    !waiting && todo.map(([m, s]) => h('div.note', h('b', m), h('button.link', { type: 'button', onclick: () => { if (s === 'edit') opening = 'photo'; go(s); } }, 'להשלמה'))))),
  [h('button.btn.ghost.slim', { type: 'button', onclick: () => go('edit') }, 'חזרה לעריכה'), send]);
  stage.update(t, d, {});
}

/* ---------- after sending ---------- */
function doneStep() {
  const a = S.approval, ok = S.event.status === 'approved';
  const stage = createStage({ demo: url(S.demo), logo: a.snapshot.logo, url });
  shell(ok ? 'מאושר' : 'נשלח לבדיקה', ok ? 'הכל מוכן לאירוע' : 'קיבלנו, תודה!', ok ? 'אישרנו את הבחירות שלכם. נתראה באירוע!' : 'נעבור על הבחירות שלכם ונאשר.', h('div.editor', h('div.look.tall', stage.el), h('div.side',
    h('div.sum', h('div', h('small', 'השיר'), songLine(a.snapshot.song, S.songs))),
    h('div.sum', h('div', h('small', 'העיצוב'), h('b', a.snapshot.template.name), h('span', h('bdi', shown(a.snapshot.design, a.snapshot.design.text.names))), h('span', h('bdi', a.snapshot.design.text.date)))),
    ok && !ownerOf ? h('p.hint', 'צריך לשנות משהו? כתבו לנו בוואטסאפ ונפתח לכם את העריכה.') : h('button.btn.ghost', { type: 'button', onclick: async () => {
      if (!await dialog('לפתוח מחדש לעריכה?', 'האישור ששלחתם יבוטל, ותצטרכו לאשר שוב בסיום.', [['לפתוח לעריכה', true, '.gold'], ['ביטול', false]])) return;
      try { await call('ev/reopen', { body: {} }); S = await call('ev/get'); adopt(); step = 'review'; render(); } catch (e) { toast(e.message, true); }
    } }, 'שינוי הבחירות'))));
  stage.update(a.snapshot.template, a.snapshot.design, {});
}

function render() { ({ details: detailsStep, song: songStep, design: designStep, edit: editStep, review: reviewStep, done: doneStep })[step](); }
function fail(title, text, again) { root.className = 'wrap fail'; root.replaceChildren(h('main.center', h('span.brand', { dir: 'ltr' }, 'Kasa ', h('b', 'Events')), h('h1', title), h('p.sub', text), again && h('button.btn.gold', { type: 'button', onclick: start }, 'לנסות שוב'), h('a.link', { href: 'https://wa.me/972529762788', rel: 'noopener noreferrer' }, 'לכתוב לנו בוואטסאפ'))); }
async function start() {
  if (!key && !ownerOf) return fail('צריך קישור אישי', 'העמוד נפתח מהקישור שקיבלתם מאיתנו בוואטסאפ.');
  try { S = await call('ev/get'); adopt(); paintSave(Object.keys(S.event.state).length ? 'נשמר' : '', 'ok'); render(); } catch (e) {
    if (e.code === 'bad_link') fail('הקישור לא פעיל', 'יכול להיות שנשלח לכם קישור חדש. אם לא, כתבו לנו ונשלח.');
    else fail('לא הצלחנו לטעון', e instanceof ApiError ? e.message : ERR.server, true);
  }
}
addEventListener('hashchange', () => location.reload());
start();
