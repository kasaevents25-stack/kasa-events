// Postgres access. Tables are created on first use, so no manual migration is needed.
import pg from 'pg';
import { randomBytes } from 'node:crypto';
import { TEMPLATES, MORE, NEW_FONTS, FONTS_6, SONGS, SETTINGS } from './seed.js';

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
export const configured = !!url;
let pool;
let ready;

const SCHEMA = `
create table if not exists ks_settings(key text primary key, value jsonb not null);
create table if not exists ks_sessions(hash text primary key, pw text not null, expires_at timestamptz not null);
create table if not exists ks_attempts(id bigserial primary key, who text not null, at timestamptz not null default now());
create index if not exists ks_attempts_i on ks_attempts(who, at);
create table if not exists ks_events(
  id uuid primary key default gen_random_uuid(), token text unique, name1 text not null default '', name2 text not null default '',
  event_date date, event_type text, phone text not null default '', notes text not null default '',
  status text not null default 'not_started', rev int not null default 0, state jsonb not null default '{}',
  client_note text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists ks_files(
  id uuid primary key default gen_random_uuid(), event_id uuid references ks_events(id) on delete cascade,
  kind text not null, path text not null, mime text not null, size int not null, name text not null default '', created_at timestamptz not null default now());
create index if not exists ks_files_e on ks_files(event_id);
create table if not exists ks_songs(
  id uuid primary key default gen_random_uuid(), title text not null default '', artist text not null default '',
  file_id uuid references ks_files(id), site_url text, recommended boolean not null default false,
  note text not null default '', active boolean not null default false, sort int not null default 0);
create table if not exists ks_templates(id text primary key, data jsonb not null, active boolean not null default true, sort int not null default 0);
create table if not exists ks_approvals(
  id uuid primary key default gen_random_uuid(), event_id uuid not null references ks_events(id) on delete cascade,
  rev int not null, snapshot jsonb not null, png_id uuid not null references ks_files(id) on delete cascade,
  created_at timestamptz not null default now(), approved_at timestamptz, revoked_at timestamptz);
create index if not exists ks_approvals_e on ks_approvals(event_id);
`;

// Version 2: an event starts empty and the customer fills in the details. Existing events are untouched.
const V2 = `
alter table ks_events alter column name1 set default '', alter column event_date drop not null, alter column event_type drop not null;
alter table ks_events add column if not exists num serial;
alter table ks_events add column if not exists create_key text;
create unique index if not exists ks_events_ck on ks_events(create_key);
`;

/** Switches new fonts on in every template and keeps the owner's other choices. */
const addFonts = (c, fonts) => c.query(`update ks_templates set data=jsonb_set(data,'{fonts}',(data->'fonts')||(select coalesce(jsonb_agg(f),'[]') from jsonb_array_elements($1::jsonb) f where not data->'fonts' @> f))`, [JSON.stringify(fonts)]);

async function init() {
  const local = /@(localhost|127\.0\.0\.1)/.test(url);
  pool = new pg.Pool({ connectionString: url, max: 4, idleTimeoutMillis: 10000, connectionTimeoutMillis: 8000, ssl: local ? false : undefined });
  pool.on('error', () => {});
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query('select pg_advisory_xact_lock(360360)');
    await c.query(SCHEMA);
    const seeded = await c.query("select 1 from ks_settings where key='secret'");
    if (!seeded.rowCount) {
      await c.query("insert into ks_settings values('secret',$1)", [JSON.stringify(randomBytes(32).toString('hex'))]);
      for (const [k, v] of Object.entries(SETTINGS)) await c.query('insert into ks_settings values($1,$2)', [k, JSON.stringify(v)]);
      let i = 0;
      for (const t of TEMPLATES) await c.query('insert into ks_templates(id,data,sort) values($1,$2,$3)', [t.id, JSON.stringify(t), i++]);
      i = 0;
      for (const s of SONGS) await c.query('insert into ks_songs(site_url,note,recommended,sort) values($1,$2,true,$3)', [s.url, s.note, i++]);
    }
    const ver = (await c.query("select value from ks_settings where key='schema'")).rows[0]?.value || 1;
    if (ver < 2) {
      await c.query(V2);
      await c.query("insert into ks_settings values('schema','2') on conflict(key) do update set value='2'");
    }
    if (ver < 3) {
      // The owner's logo, unless one was already uploaded in the studio.
      await c.query("update ks_settings set value=$1 where key='logo' and value->>'fileId' is null", [JSON.stringify(SETTINGS.logo)]);
      await c.query("update ks_settings set value='3' where key='schema'");
    }
    if (ver < 4) {
      // The owner's demo video, unless one was already uploaded in the studio.
      await c.query("update ks_settings set value=$1 where key='demo' and value->>'fileId' is null", [JSON.stringify(SETTINGS.demo)]);
      await c.query("update ks_settings set value='4' where key='schema'");
    }
    if (ver < 5) {
      // More designs and fonts. The owner's own changes to existing templates stay as they are.
      await addFonts(c, NEW_FONTS);
      for (const t of MORE) await c.query('insert into ks_templates(id,data,sort) values($1,$2,(select coalesce(max(sort),0)+1 from ks_templates)) on conflict(id) do nothing', [t.id, JSON.stringify(t)]);
      await c.query("update ks_settings set value='5' where key='schema'");
    }
    if (ver < 6) {
      await addFonts(c, FONTS_6);
      await c.query("update ks_settings set value='6' where key='schema'");
    }
    await c.query('commit');
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally { c.release(); }
}

export async function q(sql, params) {
  ready ||= init().catch((e) => { ready = null; throw e; });
  await ready;
  return (await pool.query(sql, params)).rows;
}
export const one = async (sql, params) => (await q(sql, params))[0] || null;

/** Runs fn(query) in a transaction. */
export async function tx(fn) {
  await q('select 1');
  const c = await pool.connect();
  try {
    await c.query('begin');
    const r = await fn(async (s, p) => (await c.query(s, p)).rows);
    await c.query('commit');
    return r;
  } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
}

let cache;
export async function settings(fresh) {
  if (!cache || fresh || Date.now() - cache.at > 5000) {
    const o = {};
    for (const r of await q('select key,value from ks_settings')) o[r.key] = r.value;
    cache = { at: Date.now(), o };
  }
  return cache.o;
}
export async function setSetting(key, value) {
  await q('insert into ks_settings values($1,$2) on conflict(key) do update set value=$2', [key, JSON.stringify(value)]);
  cache = null;
}
