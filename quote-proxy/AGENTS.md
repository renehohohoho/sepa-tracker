# quote-proxy

Two Vercel functions, kept in the sepa-tracker repo. `api/chart.js` forwards Yahoo Finance v8 chart requests for the sepa-tracker and tw-sepa-tracker pages. Yahoo sends no CORS headers, so those pages cannot call it from the browser.

## Endpoint

`GET /api/chart?symbol=AAPL&range=1y` → the raw Yahoo chart JSON (daily interval).

- `symbol`: validated against a strict pattern (`AAPL`, `2330.TW`, `6488.TWO`, `^TWII`).
- `range`: one of `5d`, `1mo`, `3mo`, `6mo`, `1y`, `2y`.
- Only requests whose `Origin` is `https://renehohohoho.github.io` or localhost are served; everything else gets 403. Add new origins to `ALLOWED_ORIGINS` in `api/chart.js`.
- Successful responses are CDN-cached for 60 s.

`GET` / `PUT /api/sync` → device sync for sepa-tracker. It stores one encrypted text per sync id in the project's private Vercel Blob store (`sepa-sync`) and cannot read it.

- `X-Sync-Id`: 64 hex characters derived from the sync code. Only ids whose SHA-256 is listed in the `SYNC_ID_HASHES` environment variable (comma-separated) are served; others get 401.
- `PUT` sends `{data, base}`; `base` is the etag the device last saw. A mismatch returns 409 and nothing is overwritten.
- Polling is every 5 minutes because Blob operations are limited on the Hobby plan.

## Deploy

No build step; `@vercel/blob` is the only dependency. Deploy the directory to the Vercel project `sepa-quote-proxy` as a production deployment (`vercel deploy --prod` from this directory, or through the Vercel dashboard / MCP).

The trackers hard-code the production URL in their `CHART_PROXY` constant. If the project's domain changes, update both `index.html` files.

Keep `CLAUDE.md` and `AGENTS.md` in sync.
