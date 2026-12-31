// Step 2 of "Connect QuickBooks": Intuit sends the visitor back here after they approve.
// We read the previous 12 complete months of transactions once, disconnect, and hand the
// transactions to the health-check page. Nothing is stored on the server.
import { cfg, redirectUri, readCookie, period, bankAccounts, fromGeneralLedger, toTransactions } from '../lib/qbo.mjs';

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

// JSON errors can quote part of the response, so never let their message reach the log.
const readJson = async (r) => { try { return await r.json(); } catch { throw new Error('the response was not valid JSON'); } };

const PAGE = 1000;
async function readAccounts(api) {
  const all = [];
  for (let start = 1; ; start += PAGE) {
    const r = await api('query?minorversion=75&query=' + encodeURIComponent(
      `select Id, Name, FullyQualifiedName, AccountType, AcctNum from Account startposition ${start} maxresults ${PAGE}`));
    if (!r.ok) { console.error('QuickBooks read failed', 'accounts:', r.status, 'intuit_tid:', tid(r)); throw new Error('read'); }
    const page = ((await readJson(r)).QueryResponse || {}).Account || [];
    all.push(...page);
    if (page.length < PAGE) return all;
  }
}

// Column names and counts only. Never log transactions, account names, tokens, or the company.
const logReport = (name, t, banks, r) =>
  console.log('QuickBooks report:', JSON.stringify({
    report: name,
    columns: t.ix.list.map((c) => ({ name: c.title, colType: c.type, colKey: c.key || undefined })),
    totalRows: t.stats.rows, kept: t.stats.kept, dropped: t.stats.dropped,
    bankAndCardAccounts: banks, intuit_tid: tid(r),
  }));

const GL_MINIMAL = 'tx_date,txn_type,name,memo,account_name,split_acc,';
const GL_COLUMNS = [
  'tx_date,txn_type,doc_num,name,memo,account_name,split_acc,subt_nat_amount,is_cleared',
  GL_MINIMAL + 'subt_nat_amount',
  GL_MINIMAL + 'subt_nat_home_amount', // companies with multicurrency turned on
];

// The main report. Returns null when it can't be read or has nothing usable, so the caller can fall back.
async function readGeneralLedger(api, p, accounts, banks) {
  const ids = banks.map((a) => a.Id).filter(Boolean).map(encodeURIComponent);
  if (!ids.length) return null; // without the filter Intuit would send every account in the company
  const base = `reports/GeneralLedger?start_date=${p.start}&end_date=${p.end}&minorversion=75&account=${ids.join(',')}`;
  try {
    for (const columns of GL_COLUMNS) {
      const r = await api(base + '&columns=' + columns);
      if (!r.ok) {
        console.error('General Ledger read failed', r.status, 'intuit_tid:', tid(r));
        if (r.status === 400) continue; // our column list was rejected: try a shorter one
        return null;
      }
      const t = fromGeneralLedger(await readJson(r), accounts);
      logReport('GeneralLedger', t, banks.length, r);
      if (t.tx.length) return t;
      if (t.ix.date >= 0 && t.ix.amount >= 0) return null;
    }
  } catch (e) { console.error('General Ledger read error', e.message); }
  return null;
}

async function readTransactionList(api, p, accounts, banks) {
  const base = `reports/TransactionList?start_date=${p.start}&end_date=${p.end}&minorversion=75`;
  let r = await api(base + '&columns=tx_date,txn_type,doc_num,name,memo,account_name,other_account,subt_nat_amount,is_cleared');
  // If Intuit rejects our column list, fall back to the report's standard columns.
  if (!r.ok) r = await api(base);
  if (!r.ok) { console.error('QuickBooks read failed', 'report:', r.status, 'intuit_tid:', tid(r)); throw new Error('read'); }
  const t = toTransactions(await readJson(r), accounts);
  logReport('TransactionList', t, banks.length, r);
  return t;
}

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
    tokens = await readJson(r);
  } catch (e) { console.error('token exchange error', e.message); return back(req, 'failed'); }

  const api = (path) =>
    fetch(`${c.api}/v3/company/${realm}/${path}`, {
      headers: { Authorization: 'Bearer ' + tokens.access_token, Accept: 'application/json' },
    });

  let result;
  try {
    const p = period();
    const [accounts, infoRes] = await Promise.all([readAccounts(api), api(`companyinfo/${realm}?minorversion=75`)]);
    const company = infoRes.ok ? (((await readJson(infoRes)).CompanyInfo || {}).CompanyName || '') : '';
    const banks = bankAccounts(accounts);
    let t = { tx: [], has: {}, ix: { list: [] } };
    if (banks.length) t = (await readGeneralLedger(api, p, accounts, banks)) || (await readTransactionList(api, p, accounts, banks));
    else console.log('QuickBooks report:', JSON.stringify({ report: 'none', bankAndCardAccounts: 0, accounts: accounts.length }));
    result = { company, period: p, tx: t.tx, has: t.has };
    if (c.debug) result.debug = { columns: t.ix.list, accounts: accounts.length };
  } catch (e) {
    if (e.message !== 'read') console.error('QuickBooks read error', e.message);
    result = null;
  }

  // Disconnect straight away, whether or not the read worked.
  try {
    const r = await fetch('https://developer.api.intuit.com/v2/oauth2/tokens/revoke', {
      method: 'POST',
      headers: { Authorization: basic, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ token: tokens.refresh_token || tokens.access_token }),
    });
    if (!r.ok) console.error('revoke failed', r.status, 'intuit_tid:', tid(r));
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
