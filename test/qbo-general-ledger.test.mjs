// General Ledger parsing and the callback's fallback. All names and amounts are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { fromGeneralLedger, toTransactions, mapColumns } from '../netlify/lib/qbo.mjs';

process.env.QBO_CLIENT_ID = 'id'; process.env.QBO_CLIENT_SECRET = 'secret';
const { default: callback } = await import('../netlify/functions/qbo-callback.mjs');

/* ---------- fixtures shaped like Intuit's GeneralLedger JSON ---------- */
const accounts = [
  { Id: '35', Name: 'Chase Checking', FullyQualifiedName: 'Chase Checking', AccountType: 'Bank', AcctNum: '1010' },
  { Id: '36', Name: 'Petty Cash', FullyQualifiedName: 'Petty Cash', AccountType: 'Bank' },
  { Id: '40', Name: 'Savings', FullyQualifiedName: 'Savings', AccountType: 'Bank', AcctNum: '1100' },
  { Id: '41', Name: 'Reserve', FullyQualifiedName: 'Savings:Reserve', AccountType: 'Bank', AcctNum: '1110' },
  { Id: '50', Name: 'Visa', FullyQualifiedName: 'Visa', AccountType: 'Credit Card' },
  { Id: '60', Name: 'Fuel', FullyQualifiedName: 'Fuel', AccountType: 'Expense' },
];
const KEYS = [['tx_date', 'Date'], ['txn_type', 'Transaction Type'], ['doc_num', 'Num'], ['name', 'Name'], ['memo', 'Memo/Description'],
  ['account_name', 'Account'], ['split_acc', 'Split'], ['subt_nat_amount', 'Amount'], ['is_cleared', 'Clr']];
const Columns = { Column: KEYS.map(([ColType, ColTitle]) => ({ ColType, ColTitle })) };
const blank = Array(8).fill({ value: '' });
const acct = (value, id) => (id ? { id, value } : { value });
const line = (date, type, name, memo, account, split, amount, clr = '') => ({ type: 'Data', ColData: [
  { value: date }, { id: '900', value: type }, { value: '' }, { id: '', value: name }, { value: memo }, account, { id: '', value: split }, { value: amount }, { value: clr }] });
const opening = { type: 'Data', ColData: [{ value: 'Beginning Balance' }, ...blank] };
const section = (account, rows) => ({ type: 'Section', Header: { ColData: [account, ...blank] }, Rows: { Row: rows },
  Summary: { ColData: [{ value: 'Total for ' + account.value }, ...blank] } });
const ledger = (...Row) => ({ Header: { ReportName: 'GeneralLedger', StartPeriod: '2025-12-01', EndPeriod: '2026-11-30' }, Columns, Rows: { Row } });
const dropped = (o) => ({ beginningBalance: 0, summary: 0, account: 0, date: 0, amount: 0, limit: 0, ...o });

const numbered = section(acct('1010 Chase Checking', '35'), [
  opening,
  line('2026-03-02', 'Deposit', 'Customer A', 'Payment', acct('1010 Chase Checking', '35'), 'Sales', '500.00', 'R'),
  line('2026-03-03', 'Expense', 'Vendor B', 'Fuel stop', acct('1010 Chase Checking', '35'), 'Fuel', '-40.00', 'C'),
]);
const card = section(acct('Visa', '50'), [
  opening,
  line('2026-03-04', 'Credit Card Expense', '', 'Online order', acct('Visa', '50'), 'Uncategorized Expense', '15.49'),
  line('2026-03-05', 'Credit Card Credit', 'Vendor C', 'Refund', acct('Visa', '50'), 'Fuel', '-5.00'),
]);

/* ---------- parsing ---------- */
test('column keys are read from ColType, as Intuit sends them', () => {
  const ix = mapColumns({ Columns: { Column: KEYS.map(([ColType]) => ({ ColType, ColTitle: '' })) } });
  assert.deepEqual([ix.date, ix.type, ix.name, ix.memo, ix.account, ix.split, ix.amount, ix.cleared], [0, 1, 3, 4, 5, 6, 7, 8]);
  assert.equal(mapColumns({ Columns: { Column: [{ ColType: 'subt_nat_home_amount', ColTitle: 'Amount USD' }] } }).amount, 0);
});

