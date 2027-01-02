// Single API for the personal event page and the owner's studio.
// Customers are identified by the random key in their link (x-event-key header).
// The owner is identified by an HttpOnly session cookie. Every route checks one of them.
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import * as db from './_lib/db.js';
import * as files from './_lib/files.js';
import { COUPLE, TWO, TYPES, langOf, syncText } from '../app/names.js';

const { q, one, tx, settings, setSetting } = db;
const MAX_BODY = 4.2 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const sha = (s) => createHash('sha256').update(s).digest('hex');

class Fail extends Error { constructor(status, code, extra) { super(code); this.status = status; this.code = code; this.extra = extra; } }
const need = (ok, status, code, extra) => { if (!ok) throw new Fail(status, code, extra); };
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', ...headers } });
const str = (v, max) => (typeof v === 'string' ? v.normalize('NFC').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, max) : '');
const num = (v, lo, hi, d) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const uuid = (v) => (typeof v === 'string' && UUID.test(v) ? v : null);
const ymd = (d) => { if (!d) return null; const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

async function bytes(req) {
  need(Number(req.headers.get('content-length') || 0) <= MAX_BODY, 413, 'too_large');
  const b = Buffer.from(await req.arrayBuffer());
  need(b.length <= MAX_BODY, 413, 'too_large');
  return b;
}
async function body(req) {
  const b = await bytes(req);
  need(b.length < 300000, 413, 'too_large');
  try { const o = JSON.parse(b.toString('utf8')); need(o && typeof o === 'object', 400, 'bad_request'); return o; } catch { throw new Fail(400, 'bad_request'); }
}

/* ---------- who is asking ---------- */
const COOKIE = '__Host-ks';
const password = () => process.env.ADMIN_PASSWORD || '';
const pwPrint = (secret) => sha(`${secret}|${password()}`).slice(0, 24);
const cookie = (req) => (req.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1) || '';
const setCookie = (v, age) => `${COOKIE}=${v}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;

async function isOwner(req) {
  const v = cookie(req);
  if (!v || password().length < 12) return false;
  const s = await settings();
  return !!(await one('select 1 from ks_sessions where hash=$1 and pw=$2 and expires_at>now()', [sha(v), pwPrint(s.secret)]));
}
/** Changes need a same-origin page: the custom header cannot be sent cross-site without CORS, which is never granted. */
function sameOrigin(req) {
  need(req.headers.get('x-ks') === '1', 403, 'forbidden');
  const o = req.headers.get('origin');
  need(!o || new URL(o).host === (req.headers.get('x-forwarded-host') || req.headers.get('host')), 403, 'forbidden');
}
async function login(req) {
  need(password().length >= 12, 503, 'password_missing');
  const { secret } = await settings();
  const ip = (req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
  const who = sha(`${secret}|${ip}`).slice(0, 32);
  const given = (await body(req)).password;
  // Recorded before checking, so parallel guesses are counted too.
  await q('insert into ks_attempts(who) values($1)', [who]);
  const a = await one("select count(*) filter (where who=$1)::int as mine, count(*)::int as total from ks_attempts where at>now()-interval '15 minutes'", [who]);
  need(a.mine <= 8 && a.total <= 200, 429, 'too_many');
  const h = (p) => scryptSync(p, secret, 32);
  need(typeof given === 'string' && given.length < 200 && timingSafeEqual(h(given), h(password())), 401, 'wrong_password');
  const v = randomBytes(32).toString('base64url');
  await q("delete from ks_attempts where who=$1 or at<now()-interval '1 day'", [who]);
  await q('delete from ks_sessions where expires_at<now()');
  await q("insert into ks_sessions values($1,$2,now()+interval '14 days')", [sha(v), pwPrint(secret)]);
  return json({ ok: 1 }, 200, { 'Set-Cookie': setCookie(v, 14 * 86400) });
}

/* ---------- shaping data ---------- */
const scopeOf = (ev) => `${ev.id}.${sha(ev.token || '').slice(0, 10)}`;
const eventView = (e) => ({ id: e.id, num: e.num, name1: e.name1, name2: e.name2, date: ymd(e.event_date), type: e.event_type, status: e.status, rev: e.rev, state: e.state, clientNote: e.client_note, updated: e.updated_at });
const songView = (s, url) => ({ id: s.id, title: s.title, artist: s.artist, recommended: s.recommended, audio: s.file_id ? url(s.file_id) : s.site_url || null });
function templateFiles(t, set) { if (t.asset?.fileId) set.add(t.asset.fileId); }

async function bundle(ev, scope) {
  const s = await settings();
  const url = (id) => files.signedUrl(s.secret, id, scope);
  const [songs, tpl, pics, approval] = await Promise.all([
    q("select * from ks_songs where active and title<>'' order by recommended desc, sort, title"),
    q('select data from ks_templates where active order by sort'),
    q("select id,kind from ks_files where event_id=$1 and kind in ('source','cut') order by created_at", [ev.id]),
    one('select * from ks_approvals where event_id=$1 and revoked_at is null order by created_at desc limit 1', [ev.id]),
  ]);
  const templates = tpl.map((r) => r.data);
  const ids = new Set(pics.map((p) => p.id));
  templates.forEach((t) => templateFiles(t, ids));
  if (s.logo.fileId) ids.add(s.logo.fileId);
  if (s.demo.fileId) ids.add(s.demo.fileId);
  if (approval) { templateFiles(approval.snapshot.template, ids); if (approval.snapshot.logo?.fileId) ids.add(approval.snapshot.logo.fileId); }
  return {
    event: eventView(ev), templates, songs: songs.map((x) => songView(x, url)), logo: s.logo, demo: s.demo.fileId,
    files: Object.fromEntries([...ids].map((id) => [id, url(id)])),
    approval: approval && { snapshot: approval.snapshot, at: approval.created_at, approved: !!approval.approved_at, png: url(approval.png_id) },
  };
}

/** Keeps only known fields, and only references this event may use. */
async function cleanState(raw, ev, query = q) {
  need(raw && typeof raw === 'object', 400, 'bad_request');
  const s = raw.song || {}, d = raw.design || null;
  const out = { step: ['song', 'design', 'edit', 'review'].includes(raw.step) ? raw.step : 'song', song: null, design: null, lang: ['he', 'en'].includes(raw.lang) ? raw.lang : null, words: {}, caps: !!raw.caps };
  for (const l of ['he', 'en']) { const w = raw.words?.[l], names = str(w?.names, 80); if (names) out.words[l] = { names, initials: str(w.initials, 12) }; }
  const start = Math.round(num(s.start, 0, 5999, 0));
  if (s.mode === 'list' && uuid(s.songId)) {
    const ok = await query("select 1 from ks_songs where id=$1 and active and title<>''", [s.songId]);
    if (ok.length) out.song = { mode: 'list', songId: s.songId, start };
  } else if (s.mode === 'other') {
    const link = str(s.link, 500);
    out.song = { mode: 'other', title: str(s.title, 120), artist: str(s.artist, 120), link: /^https?:\/\/[^\s]+\.[^\s]+$/i.test(link) ? link : '', start };
  } else if (s.mode === 'surprise') out.song = { mode: 'surprise' };
  if (d && typeof d.templateId === 'string') {
    const t = (await query('select data from ks_templates where id=$1', [d.templateId]))[0]?.data;
    if (t) {
      const x = d.text || {};
      out.design = {
        templateId: t.id,
        text: { names: str(x.names, 80), initials: str(x.initials, 12), date: str(x.date, 40), caption: str(x.caption, 90) },
        font: t.fonts.includes(d.font) ? d.font : t.font,
        palette: t.palettes.some((p) => p.id === d.palette) ? d.palette : t.palette,
        arrangement: t.arrangements.some((a) => a.id === d.arrangement) ? d.arrangement : t.arrangements[0].id,
        move: Object.fromEntries(['all', 'text', 'names', 'date', 'photo'].map((k) => [k, { ...(k === 'photo' && { s: num(d.move?.photo?.s, 0.3, 3, 1) }), x: Math.round(num(d.move?.[k]?.x, -1080, 1080, 0)), y: Math.round(num(d.move?.[k]?.y, -1920, 1920, 0)) }])),
        photo: null, caps: !!d.caps, scale: { names: num(d.scale?.names, 0.5, 1.7, 1), date: num(d.scale?.date, 0.5, 2, 1) },
      };
      const p = d.photo;
      if (p) {
        const own = async (id, kind) => (uuid(id) && (await query('select 1 from ks_files where id=$1 and event_id=$2 and kind=$3', [id, ev.id, kind])).length ? id : null);
        const source = await own(p.source, 'source'), cut = await own(p.cut, 'cut');
        if (source || cut) out.design.photo = { source, cut, useCut: !!(cut && (p.useCut || !source)), x: num(p.x, -2, 2, 0), y: num(p.y, -2, 2, 0), s: num(p.s, 0.5, 5, 1) };
      }
    }
  }
  return out;
}
const songReady = (s) => !!s && (s.mode === 'surprise' || s.mode === 'list' || (s.mode === 'other' && !!(s.title || s.link)));

async function addImage(buf, { eventId = null, kind, dir, types }) {
  const mime = files.sniff(buf);
  need(mime && types.includes(mime), 415, 'bad_image');
  const path = files.newPath(dir, mime);
  await files.save(path, buf, mime);
  return one('insert into ks_files(event_id,kind,path,mime,size) values($1,$2,$3,$4,$5) returning *', [eventId, kind, path, mime, buf.length]);
}

/* ---------- event details ---------- */
function detailFields(b) {
  const type = str(b.type, 20), two = TWO.includes(type), line = (x, n) => str(x, n).replace(/\s+/g, ' ');
  need(Object.hasOwn(TYPES, type), 400, 'bad_type');
  const name1 = line(b.name1, two ? 38 : 60), name2 = two ? line(b.name2, 38) : '', date = str(b.date, 10);
  need(name1 && (name2 || !COUPLE.includes(type)), 400, 'name_missing');
  need(/^20\d\d-\d\d-\d\d$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().startsWith(date), 400, 'bad_date');
  return { name1, name2, date, type };
}
/** Saves the details and carries them into the design. An approved file is a snapshot and never changes here. */
async function setDetails(query, cur, v, status) {
  const before = { name1: cur.name1, name2: cur.name2, date: ymd(cur.event_date), type: cur.event_type }, d = cur.state?.design;
  const { text, kept } = d && before.name1 ? syncText(d.text, before, v) : { text: d?.text, kept: [] };
  const state = d ? { ...cur.state, design: { ...d, text } } : { ...cur.state };
  // Corrected names replace the remembered wording in their own language; the other language stays as typed.
  if (state.words && (v.name1 !== before.name1 || v.name2 !== before.name2)) { state.words = { ...state.words }; delete state.words[langOf(v)]; }
  const e = (await query('update ks_events set name1=$2,name2=$3,event_date=$4,event_type=$5,state=$6,status=$7,rev=rev+1,updated_at=now() where id=$1 returning *', [cur.id, v.name1, v.name2, v.date, v.type, JSON.stringify(state), status]))[0];
  return { event: eventView(e), kept };
}

/* ---------- customer routes (the owner may use them too, to help) ---------- */
const OPEN = ['awaiting_details', 'not_started', 'in_progress', 'awaiting_processing'];
const ev = {
  async get(c) { return bundle(c.ev, c.scope); },

  async save(c) {
    const b = await body(c.req);
    return tx(async (query) => {
      const cur = (await query('select * from ks_events where id=$1 for update', [c.ev.id]))[0];
      need(OPEN.includes(cur.status), 409, 'locked', { event: eventView(cur) });
      need(b.rev === cur.rev, 409, 'stale', { event: eventView(cur) });
      need(cur.name1 && cur.event_date, 409, 'details_missing');
      const state = await cleanState(b.state, cur, query);
      const status = cur.status === 'not_started' ? 'in_progress' : cur.status;
      const e = (await query('update ks_events set state=$2,status=$3,rev=rev+1,updated_at=now() where id=$1 returning *', [cur.id, JSON.stringify(state), status]))[0];
      return { rev: e.rev, status: e.status };
    });
  },

  /** "A little about your event": filled in by the customer, on the event their link belongs to. */
  async details(c) {
    const b = await body(c.req), v = detailFields(b);
    return tx(async (query) => {
      const cur = (await query('select * from ks_events where id=$1 for update', [c.ev.id]))[0];
      need(OPEN.includes(cur.status), 409, 'locked', { event: eventView(cur) });
      need(b.rev === cur.rev, 409, 'stale', { event: eventView(cur) });
      return setDetails(query, cur, v, ['awaiting_details', 'not_started'].includes(cur.status) ? 'in_progress' : cur.status);
    });
  },

  async photo(c) {
    need(OPEN.includes(c.ev.status), 409, 'locked');
    need(c.ev.name1, 409, 'details_missing');
    const kind = c.p.get('kind') === 'cut' ? 'cut' : 'source';
    const n = await one("select count(*)::int n from ks_files where event_id=$1 and kind in ('source','cut')", [c.ev.id]);
    need(n.n < 60, 429, 'too_many_files');
    const f = await addImage(await bytes(c.req), { eventId: c.ev.id, kind, dir: `events/${c.ev.id}`, types: kind === 'cut' ? ['image/png', 'image/webp'] : ['image/jpeg', 'image/png', 'image/webp'] });
    const { secret } = await settings();
    return { id: f.id, url: files.signedUrl(secret, f.id, c.scope) };
  },

  async help(c) {
    need(OPEN.includes(c.ev.status), 409, 'locked');
    need(c.ev.state?.design?.photo?.source, 400, 'photo_missing');
    await q("update ks_events set status='awaiting_processing',client_note='',updated_at=now() where id=$1", [c.ev.id]);
    return { status: 'awaiting_processing' };
  },
  async cancelHelp(c) {
    await q("update ks_events set status='in_progress' where id=$1 and status='awaiting_processing'", [c.ev.id]);
    return { status: 'in_progress' };
  },

  /** Body is the rendered PNG. The design itself is taken from what is saved here, never from the request. */
  async submit(c) {
    const buf = await bytes(c.req);
    need(files.sniff(buf) === 'image/png', 415, 'bad_image');
    const i = files.pngInfo(buf);
    need(i.w === 1080 && i.h === 1920 && i.alpha, 415, 'bad_png');
    need(c.ev.status !== 'awaiting_processing', 409, 'awaiting');
    need(OPEN.includes(c.ev.status), 409, 'locked');
    const rev = Number(c.p.get('rev'));
    need(rev === c.ev.rev, 409, 'stale', { event: eventView(c.ev) });
    const f = await addImage(buf, { eventId: c.ev.id, kind: 'export', dir: `events/${c.ev.id}`, types: ['image/png'] });
    const s = await settings(true);
    return tx(async (query) => {
      const cur = (await query('select * from ks_events where id=$1 for update', [c.ev.id]))[0];
      need(cur.rev === rev && OPEN.includes(cur.status), 409, 'stale', { event: eventView(cur) });
      const state = await cleanState(cur.state, cur, query);
      need(state.design, 400, 'design_missing');
      need(songReady(state.song), 400, 'song_missing');
      const template = (await query('select data from ks_templates where id=$1', [state.design.templateId]))[0].data;
      let song = state.song;
      if (song.mode === 'list') { const r = (await query('select title,artist from ks_songs where id=$1', [song.songId]))[0]; song = { ...song, ...r }; }
      const snapshot = { event: { name1: cur.name1, name2: cur.name2, date: ymd(cur.event_date), type: cur.event_type }, song, design: state.design, template, logo: s.logo };
      await query('update ks_approvals set revoked_at=now() where event_id=$1 and revoked_at is null', [cur.id]);
      await query('insert into ks_approvals(event_id,rev,snapshot,png_id) values($1,$2,$3,$4)', [cur.id, rev, JSON.stringify(snapshot), f.id]);
      await query("update ks_events set status='submitted',client_note='',updated_at=now() where id=$1", [cur.id]);
      return { status: 'submitted' };
    });
  },
  /** A customer may take back a choice that was sent; once the owner approved it, only the owner reopens. */
  async reopen(c) {
    need(c.owner || c.ev.status === 'submitted', 409, 'locked');
    return reopen(c.ev.id);
  },
};
const reopen = (id) => tx(async (query) => {
  await query('update ks_approvals set revoked_at=now() where event_id=$1 and revoked_at is null', [id]);
  const e = (await query("update ks_events set status='in_progress',rev=rev+1,updated_at=now() where id=$1 and status in ('submitted','approved') returning *", [id]))[0];
  need(e, 409, 'not_submitted');
  return { event: eventView(e) };
});

/* ---------- owner routes ---------- */
const newToken = () => randomBytes(24).toString('base64url');
const MEDIA = { song: { 'audio/mpeg': 20, 'audio/mp4': 20 }, demo: { 'video/mp4': 60 } };
const own = {
  async me() { const s = await settings(true); return { ok: 1, storage: files.configured, message: s.message }; },
  async logout(c) { await q('delete from ks_sessions where hash=$1', [sha(cookie(c.req))]); return json({ ok: 1 }, 200, { 'Set-Cookie': setCookie('', 0) }); },

  async events() {
    return { events: (await q('select * from ks_events order by event_date desc, created_at desc limit 500')).map((e) => ({ ...eventView(e), state: undefined, token: e.token, phone: e.phone, notes: e.notes })) };
  },
  async event(c) {
    const e = await one('select * from ks_events where id=$1', [uuid(c.p.get('id'))]);
    need(e, 404, 'not_found');
    const b = await bundle(e, 'a');
    const { secret } = await settings();
    const history = await q('select a.id,a.rev,a.created_at,a.approved_at,a.revoked_at,a.png_id from ks_approvals a where event_id=$1 order by created_at desc', [e.id]);
    const pics = await q("select id,kind,size,created_at from ks_files where event_id=$1 and kind in ('source','cut') order by created_at desc", [e.id]);
    const song = e.state?.song?.songId ? await one('select title,artist from ks_songs where id=$1', [e.state.song.songId]) : null;
    return { ...b, token: e.token, phone: e.phone, notes: e.notes, song, pics: pics.map((p) => ({ ...p, url: files.signedUrl(secret, p.id, 'a') })), history: history.map((h) => ({ ...h, url: files.signedUrl(secret, h.png_id, 'a') })) };
  },
  /** An empty event with its own link. The key makes a repeated request (bad connection) return the same event. */
  async eventCreate(c) {
    const key = uuid((await body(c.req)).key);
    need(key, 400, 'bad_request');
    await q("insert into ks_events(token,create_key,status) values($1,$2,'awaiting_details') on conflict(create_key) do nothing", [newToken(), key]);
    return one('select id,token,num from ks_events where create_key=$1', [key]);
  },
  async eventUpdate(c) {
    const b = await body(c.req);
    return tx(async (query) => {
      const cur = (await query('select * from ks_events where id=$1 for update', [uuid(b.id)]))[0];
      need(cur, 404, 'not_found');
      await query('update ks_events set phone=$2,notes=$3 where id=$1', [cur.id, str(b.phone, 20).replace(/[^\d+]/g, ''), str(b.notes, 1000)]);
      // Notes can be kept before the customer filled anything in.
      if (!cur.name1 && !str(b.name1, 60) && !str(b.name2, 60) && !b.date) return { event: eventView(cur), kept: [] };
      const v = detailFields(b);
      if (v.name1 === cur.name1 && v.name2 === cur.name2 && v.date === ymd(cur.event_date) && v.type === cur.event_type) return { event: eventView(cur), kept: [] };
      return setDetails(query, cur, v, cur.status === 'awaiting_details' ? 'not_started' : cur.status);
    });
  },
  async link(c) {
    const b = await body(c.req);
    const r = await one('update ks_events set token=$2 where id=$1 returning id,token', [uuid(b.id), b.revoke ? null : newToken()]);
    need(r, 404, 'not_found');
    return r;
  },
  async eventDelete(c) {
    const id = uuid((await body(c.req)).id);
    const paths = (await q('select path from ks_files where event_id=$1', [id])).map((r) => r.path);
    await q('delete from ks_events where id=$1', [id]);
    await files.remove(paths);
    return { ok: 1 };
  },
  async approve(c) {
    const id = uuid((await body(c.req)).id);
    return tx(async (query) => {
      need((await query("update ks_events set status='approved' where id=$1 and status='submitted' returning id", [id])).length, 409, 'not_submitted');
      await query('update ks_approvals set approved_at=now() where event_id=$1 and revoked_at is null', [id]);
      return { ok: 1 };
    });
  },
  async reopen(c) { return reopen(uuid((await body(c.req)).id)); },
  /** A cut-out prepared by hand replaces the photo in the customer's design. */
  async processed(c) {
    const id = uuid(c.p.get('id'));
    const e = await one('select * from ks_events where id=$1', [id]);
    need(e, 404, 'not_found');
    need(OPEN.includes(e.status), 409, 'locked');
    need(e.state?.design?.photo, 400, 'photo_missing');
    const f = await addImage(await bytes(c.req), { eventId: id, kind: 'cut', dir: `events/${id}`, types: ['image/png', 'image/webp'] });
    await q("update ks_events set state=jsonb_set(jsonb_set(state,'{design,photo,cut}',to_jsonb($2::text)),'{design,photo,useCut}','true'),rev=rev+1,status='in_progress',client_note='photo_ready',updated_at=now() where id=$1", [id, f.id]);
    return { ok: 1 };
  },

  async library() {
    const s = await settings(true);
    const url = (id) => files.signedUrl(s.secret, id, 'a');
    const songs = await q('select * from ks_songs order by recommended desc, sort, title');
    const templates = await q('select * from ks_templates order by sort');
    const ids = new Set([s.logo.fileId, s.demo.fileId].filter(Boolean));
    templates.forEach((t) => templateFiles(t.data, ids));
    return { songs: songs.map((x) => ({ ...songView(x, url), note: x.note, active: x.active, hasFile: !!x.file_id })), templates: templates.map((t) => ({ ...t.data, active: t.active })), logo: s.logo, demo: s.demo.fileId, message: s.message, files: Object.fromEntries([...ids].map((i) => [i, url(i)])) };
  },
  async song(c) {
    const b = await body(c.req);
    if (b.remove) { await q('delete from ks_songs where id=$1', [uuid(b.id)]); return { ok: 1 }; }
    const title = str(b.title, 120);
    need(title || !b.active, 400, 'title_missing');
    const v = [title, str(b.artist, 120), !!b.recommended, !!b.active];
    let id = uuid(b.id);
    if (id) await q('update ks_songs set title=$2,artist=$3,recommended=$4,active=$5 where id=$1', [id, ...v]);
    else id = (await one('insert into ks_songs(title,artist,recommended,active,sort) values($1,$2,$3,$4,100) returning id', v)).id;
    const fid = uuid(b.fileId);
    if (fid && (await one("select 1 from ks_files where id=$1 and kind='song'", [fid]))) await q('update ks_songs set file_id=$2 where id=$1', [id, fid]);
    return { id };
  },
  async template(c) {
    const b = await body(c.req), t = b.template;
    need(t && /^[a-z0-9-]{2,60}$/.test(t.id || '') && str(t.name, 40), 400, 'bad_template');
    need(Array.isArray(t.arrangements) && t.arrangements.length && t.arrangements.every((a) => a.id && Array.isArray(a.items)), 400, 'bad_template');
    need(Array.isArray(t.fonts) && t.fonts.length && Array.isArray(t.palettes) && t.palettes.length, 400, 'bad_template');
    need(t.palettes.every((p) => p.id && [p.text, p.accent].every((x) => /^#[0-9a-f]{6}$/i.test(x))), 400, 'bad_template');
    if (!t.fonts.includes(t.font)) t.font = t.fonts[0];
    if (!t.palettes.some((p) => p.id === t.palette)) t.palette = t.palettes[0].id;
    delete t.active;
    await q('insert into ks_templates(id,data,active,sort) values($1,$2,$3,(select coalesce(max(sort),0)+1 from ks_templates)) on conflict(id) do update set data=$2,active=$3', [t.id, JSON.stringify(t), !!b.active]);
    return { ok: 1 };
  },
  async setting(c) {
    const b = await body(c.req), s = await settings(true);
    if (b.logo) await setSetting('logo', { fileId: b.logo.fileId === undefined ? s.logo.fileId : Object.hasOwn(files.BUILTIN, b.logo.fileId) ? b.logo.fileId : uuid(b.logo.fileId), x: num(b.logo.x, 0, 1080, 540), y: num(b.logo.y, 0, 1920, 160), w: num(b.logo.w, 40, 900, 220) });
    if (b.demo) await setSetting('demo', { fileId: Object.hasOwn(files.BUILTIN, b.demo.fileId) ? b.demo.fileId : uuid(b.demo.fileId) });
    if (typeof b.message === 'string') { need(b.message.includes('{link}'), 400, 'link_missing'); await setSetting('message', str(b.message, 1500)); }
    return { ok: 1 };
  },
  async image(c) {
    const f = await addImage(await bytes(c.req), { kind: 'asset', dir: 'library', types: ['image/png', 'image/webp'] });
    return { id: f.id, url: files.signedUrl((await settings()).secret, f.id, 'a') };
  },
  async uploadStart(c) {
    const b = await body(c.req);
    const max = MEDIA[b.kind]?.[b.mime];
    need(max, 415, 'bad_media');
    need(b.size > 0 && b.size <= max * 1048576, 413, 'too_large');
    const path = files.newPath('library', b.mime);
    return { path, url: await files.uploadUrl(path, b.mime, max * 1048576) };
  },
  async uploadDone(c) {
    const b = await body(c.req);
    need(/^library\/[0-9a-f]{36}\.(mp3|m4a|mp4)$/.test(b.path || '') && MEDIA[b.kind]?.[b.mime], 400, 'bad_request');
    const size = await files.sizeOf(b.path);
    const f = await one('insert into ks_files(kind,path,mime,size,name) values($1,$2,$3,$4,$5) returning id', [b.kind, b.path, b.mime, size, str(b.name, 120)]);
    return { id: f.id, url: files.signedUrl((await settings()).secret, f.id, 'a') };
  },
};
const READS = new Set(['ev/get', 'own/me', 'own/events', 'own/event', 'own/library']);

async function file(p) {
  const s = await settings();
  need(files.verifyUrl(s.secret, p), 403, 'forbidden');
  const f = await one('select * from ks_files where id=$1', [uuid(p.get('id'))]);
  need(f, 404, 'not_found');
  const scope = p.get('s');
  if (scope !== 'a') {
    const e = await one('select id,token from ks_events where id=$1', [uuid(scope.split('.')[0])]);
    need(e?.token && scopeOf(e) === scope && (!f.event_id || f.event_id === e.id), 403, 'forbidden');
  }
  return files.respond(f, str(p.get('dl') || '', 120));
}

async function handler(req) {
  try {
    const p = new URL(req.url, 'http://x').searchParams;
    const r = p.get('r') || '';
    if (!db.configured) throw new Fail(503, 'not_configured');
    if (r === 'file' && req.method === 'GET') return await file(p);
    const [area, name] = r.split('/');
    const routes = { ev, own }[area];
    const fn = r === 'login' ? null : routes && Object.hasOwn(routes, name) ? routes[name] : undefined;
    need(fn !== undefined, 404, 'not_found');
    if (READS.has(r)) need(req.method === 'GET', 405, 'method'); else { need(req.method === 'POST', 405, 'method'); sameOrigin(req); }
    if (r === 'login') return await login(req);
    const c = { req, p };
    if (area === 'own') need(await isOwner(req), 401, 'login');
    else {
      const key = req.headers.get('x-event-key') || '';
      const asOwner = uuid(req.headers.get('x-event-id'));
      if (asOwner) { need(await isOwner(req), 401, 'login'); c.ev = await one('select * from ks_events where id=$1', [asOwner]); c.scope = 'a'; c.owner = true; }
      else if (/^[\w-]{32}$/.test(key)) { c.ev = await one('select * from ks_events where token=$1', [key]); if (c.ev) c.scope = scopeOf(c.ev); }
      need(c.ev, 404, 'bad_link');
    }
    if (['photo', 'submit', 'image', 'uploadStart', 'processed'].includes(name)) need(files.configured, 503, 'storage_missing');
    const out = await fn(c);
    return out instanceof Response ? out : json(out);
  } catch (e) {
    if (e instanceof Fail) return json({ error: e.code, ...e.extra }, e.status);
    console.error('studio', e?.code || '', e?.message); // no customer data in logs
    return json({ error: 'server' }, 500);
  }
}
export function GET(request) { return handler(request); }
export function POST(request) { return handler(request); }
