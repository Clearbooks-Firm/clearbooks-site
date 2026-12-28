// Step 2 of "Connect QuickBooks": Intuit sends the visitor back here after they approve.
// We read the last 12 months of transactions once, disconnect, and hand the
// transactions to the health-check page. Nothing is stored on the server.
import { cfg, redirectUri, readCookie, period, toTransactions } from '../lib/qbo.mjs';

const back = (req, error) =>
  new Response(null, {
    status: 302,
    headers: {
      Location: new URL('/health-check/?qbo=1&qbo_error=' + error, req.url).toString(),
      'Set-Cookie': 'qbo_state=; Path=/api/qbo; HttpOnly; Secure; SameSite=Lax; Max-Age=0',
      'Cache-Control': 'no-store',
    },
  });

// Intuit's transaction id for a response. Their support team asks for it when troubleshooting.
const tid = (r) => (r && r.headers && r.headers.get('intuit_tid')) || 'none';

export default async (req) => {
  const c = cfg();
  const q = new URL(req.url).searchParams;
  if (q.get('error')) return back(req, 'denied');
  const code = q.get('code'), realm = q.get('realmId'), state = q.get('state');
  if (!code || !realm || !/^\d+$/.test(realm)) return back(req, 'failed');
  if (!state || state !== readCookie(req, 'qbo_state')) return back(req, 'state');
  if (!c.id || !c.secret) return back(req, 'setup');

  const basic = 'Basic ' + Buffer.from(c.id + ':' + c.secret).toString('base64');
  let tokens;
  try {
    const r = await fetch('https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer', {
      method: 'POST',
      headers: { Authorization: basic, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(req) }).toString(),
    });
    if (!r.ok) { console.error('token exchange failed', r.status, 'intuit_tid:', tid(r)); return back(req, 'failed'); }
    tokens = await r.json();
  } catch (e) { console.error('token exchange error', e.message); return back(req, 'failed'); }

  const api = (path) =>
    fetch(`${c.api}/v3/company/${realm}/${path}`, {
      headers: { Authorization: 'Bearer ' + tokens.access_token, Accept: 'application/json' },
    });

  let result;
  try {
    const p = period();
    const base = `reports/TransactionList?start_date=${p.start}&end_date=${p.end}&minorversion=75`;
    const wanted = '&columns=tx_date,txn_type,doc_num,name,memo,account_name,other_account,subt_nat_amount,is_cleared';
    const [acctRes, infoRes, firstRep] = await Promise.all([
      api('query?minorversion=75&query=' + encodeURIComponent('select Name, FullyQualifiedName, AccountType from Account maxresults 1000')),
      api(`companyinfo/${realm}?minorversion=75`),
      api(base + wanted),
    ]);
    // If Intuit rejects our column list, fall back to the report's standard columns.
    const repRes = firstRep.ok ? firstRep : await api(base);
    if (!acctRes.ok || !repRes.ok) { console.error('QuickBooks read failed', 'accounts:', acctRes.status, 'intuit_tid:', tid(acctRes), '| report:', repRes.status, 'intuit_tid:', tid(repRes)); throw new Error('read'); }
    const accounts = ((await acctRes.json()).QueryResponse || {}).Account || [];
    const report = await repRes.json();
    const company = infoRes.ok ? (((await infoRes.json()).CompanyInfo || {}).CompanyName || '') : '';
    const t = toTransactions(report, accounts);
    console.log('QuickBooks report columns:', t.ix.list.map((x) => x.key || x.title).join(', '), '| rows kept:', t.tx.length, '| intuit_tid:', tid(repRes));
    result = { company, period: p, tx: t.tx, has: t.has };
    if (c.debug) result.debug = { columns: t.ix.list, accounts: accounts.length };
  } catch (e) {
    if (e.message !== 'read') console.error('QuickBooks read error', e.message);
    result = null;
  }

  // Disconnect straight away, whether or not the read worked.
  try {
    await fetch('https://developer.api.intuit.com/v2/oauth2/tokens/revoke', {
      method: 'POST',
      headers: { Authorization: basic, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ token: tokens.refresh_token || tokens.access_token }),
    });
  } catch (e) { console.error('revoke failed', e.message); }

  if (!result) return back(req, 'failed');
  if (!result.tx.length) return back(req, 'empty');

  const data = JSON.stringify(result).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, '');
  const html = `<!doctype html><meta charset="utf-8"><title>ClearBooks Firm</title>
<script>try{sessionStorage.setItem('hc_qbo_result',JSON.stringify(${data}))}catch(e){}
location.replace('/health-check/?qbo=1#report')</script>`;
  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      // This page's address holds the sign-in code and company ID, so never pass it to the next page (or its trackers)
      'Referrer-Policy': 'no-referrer',
      'Set-Cookie': 'qbo_state=; Path=/api/qbo; HttpOnly; Secure; SameSite=Lax; Max-Age=0',
    },
  });
};

export const config = { path: '/api/qbo/callback' };