test('reads numbered and unnumbered bank accounts, skipping beginning balances and totals', () => {
  const { tx, has, stats } = fromGeneralLedger(ledger(numbered,
    section(acct('Petty Cash', '36'), [line('2026-03-06', 'Expense', 'Vendor D', '', acct('Petty Cash', '36'), 'Fuel', '-8.00')])), accounts);
  assert.deepEqual(tx.map((t) => [t.acct, t.amt, t.rec]), [['Chase Checking', 500, true], ['Chase Checking', -40, false], ['Petty Cash', -8, false]]);
  assert.deepEqual(has, { u: true, n: true, r: true, d: true, p: true });
  assert.deepEqual(stats, { rows: 6, kept: 3, dropped: dropped({ beginningBalance: 1, summary: 2 }) });
});

test('matches by name when IDs are missing: plain, numbered, and numbered path', () => {
  const none = acct('');
  for (const name of ['Chase Checking', '1010 Chase Checking', '1010 · Chase Checking']) {
    const { tx } = fromGeneralLedger(ledger(section(acct(name), [line('2026-03-02', 'Expense', 'V', '', none, 'Fuel', '-1.00')])), accounts);
    assert.deepEqual(tx.map((t) => t.acct), ['Chase Checking'], name);
  }
  for (const name of ['Savings:Reserve', '1110 Savings:Reserve', '1100 Savings:1110 Reserve', 'Reserve']) {
    const { tx } = fromGeneralLedger(ledger(section(acct(name), [line('2026-03-02', 'Expense', 'V', '', none, 'Fuel', '-1.00')])), accounts);
    assert.deepEqual(tx.map((t) => t.acct), ['Savings:Reserve'], name);
  }
});

test('sub-accounts nested inside a parent are reported under the sub-account', () => {
  const child = section(acct('Reserve'), [line('2026-03-07', 'Transfer', '', '', acct(''), 'Chase Checking', '100.00')]);
  const { tx } = fromGeneralLedger(ledger(section(acct('Savings', '40'), [
    line('2026-03-06', 'Deposit', '', 'Interest', acct(''), 'Interest', '1.00'), child])), accounts);
  assert.deepEqual(tx.map((t) => t.acct), ['Savings', 'Savings:Reserve']);
});

test('two sub-accounts with the same short name are told apart by their parent', () => {
  const twins = [
    { Id: '1', Name: 'North', FullyQualifiedName: 'North', AccountType: 'Bank' }, { Id: '2', Name: 'Ops', FullyQualifiedName: 'North:Ops', AccountType: 'Bank' },
    { Id: '3', Name: 'South', FullyQualifiedName: 'South', AccountType: 'Bank' }, { Id: '4', Name: 'Ops', FullyQualifiedName: 'South:Ops', AccountType: 'Bank' }];
  const ops = () => section(acct('Ops'), [line('2026-03-06', 'Deposit', '', '', acct(''), 'Sales', '1.00')]);
  const { tx } = fromGeneralLedger(ledger(section(acct('North'), [ops()]), section(acct('South'), [ops()])), twins);
  assert.deepEqual(tx.map((t) => t.acct), ['North:Ops', 'South:Ops']);
});

test("the row's own account wins when Intuit mislabels the section", () => {
  const { tx } = fromGeneralLedger(ledger(section(acct('Savings', '40'), [
    line('2026-03-07', 'Deposit', '', '', acct('Savings:Reserve', '41'), 'Sales', '9.00')])), accounts);
  assert.equal(tx[0].acct, 'Savings:Reserve');
});

test('card charges become money out and card credits money in', () => {
  const { tx } = fromGeneralLedger(ledger(card), accounts);
  assert.deepEqual(tx.map((t) => t.amt), [-15.49, 5]);
  assert.equal(tx[0].payee, '', 'a charge with no payee is still flagged');
});

test('an empty split is a multi-account split, not uncategorized', () => {
  const { tx } = fromGeneralLedger(ledger(section(acct('Chase Checking', '35'), [
    line('2026-03-02', 'Expense', 'V', '', acct(''), '', '-1.00'),
    line('2026-03-02', 'Expense', 'V', '', acct(''), 'Uncategorized Expense', '-2.00')])), accounts);
  assert.deepEqual(tx.map((t) => t.cat), ['-Split-', 'Uncategorized Expense']);
});

