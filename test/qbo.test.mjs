// Run with: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { period, toTransactions, mapColumns } from '../netlify/lib/qbo.mjs';

const col = (title, key) => ({ ColTitle: title, ColType: 'String', MetaData: [{ Name: 'ColKey', Value: key }] });
const row = (...v) => ({ type: 'Data', ColData: v.map((value) => ({ value })) });
const report = {
  Columns: { Column: [col('Date', 'tx_date'), col('Transaction Type', 'txn_type'), col('Num', 'doc_num'), col('Name', 'name'),
    col('Memo/Description', 'memo'), col('Account', 'account_name'), col('Split', 'other_account'), col('Amount', 'subt_nat_amount'), col('Clr', 'is_cleared')] },
  Rows: { Row: [
    row('2026-09-03', 'Expense', '', 'Shell', 'SHELL OIL', 'Checking', 'Fuel', '-40.00', 'R'),
    { type: 'Section', Rows: { Row: [row('2026-09-04', 'Expense', '', '', 'NETFLIX', 'Visa', 'Uncategorized Expense', '-15.49', '')] }, Summary: { ColData: [] } },
    row('2026-09-04', 'Expense', '', 'Shell', 'SHELL OIL', 'Fuel', 'Checking', '40.00', ''),       // the category side: must be skipped
    row('2026-09-05', 'Deposit', '', '', 'Customer payment', 'Checking', 'Sales', '500.00', 'C'),
    row('2026-09-06', 'Transfer', '', '', '', 'Savings:Reserve', 'Checking', '100.00', 'R'),
  ] },
};
const accounts = [
  { Name: 'Checking', FullyQualifiedName: 'Checking', AccountType: 'Bank' },
  { Name: 'Visa', FullyQualifiedName: 'Visa', AccountType: 'Credit Card' },
  { Name: 'Reserve', FullyQualifiedName: 'Savings:Reserve', AccountType: 'Bank' },
  { Name: 'Fuel', FullyQualifiedName: 'Fuel', AccountType: 'Expense' },
];

test('period is the 12 complete months before the current one', () => {
  assert.deepEqual(period(new Date(Date.UTC(2026, 9, 8))), { start: '2025-10-01', end: '2026-09-30' });
  assert.deepEqual(period(new Date(Date.UTC(2026, 0, 15))), { start: '2025-01-01', end: '2025-12-31' });
});

test('keeps bank and card rows only, including nested and sub-accounts', () => {
  const { tx, has } = toTransactions(report, accounts);
  assert.equal(tx.length, 4);
  assert.deepEqual(tx.map((x) => x.acct), ['Checking', 'Visa', 'Checking', 'Savings:Reserve']);
  assert.deepEqual(has, { u: true, n: true, r: true, d: true, p: true });
});

test('reads category, payee and reconciled status correctly', () => {
  const { tx } = toTransactions(report, accounts);
  assert.equal(tx[0].rec, true);            // R
  assert.equal(tx[2].rec, false);           // C is cleared, not reconciled
  assert.equal(tx[1].cat, 'Uncategorized Expense');
  assert.equal(tx[1].payee, '');            // expense with no name is a missing payee
  assert.equal(tx[2].payee, '-');           // a deposit with no name is not flagged
  assert.equal(tx[1].amt, -15.49);
});

test('falls back to titles when Intuit sends no column keys, and reports a missing Clr column', () => {
  const plain = { Columns: { Column: ['Date', 'Transaction Type', 'Num', 'Posting', 'Name', 'Memo/Description', 'Account', 'Split', 'Amount'].map((t) => ({ ColTitle: t })) },
    Rows: { Row: [row('2026-09-03', 'Expense', '', 'Yes', 'Shell', 'SHELL', 'Checking', 'Fuel', '-40.00')] } };
  const ix = mapColumns(plain);
  assert.equal(ix.amount, 8);
  const { tx, has } = toTransactions(plain, accounts);
  assert.equal(tx.length, 1);
  assert.equal(has.r, false);
});
