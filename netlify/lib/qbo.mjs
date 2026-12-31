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

// Lower case, with punctuation turned into spaces. Letters in any language are kept.
const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Work out which report column holds what. Intuit identifies columns by a key
// (tx_date, split_acc...), sent as ColType or as a ColKey in MetaData, and by a
// title (Date, Split...); accept any of them.
export function mapColumns(report) {
  const cols = ((report && report.Columns && report.Columns.Column) || []).map((c) => {
    const key = ((c.MetaData || []).find((m) => m.Name === 'ColKey') || {}).Value;
    return { key: norm(key).replace(/ /g, '_'), type: norm(c.ColType).replace(/ /g, '_'), title: norm(c.ColTitle) };
  });
  const find = (keys, titles) => {
    const byKey = cols.findIndex((c) => keys.includes(c.key) || keys.includes(c.type));
    return byKey >= 0 ? byKey : cols.findIndex((c) => titles.includes(c.title));
  };
  return {
    list: cols,
    date: find(['tx_date'], ['date', 'transaction date']),
    type: find(['txn_type'], ['transaction type']),
    name: find(['name'], ['name']),
    memo: find(['memo'], ['memo description', 'memo']),
    account: find(['account_name'], ['account']),
    split: find(['split_acc', 'other_account'], ['split']),
    amount: find(['subt_nat_amount', 'subt_nat_home_amount', 'nat_amount', 'amount'], ['amount']),
    cleared: find(['is_cleared'], ['clr', 'cleared', 'reconciliation status']),
  };
}

const isBank = (a) => !!a && (a.AccountType === 'Bank' || a.AccountType === 'Credit Card');
export const bankAccounts = (accounts) => (accounts || []).filter(isBank);

// Look accounts up by ID, then by the names a report may print: "Checking",
// "Savings:Reserve", "1010 Checking", or "1000 Savings:1010 Reserve".
function accountIndex(accounts) {
  const byId = new Map(), full = new Map(), leaf = new Map(), byPath = new Map();
  const add = (map, name, a) => {
    const k = norm(name);
    if (k && (!map.has(k) || (isBank(a) && !isBank(map.get(k))))) map.set(k, a);
  };
  for (const a of accounts || []) byPath.set(a.FullyQualifiedName || a.Name, a);
  for (const a of accounts || []) {
    if (a.Id) byId.set(String(a.Id), a);
    const path = a.FullyQualifiedName || a.Name || '';
    const parts = path.split(':');
    const numbered = parts.map((part, i) => {
      const p = byPath.get(parts.slice(0, i + 1).join(':'));
      return ((p && p.AcctNum) || '') + ' ' + part;
    }).join(':');
    add(full, path, a);
    add(full, numbered, a);
    if (a.AcctNum) add(full, a.AcctNum + ' ' + path, a);
    if (isBank(a)) {
      add(leaf, a.Name, a);
      if (a.AcctNum) add(leaf, a.AcctNum + ' ' + a.Name, a);
    }
  }
  return (cell, parent) => {
    if (!cell) return null;
    const k = norm(cell.value);
    return (cell.id && byId.get(String(cell.id))) ||
      (k && ((parent && full.get(norm((parent.FullyQualifiedName || parent.Name) + ':' + cell.value))) || full.get(k) || leaf.get(k))) || null;
  };
}

const EXPENSE_TYPE = /expense|check|charge|purchase|bill payment/i;
export const MAX_ROWS = 15000;

const newStats = () => ({ rows: 0, kept: 0, dropped: { beginningBalance: 0, summary: 0, account: 0, date: 0, amount: 0, limit: 0 } });
const hasFields = (ix) => ({ u: ix.split >= 0, n: ix.name >= 0, r: ix.cleared >= 0, d: true, p: true });