test('counts every dropped row by reason, and keeps a dated row whose memo says Beginning Balance', () => {
  const { tx, stats } = fromGeneralLedger(ledger(
    section(acct('Fuel', '60'), [line('2026-03-02', 'Expense', 'V', '', acct('Fuel', '60'), 'Visa', '40.00')]),
    section(acct('Chase Checking', '35'), [
      line('', 'Expense', 'V', '', acct(''), 'Fuel', '-1.00'),
      line('2026-03-02', 'Expense', 'V', '', acct(''), 'Fuel', ''),
      line('2026-03-02', 'Journal Entry', '', 'Beginning Balance', acct(''), 'Equity', '(1,250.50)')])), accounts);
  assert.deepEqual(tx.map((t) => t.amt), [-1250.5]);
  assert.deepEqual(stats.dropped, dropped({ account: 1, date: 1, amount: 1, summary: 2 }));
  assert.equal(stats.rows, stats.kept + Object.values(stats.dropped).reduce((a, b) => a + b));
});

test('Transaction List matches by account ID and by numbered name', () => {
  const report = { Columns, Rows: { Row: [
    line('2026-03-02', 'Expense', 'V', '', acct('Renamed account', '35'), 'Fuel', '-1.00'),
    line('2026-03-02', 'Expense', 'V', '', acct('1010 Chase Checking'), '', '-2.00'),
    line('2026-03-02', 'Expense', 'V', '', acct('Fuel', '60'), 'Chase Checking', '1.00'),
    line('2026-03-02', 'Invoice', 'V', '', acct(''), 'Sales', '1.00')] } };
  const { tx, stats } = toTransactions(report, accounts);
  assert.deepEqual(tx.map((t) => [t.acct, t.amt, t.cat]), [['Chase Checking', -1, 'Fuel'], ['Chase Checking', -2, '-Split-']]);
  assert.equal(stats.dropped.account, 2);
});

test('Transaction List card charges end up negative whichever sign Intuit uses', () => {
  for (const sign of ['', '-']) {
    const { tx } = toTransactions({ Columns, Rows: { Row: [line('2026-03-04', 'Credit Card Expense', 'V', '', acct('Visa', '50'), 'Fuel', sign + '15.49')] } }, accounts);
    assert.equal(tx[0].amt, -15.49);
  }
});

/* ---------- the callback ---------- */
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', intuit_tid: 'tid-9' } });
const list = { Columns, Rows: { Row: [line('2026-03-02', 'Expense', 'Vendor B', '', acct('1010 Chase Checking'), 'Fuel', '-7.00')] } };

// gl and tl: (url) => Response. Returns the callback's response, the calls made, and everything logged.
async function connect({ gl = () => json(ledger(numbered)), tl = () => json(list), accts = accounts, revoke = 200 } = {}) {
  const calls = [], log = [], orig = { log: console.log, error: console.error, fetch: globalThis.fetch };
  console.log = console.error = (...a) => log.push(a.join(' '));
  globalThis.fetch = async (u) => {
    const url = decodeURIComponent(String(u)); calls.push(url);
    if (url.includes('/tokens/bearer')) return json({ access_token: 'SECRET-AT', refresh_token: 'SECRET-RT' });
    if (url.includes('/tokens/revoke')) return json({}, revoke);
    if (url.includes('/companyinfo/')) return json({ CompanyInfo: { CompanyName: 'Example Co' } });
    if (url.includes('/query')) {
      const [, start, max] = url.match(/startposition (\d+) maxresults (\d+)/).map(Number);
      return json({ QueryResponse: { Account: accts.slice(start - 1, start - 1 + max) } });
    }
    if (url.includes('/reports/GeneralLedger')) return gl(url);
    if (url.includes('/reports/TransactionList')) return tl(url);
    throw new Error('unexpected call');
  };
  try {
    const r = await callback(new Request('https://clearbooksfirm.com/api/qbo/callback?code=C&realmId=123&state=abc', { headers: { cookie: 'qbo_state=abc' } }));
    const html = await r.text(), m = html.match(/JSON\.stringify\((.*)\)\)\}catch/);
    return { r, calls, log: log.join('\n'), data: m && JSON.parse(m[1]), to: r.headers.get('location') || '' };
  } finally { Object.assign(console, { log: orig.log, error: orig.error }); globalThis.fetch = orig.fetch; }
}
const count = (c, s) => c.calls.filter((u) => u.includes(s)).length;

test('callback reads the General Ledger for bank and card account IDs only', async () => {
  const c = await connect();
  assert.equal(c.data.tx.length, 2);
  const url = new URL(c.calls.find((u) => u.includes('GeneralLedger')));
  assert.equal(url.searchParams.get('account'), '35,36,40,41,50');
  assert.equal(url.searchParams.get('columns'), 'tx_date,txn_type,doc_num,name,memo,account_name,split_acc,subt_nat_amount,is_cleared');
  assert.deepEqual([url.searchParams.get('start_date'), url.searchParams.get('end_date')], [c.data.period.start, c.data.period.end]);
  assert.equal(count(c, 'TransactionList'), 0);
  assert.equal(count(c, '/tokens/revoke'), 1);
});

