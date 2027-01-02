// Private file storage. Production: a private Vercel Blob store. Local tests: a folder.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const LOCAL = !process.env.VERCEL && process.env.KASA_LOCAL_FILES;
export const configured = !!(LOCAL || process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
const sdk = () => import('@vercel/blob');
const access = 'private';
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'video/mp4': 'mp4' };
export const newPath = (dir, mime) => `${dir}/${randomBytes(18).toString('hex')}.${EXT[mime]}`;

/** Detects the real type from the bytes; the declared type is never trusted. */
export function sniff(b) {
  if (b.length < 32) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
/** width, height and colour type from a PNG header */
export const pngInfo = (b) => ({ w: b.readUInt32BE(16), h: b.readUInt32BE(20), alpha: b[24] === 8 && b[25] === 6 });

export async function save(path, buf, mime) {
  if (LOCAL) { const p = join(LOCAL, path); await mkdir(dirname(p), { recursive: true }); return void await writeFile(p, buf); }
  await (await sdk()).put(path, buf, { access, contentType: mime, addRandomSuffix: false });
}
export async function remove(paths) {
  if (!paths.length) return;
  if (LOCAL) return void await Promise.all(paths.map((p) => rm(join(LOCAL, p), { force: true })));
  await (await sdk()).del(paths);
}
export async function sizeOf(path) {
  if (LOCAL) return (await stat(join(LOCAL, path))).size;
  return (await (await sdk()).head(path)).size;
}
/** A one-off address the browser can send a large file to (audio, video). */
export async function uploadUrl(path, mime, max) {
  if (LOCAL) return `/__upload?path=${encodeURIComponent(path)}`;
  const { issueSignedToken, presignUrl } = await sdk();
  const validUntil = Date.now() + 15 * 60e3;
  const limits = { allowedContentTypes: mime === 'audio/mp4' ? [mime, 'audio/x-m4a', 'audio/m4a'] : [mime], maximumSizeInBytes: max };
  const token = await issueSignedToken({ pathname: path, operations: ['put'], validUntil, ...limits });
  return (await presignUrl(token, { operation: 'put', pathname: path, access, validUntil, addRandomSuffix: false, ...limits })).presignedUrl;
}
let readToken;
export async function respond(file, download) {
  const headers = { 'Content-Type': file.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=3600', 'Content-Security-Policy': "default-src 'none'; sandbox", 'X-Robots-Tag': 'noindex' };
  if (download) headers['Content-Disposition'] = `attachment; filename="design.png"; filename*=UTF-8''${encodeURIComponent(download)}`;
  if (LOCAL) return new Response(await readFile(join(LOCAL, file.path)), { headers });
  const { issueSignedToken, presignUrl, get } = await sdk();
  if (!file.mime.startsWith('image/')) {
    // Audio and video need range requests (Safari), so the store serves them through a short-lived signed address.
    if (!readToken || readToken.validUntil - Date.now() < 20 * 60e3) readToken = await issueSignedToken({ operations: ['get'], validUntil: Date.now() + 2 * 3600e3 });
    const { presignedUrl } = await presignUrl(readToken, { operation: 'get', pathname: file.path, access, validUntil: Date.now() + 15 * 60e3 });
    return new Response(null, { status: 302, headers: { Location: presignedUrl, 'Cache-Control': 'private, max-age=600', 'Referrer-Policy': 'no-referrer' } });
  }
  const r = await get(file.path, { access });
  if (r?.statusCode !== 200) return new Response('Not found', { status: 404 });
  return new Response(r.stream, { headers });
}

const mac = (secret, s) => createHmac('sha256', secret).update(s).digest('base64url');
/** scope is "a" for the owner, or "<event id>.<link fingerprint>" so a revoked link also stops its files. */
/** Public brand files that ship with the site. They need no signature. */
export const BUILTIN = { 'dk-logo': '/app/brand/dk-logo.png', 'dk-demo': '/app/brand/dk-demo.mp4' };
export function signedUrl(secret, id, scope) {
  if (!id) return null;
  if (Object.hasOwn(BUILTIN, id)) return BUILTIN[id];
  const H = 2 * 3600e3;
  const exp = (Math.floor(Date.now() / H) + 2) * H; // stable inside a window so the browser can cache
  return `/api/studio?r=file&id=${id}&x=${exp}&s=${scope}&g=${mac(secret, `${id}|${exp}|${scope}`)}`;
}
export function verifyUrl(secret, p) {
  const good = Buffer.from(mac(secret, `${p.get('id')}|${p.get('x')}|${p.get('s')}`));
  const got = Buffer.from(p.get('g') || '');
  return good.length === got.length && timingSafeEqual(good, got) && Number(p.get('x')) > Date.now();
}
