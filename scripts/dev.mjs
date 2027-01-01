// Local preview of the site with the booking API: node scripts/dev.mjs, then open http://localhost:8766
// Without GOOGLE_* variables the API uses a pretend calendar. Nothing is booked or emailed.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import availability from '../netlify/functions/availability.mjs';
import book from '../netlify/functions/book.mjs';
import reportStatus from '../netlify/functions/report-email-status.mjs';

const SITE = fileURLToPath(new URL('../site', import.meta.url));
const PORT = process.env.PORT || 8766;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.xml': 'application/xml', '.txt': 'text/plain' };

createServer(async (rq, rs) => {
  const url = new URL(rq.url, `http://localhost:${PORT}`);
  const api = { 'GET /api/availability': availability, 'POST /api/book': book,
    'POST /api/report-email': book, 'GET /api/report-email/status': reportStatus }[`${rq.method} ${url.pathname}`];
  if (api) {
    const chunks = []; for await (const c of rq) chunks.push(c);
    const r = await api(new Request(url, { method: rq.method, headers: rq.headers, body: rq.method === 'POST' ? Buffer.concat(chunks) : undefined }));
    rs.writeHead(r.status, Object.fromEntries(r.headers)); return rs.end(await r.text());
  }
  let p = normalize(decodeURIComponent(url.pathname)); if (p.endsWith('/')) p += 'index.html';
  try { const f = await readFile(join(SITE, p)); rs.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); rs.end(f); }
  catch { rs.writeHead(404, { 'Content-Type': TYPES['.html'] }); rs.end(await readFile(join(SITE, '404.html'))); }
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`));
