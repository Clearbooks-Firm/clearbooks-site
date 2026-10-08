// Shared helpers for the QuickBooks connection. No secrets live in this file:
// the Client ID and Client Secret come from Netlify environment variables.

export function cfg() {
  const env = process.env;
  const production = (env.QBO_ENV || 'sandbox') === 'production';
  return {
    id: env.QBO_CLIENT_ID,
    secret: env.QBO_CLIENT_SECRET,
    api: production ? 'https://quickbooks.api.intuit.com' : 'https://sandbox-quickbooks.api.intuit.com',
    debug: env.QBO_DEBUG === '1',
  };
}

export function redirectUri(req) {
  return process.env.QBO_REDIRECT_URI || new URL('/api/qbo/callback', req.url).toString();
}

export function readCookie(req, name) {
  const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : '';
}

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());

// The 12 complete months before the current one. The current month is left out
// because nobody has reconciled a month that is still in progress.
export function period(now = new Date()) {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
  const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 11, 1));
  return { start: ymd(start), end: ymd(end) };
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Work out which report column holds what. Intuit identifies columns by a key
// (tx_date, other_account...) and by a title (Date, Split...); accept either.
export function mapColumns(report) {
  const cols = ((report.Columns && report.Columns.Column) || []).map((c) => {
    const key = ((c.MetaData || []).find((m) => m.Name === 'ColKey') || {}).Value;
    return { key: norm(key).replace(/ /g, '_'), title: norm(c.ColTitle) };
  });
  const find = (keys, titles) => cols.findIndex((c) => keys.includes(c.key) || titles.includes(c.title));
  return {
    list: cols,
    date: find(['tx_date'], ['date', 'transaction date']),
    type: find(['txn_type'], ['transaction type']),
    name: find(['name'], ['name']),
    memo: find(['memo'], ['memo description', 'memo']),
    account: find(['account_name'], ['account']),
    split: find(['other_account'], ['split']),
    amount: find(['subt_nat_amount', 'nat_amount', 'amount'], ['amount']),
    cleared: find(['is_cleared'], ['clr', 'cleared', 'reconciliation status']),
  };
}

// Report rows can be nested inside sections; collect every data row.
export function dataRows(report) {
  const out = [];
  (function walk(rows) {
    for (const r of (rows && rows.Row) || []) {
      if (r.ColData && (!r.type || r.type === 'Data')) out.push(r.ColData.map((c) => (c && c.value) || ''));
      if (r.Rows) walk(r.Rows);
    }
  })(report.Rows);
  return out;
}

const EXPENSE_TYPE = /expense|check|charge|purchase|bill payment/i;
export const MAX_ROWS = 15000;

// Turn the report into the same transaction shape the upload flow uses, keeping
// only bank and credit card accounts so each transaction is counted once.
export function toTransactions(report, accounts) {
  const ix = mapColumns(report);
  const bank = new Set();
  for (const a of accounts || []) {
    if (a.AccountType === 'Bank' || a.AccountType === 'Credit Card') {
      bank.add(norm(a.Name));
      bank.add(norm(a.FullyQualifiedName));
    }
  }
  const tx = [];
  if (ix.date < 0 || ix.amount < 0 || ix.account < 0) return { tx, ix, has: {} };
  for (const r of dataRows(report)) {
    const acct = r[ix.account] || '';
    if (!bank.has(norm(acct))) continue;
    const amt = parseFloat(String(r[ix.amount]).replace(/[$,\s]/g, ''));
    const d = String(r[ix.date] || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(amt)) continue;
    const type = ix.type >= 0 ? r[ix.type] : '';
    const name = ix.name >= 0 ? r[ix.name] : '';
    const memo = ix.memo >= 0 ? r[ix.memo] : '';
    tx.push({
      d,
      desc: memo || name || type,
      // A missing payee only matters on money going out to a vendor.
      payee: name || (EXPENSE_TYPE.test(type) ? '' : '-'),
      cat: ix.split >= 0 ? r[ix.split] : '-',
      amt,
      acct,
      rec: ix.cleared >= 0 ? /^(r|reconciled)$/i.test(String(r[ix.cleared]).trim()) : false,
    });
    if (tx.length >= MAX_ROWS) break;
  }
  return { tx, ix, has: { u: ix.split >= 0, n: ix.name >= 0, r: ix.cleared >= 0, d: true, p: true } };
}
