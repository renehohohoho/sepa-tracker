// 追蹤器跨裝置同步：只存一份密文，伺服器看不到內容（金鑰由同步碼在瀏覽器算出，不會送上來）。
// GET  /api/sync            → 200 { etag, data } 或 404
// PUT  /api/sync { data, base } → 200 { etag }；base 不是目前版本時 409
// X-Sync-Id 是同步碼的雜湊。儲存空間只有一個位置，第一個寫入的 id 佔用後，其他 id 一律 401，避免變成公開儲存空間。
// 要換同步碼：先在 Vercel 刪掉 sepa-sync 裡的檔案，再重新部署。
const { get, list, put, BlobPreconditionFailedError } = require('@vercel/blob');

const ALLOWED_ORIGINS = ['https://renehohohoho.github.io'];
const ID = /^[0-9a-f]{64}$/;
const DATA = /^[A-Za-z0-9+/=]{40,400000}$/;

// 只在 id 對不上時才查（list 在免費方案的次數很少），查到後記在記憶體
let owner = null;
async function findOwner() {
  if (!owner) {
    const { blobs } = await list({ prefix: 'sync/', limit: 1 });
    if (blobs.length) owner = blobs[0].pathname;
  }
  return owner;
}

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
  if (!ID.test(id)) return res.status(401).json({ error: 'unknown sync code' });
  const path = 'sync/' + id + '.txt';
  if (owner && owner !== path) return res.status(401).json({ error: 'unknown sync code' });

  try {
    if (req.method === 'GET') {
      const r = await get(path, { access: 'private', useCache: false });
      if (!r || r.statusCode !== 200) {
        return await findOwner() ? res.status(401).json({ error: 'unknown sync code' }) : res.status(404).json({ error: 'empty' });
      }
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
      else {
        const taken = await findOwner();
        if (taken) return res.status(taken === path ? 409 : 401).json({ error: taken === path ? 'conflict' : 'unknown sync code' });
      }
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
