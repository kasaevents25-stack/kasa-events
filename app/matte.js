// Background removal that really runs, on the customer's own device (MODNet, Apache-2.0).
// The photo is not sent to any outside service.
let session;
async function download(url, onProgress) {
  const r = await fetch(url); if (!r.ok) throw new Error('model');
  const total = 13060867, parts = []; let n = 0;
  const rd = r.body.getReader();
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onProgress(Math.min(0.99, n / total)); }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
export async function removeBackground(src, onStage) {
  const ort = await import('/app/matte/ort.wasm.min.mjs');
  if (!session) {
    ort.env.wasm.wasmPaths = '/app/matte/'; ort.env.wasm.numThreads = 1;
    onStage('load', 0);
    const model = await download('/app/matte/modnet.onnx', (p) => onStage('load', p));
    onStage('work');
    session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  }
  onStage('work');
  await new Promise((r) => setTimeout(r, 60));
  const k0 = Math.min(1, 1500 / Math.max(src.width, src.height)), W = Math.round(src.width * k0), H = Math.round(src.height * k0);
  let k = 512 / Math.min(W, H); if (Math.max(W, H) * k > 1024) k = 1024 / Math.max(W, H);
  const w = Math.max(32, Math.round((W * k) / 32) * 32), h = Math.max(32, Math.round((H * k) / 32) * 32);
  const mk = (a, b) => { const c = document.createElement('canvas'); c.width = a; c.height = b; return c; };
  const s = mk(w, h), sx = s.getContext('2d', { willReadFrequently: true }); sx.imageSmoothingQuality = 'high'; sx.drawImage(src, 0, 0, w, h);
  const px = sx.getImageData(0, 0, w, h), t = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) t[i + c * w * h] = px.data[i * 4 + c] / 127.5 - 1;
  const m = Object.values(await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, h, w]) }))[0].data;
  let solid = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (let i = 0; i < w * h; i++) {
    const a = Math.min(1, Math.max(0, (m[i] - 0.06) / 0.88));
    px.data[i * 4 + 3] = a * 255;
    if (a > 0.5) { solid++; const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (solid < w * h * 0.02 || solid > w * h * 0.985) throw new Error('nobody');
  sx.putImageData(px, 0, 0);
  const o = mk(W, H), ox = o.getContext('2d'); ox.imageSmoothingQuality = 'high'; ox.drawImage(s, 0, 0, W, H); ox.globalCompositeOperation = 'source-in'; ox.drawImage(src, 0, 0, W, H);
  // Crop to the people, so they fill the photo area
  const pad = 6, cx = Math.max(0, ((x0 - pad) / w) * W), cy = Math.max(0, ((y0 - pad) / h) * H), cw = Math.min(W - cx, ((x1 - x0 + pad * 2) / w) * W), ch = Math.min(H - cy, ((y1 - y0 + pad * 2) / h) * H);
  for (let z = 1; z > 0.4; z *= 0.8) {
    const f = mk(Math.round(cw * z), Math.round(ch * z)), fx = f.getContext('2d'); fx.imageSmoothingQuality = 'high'; fx.drawImage(o, cx, cy, cw, ch, 0, 0, f.width, f.height);
    const b = await new Promise((r) => f.toBlob(r, 'image/png'));
    if (b && b.size < 4e6) return b;
  }
  throw new Error('size');
}