// One report row to the transaction shape the upload flow uses, or null (counted in stats).
function toTx(cells, ix, account, stats) {
  const v = (i) => (i >= 0 && cells[i] && cells[i].value != null ? String(cells[i].value).trim() : '');
  const drop = (why) => { stats.dropped[why]++; return null; };
  stats.rows++;
  const d = v(ix.date).slice(0, 10);
  const dated = /^\d{4}-\d{2}-\d{2}$/.test(d);
  // Only undated rows can be balances or totals. A real transaction may use these words in its memo.
  if (!dated && cells.some((c) => c && /^beginning balance$/i.test(String(c.value || '').trim()))) return drop('beginningBalance');
  if (!dated && cells.some((c) => c && /^total\b/i.test(String(c.value || '').trim()))) return drop('summary');
  if (!isBank(account)) return drop('account');
  if (!dated) return drop('date');
  const amt = parseFloat(v(ix.amount).replace(/[$,\s]/g, '').replace(/^\((.*)\)$/, '-$1'));
  if (isNaN(amt)) return drop('amount');
  if (stats.kept >= MAX_ROWS) return drop('limit');
  stats.kept++;
  const type = v(ix.type), name = v(ix.name), memo = v(ix.memo);
  return {
    d,
    desc: memo || name || type,
    // A missing payee only matters on money going out to a vendor.
    payee: name || (EXPENSE_TYPE.test(type) ? '' : '-'),
    // An empty Split means the transaction is split across several accounts, not that it is uncategorized.
    // (Intuit's older reports said "-Split-" here.)
    cat: v(ix.split) || '-Split-',
    amt,
    acct: account.FullyQualifiedName || account.Name,
    rec: /^(r|reconciled)$/i.test(v(ix.cleared)),
  };
}

const flip = (t) => { t.amt = t.amt === 0 ? 0 : -t.amt; };

// General Ledger: transactions sit inside a section for each account, and sections can be nested.
export function fromGeneralLedger(report, accounts) {
  const ix = mapColumns(report), find = accountIndex(accounts), stats = newStats(), tx = [];
  if (ix.date < 0 || ix.amount < 0) return { tx, ix, has: {}, stats };
  (function walk(rows, section) {
    for (const r of (rows && rows.Row) || []) {
      const head = r.Header && (r.Header.ColData || []).find((c) => c && (c.id || c.value));
      if (r.ColData && !r.Header && (!r.type || r.type === 'Data')) {
        // Intuit warns that sections can be wrong when there are sub-accounts, so the row's own account goes first.
        const own = ix.account >= 0 ? find(r.ColData[ix.account]) : null;
        const account = isBank(own) ? own : section;
        const t = toTx(r.ColData, ix, account, stats);
        if (t) {
          // Amounts are in the account's own direction: a card charge raises what is owed, so it is positive.
          // The health check wants money out as negative on every account.
          if (account.AccountType === 'Credit Card') flip(t);
          tx.push(t);
        }
      }
      if (r.Rows) walk(r.Rows, (head && find(head, section)) || section);
      if (r.Summary && (r.Summary.ColData || []).length) { stats.rows++; stats.dropped.summary++; }
    }
  })(report.Rows, null);
  return { tx, ix, has: hasFields(ix), stats };
}

// Transaction List: one flat list (or simple groups) with the account on every row.
// Rows for other accounts are dropped so each transaction is counted once.
export function toTransactions(report, accounts) {
  const ix = mapColumns(report), find = accountIndex(accounts), stats = newStats(), tx = [], cards = [];
  if (ix.date < 0 || ix.amount < 0 || ix.account < 0) return { tx, ix, has: {}, stats };
  let votes = 0;
  (function walk(rows) {
    for (const r of (rows && rows.Row) || []) {
      if (r.ColData && (!r.type || r.type === 'Data')) {
        const account = find(r.ColData[ix.account]);
        const t = toTx(r.ColData, ix, account, stats);
        if (t) {
          tx.push(t);
          if (account.AccountType === 'Credit Card') {
            cards.push(t);
            const type = ix.type >= 0 && r.ColData[ix.type] ? r.ColData[ix.type].value : '';
            if (EXPENSE_TYPE.test(type)) votes += Math.sign(t.amt);
          }
        }
      }
      if (r.Rows) walk(r.Rows);
      if (r.Summary && (r.Summary.ColData || []).length) { stats.rows++; stats.dropped.summary++; }
    }
  })(report.Rows);
  // Intuit doesn't document the sign of card rows here. If card spending is mostly positive, flip the card rows.
  if (votes > 0) cards.forEach(flip);
  return { tx, ix, has: hasFields(ix), stats };
}