test('callback pages through long account lists', async () => {
  const many = Array.from({ length: 1000 }, (_, i) => ({ Id: 'x' + i, Name: 'E' + i, FullyQualifiedName: 'E' + i, AccountType: 'Expense' }));
  const c = await connect({ accts: [...many, ...accounts] });
  assert.equal(count(c, '/query'), 2);
  assert.equal(c.data.tx.length, 2);
});

test('callback retries with fewer columns when the list is rejected', async () => {
  const c = await connect({ gl: (u) => (u.includes('is_cleared') ? json({}, 400) : json(ledger(numbered))) });
  assert.equal(count(c, 'GeneralLedger'), 2);
  assert.equal(count(c, 'TransactionList'), 0);
  assert.equal(c.data.tx.length, 2);
});

test('callback falls back to Transaction List when the General Ledger fails, is empty, or is unreadable', async () => {
  for (const gl of [() => json({}, 500), () => json({}, 400), () => json(ledger()), () => new Response('not json: Vendor B'), () => { throw new Error('network'); }]) {
    const c = await connect({ gl });
    assert.deepEqual(c.data.tx.map((t) => t.amt), [-7]);
    assert.equal(count(c, '/tokens/revoke'), 1);
    assert.ok(!c.log.includes('Vendor B'));
  }
});

test('callback says empty, failed, or empty with no bank accounts, and always disconnects', async () => {
  const empty = () => json(ledger());
  const a = await connect({ gl: empty, tl: empty });
  const b = await connect({ gl: () => json({}, 500), tl: () => json({}, 500) });
  const n = await connect({ accts: accounts.filter((x) => x.AccountType === 'Expense') });
  assert.match(a.to, /qbo_error=empty/); assert.match(b.to, /qbo_error=failed/); assert.match(n.to, /qbo_error=empty/);
  assert.equal(count(n, '/reports/'), 0, 'an unfiltered report must never be requested');
  for (const c of [a, b, n]) assert.equal(count(c, '/tokens/revoke'), 1);
});

test('the log has columns and counts, and no customer data or tokens', async () => {
  const c = await connect({ gl: () => json(ledger(numbered, card)) });
  const entry = JSON.parse(c.log.match(/QuickBooks report: (.*)/)[1]);
  assert.equal(entry.report, 'GeneralLedger');
  assert.deepEqual(entry.columns[0], { name: 'date', colType: 'tx_date' });
  assert.deepEqual([entry.totalRows, entry.kept, entry.bankAndCardAccounts], [8, 4, 5]);
  assert.deepEqual(entry.dropped, dropped({ beginningBalance: 2, summary: 2 }));
  for (const secret of ['Customer A', 'Vendor B', 'Fuel', 'Chase', 'Visa', '500', '15.49', 'Example Co', 'SECRET']) assert.ok(!c.log.includes(secret), secret);
});

test('a refused disconnect is logged and does not lose the report', async () => {
  const c = await connect({ revoke: 400 });
  assert.match(c.log, /revoke failed 400 intuit_tid: tid-9/);
  assert.equal(c.data.tx.length, 2);
});

/* ---------- the page ---------- */
test('the page discards a stale result when QuickBooks returns an error', async () => {
  const html = await readFile(new URL('../site/health-check/index.html', import.meta.url), 'utf8');
  const code = html.match(/\(function\(\)\{var err=P\.get\('qbo_error'\)[\s\S]*?\}\)\(\);/)[0];
  const run = (error) => {
    const out = { store: { hc_qbo_result: JSON.stringify({ tx: [{}] }) } };
    vm.runInNewContext(code, {
      P: new URLSearchParams(error ? 'qbo_error=' + error : ''), location: { hash: '', pathname: '/health-check/' }, history: { replaceState() {} }, console,
      ss: (k, v) => { if (v === undefined) return out.store[k] ?? null; delete out.store[k]; return null; },
      openQbo: () => { out.opened = true; }, t: (k) => k, show: (v) => { out.view = v; }, showErr: (_, m) => { out.msg = m; },
    });
    return out;
  };
  assert.deepEqual(run('empty'), { store: {}, view: 'v-upload', msg: 'qboEmpty' });
  assert.deepEqual(run(''), { store: {}, opened: true });
});
