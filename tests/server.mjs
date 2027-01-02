// Local copy of the hosting: static files with clean URLs, the headers from vercel.json, and the API.
import http from 'node:http';
import { readFile, stat, mkdir, writeFile } from 'node:fs/promises';
import { join, normalize, dirname, extname } from 'node:path';
const root = new URL('..', import.meta.url).pathname, port = +process.env.PORT || 4360;
const { GET, POST } = await import('../api/studio.js');
const cfg = JSON.parse(await readFile(join(root, 'vercel.json')));
const M = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/json', '.xml': 'text/xml', '.txt': 'text/plain' };
http.createServer(async (q, r) => {
  try {
    const u = new URL(q.url, 'http://x');
    for (const rule of cfg.headers) if (new RegExp(`^${rule.source}$`).test(u.pathname)) for (const { key, value } of rule.headers) r.setHeader(key, value);
    if (u.pathname === '/__upload' || u.pathname === '/api/studio') {
      const parts = []; for await (const c of q) parts.push(c); const body = Buffer.concat(parts);
      if (u.pathname === '/__upload') { const p = join(process.env.KASA_LOCAL_FILES, normalize('/' + u.searchParams.get('path'))); await mkdir(dirname(p), { recursive: true }); await writeFile(p, body); return r.end('ok'); }
      const res = await (q.method === 'GET' ? GET : POST)(new Request(`http://${q.headers.host}${q.url}`, { method: q.method, headers: q.headers, body: q.method === 'GET' ? undefined : body }));
      res.headers.forEach((v, k) => r.setHeader(k, v)); const b = Buffer.from(await res.arrayBuffer());
      r.statusCode = res.status; return r.end(b);
    }
    let f = join(root, normalize(decodeURIComponent(u.pathname))); if (u.pathname === '/') f = join(root, 'index.html'); else if (!extname(f)) f += '.html';
    const s = await stat(f), m = (q.headers.range || '').match(/bytes=(\d+)-(\d*)/), d = await readFile(f);
    r.setHeader('Content-Type', M[extname(f)] || 'application/octet-stream'); r.setHeader('Accept-Ranges', 'bytes');
    if (m) { const a = +m[1], b = m[2] ? +m[2] : s.size - 1; r.statusCode = 206; r.setHeader('Content-Range', `bytes ${a}-${b}/${s.size}`); return r.end(d.subarray(a, b + 1)); }
    r.end(d);
  } catch (e) { r.statusCode = e.code === 'ENOENT' ? 404 : 500; r.end(String(e.code || e)); }
}).listen(port, () => console.log('http://localhost:' + port));
