// 追蹤器跨裝置同步：只存一份密文，伺服器看不到內容（金鑰由同步碼在瀏覽器算出，不會送上來）。
// GET  /api/sync            → 200 { etag, data } 或 404
// PUT  /api/sync { data, base } → 200 { etag }；base 不是目前版本時 409
// X-Sync-Id 是同步碼的雜湊；只接受 SYNC_ID_HASHES（逗號分隔的 sha256(id)）裡的 id，避免變成公開儲存空間。
const { createHash } = require('node:crypto');
const { get, put, BlobPreconditionFailedError } = require('@vercel/blob');

const ALLOWED_ORIGINS = ['https://renehohohoho.github.io'];
const ID = /^[0-9a-f]{64}$/;
const DATA = /^[A-Za-z0-9+/=]{40,400000}$/;

module.exports = async function handler(req, res) {
  const origin = req.headers.origin || '';
  res.setHeader('Vary', 'Origin');
  res.setHeader('Cache-Control', 'no-store');
  if (!ALLOWED_ORIGINS.includes(origin)) return res.status(403).json({ error: 'origin not allowed' });
  res.setHeader('Access-Control-Allow-Origin', origin);
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, PUT');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Sync-Id');
    res.setHeader('Access-Control-Max-Age', '86400');
    return res.status(204).end();
  }

  const id = String(req.headers['x-sync-id'] || '');
  const allowed = String(process.env.SYNC_ID_HASHES || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!ID.test(id) || !allowed.includes(createHash('sha256').update(id).digest('hex'))) {
    return res.status(401).json({ error: 'unknown sync code' });
  }
  const path = 'sync/' + id + '.txt';

  try {
    if (req.method === 'GET') {
      const r = await get(path, { access: 'private', useCache: false });
      if (!r || r.statusCode !== 200) return res.status(404).json({ error: 'empty' });
      return res.status(200).json({ etag: r.blob.etag, data: await new Response(r.stream).text() });
    }
    if (req.method === 'PUT') {
      const body = req.body || {};
      const data = body.data, base = body.base;
      if (typeof data !== 'string' || !DATA.test(data) || (base != null && typeof base !== 'string')) {
        return res.status(400).json({ error: 'bad body' });
      }
      const opts = { access: 'private', contentType: 'text/plain' };
      if (base) { opts.allowOverwrite = true; opts.ifMatch = base; }
      else if (await get(path, { access: 'private', useCache: false })) return res.status(409).json({ error: 'conflict' });
      const blob = await put(path, data, opts);
      return res.status(200).json({ etag: blob.etag });
    }
    return res.status(405).json({ error: 'method not allowed' });
  } catch (e) {
    if (e instanceof BlobPreconditionFailedError) return res.status(409).json({ error: 'conflict' });
    console.error('sync failed', e && e.name, e && e.message);
    return res.status(502).json({ error: 'storage failed' });
  }
};
