import test from 'node:test';
import assert from 'node:assert/strict';

process.env.QBO_CLIENT_ID = 'id'; process.env.QBO_CLIENT_SECRET = 'secret';
const { default: callback } = await import('../netlify/functions/qbo-callback.mjs');
const { default: start } = await import('../netlify/functions/qbo-start.mjs');

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
const report = { Columns: { Column: [{ ColTitle: 'Date', MetaData: [{ Name: 'ColKey', Value: 'tx_date' }] }, { ColTitle: 'Account', MetaData: [{ Name: 'ColKey', Value: 'account_name' }] }, { ColTitle: 'Amount', MetaData: [{ Name: 'ColKey', Value: 'subt_nat_amount' }] }, { ColTitle: 'Memo', MetaData: [{ Name: 'ColKey', Value: 'memo' }] }] },
  Rows: { Row: [{ type: 'Data', ColData: [{ value: '2026-09-03' }, { value: 'Checking' }, { value: '-9.00' }, { value: '</script><b>x' }] }] } };

function mockFetch(calls, opts = {}) {
  globalThis.fetch = async (url, init = {}) => {
    url = String(url); calls.push(url);
    if (url.includes('/tokens/bearer')) return opts.tokenFail ? json({}, 400) : json({ access_token: 'AT', refresh_token: 'RT' });
    if (url.includes('/tokens/revoke')) { assert.match(init.body, /RT/); return json({}); }
    if (url.includes('/query')) return json({ QueryResponse: { Account: [{ Name: 'Checking', FullyQualifiedName: 'Checking', AccountType: 'Bank' }] } });
    if (url.includes('/companyinfo/')) return json({ CompanyInfo: { CompanyName: 'Sandbox Co' } });
    if (url.includes('/reports/TransactionList')) return url.includes('columns=') && opts.columnsRejected ? json({}, 400) : json(report);
    throw new Error('unexpected ' + url);
  };
}
const req = (qs, cookie = 'qbo_state=abc') => new Request('https://clearbooksfirm.com/api/qbo/callback?' + qs, { headers: { cookie } });

test('start sends the visitor to Intuit with a state cookie', async () => {
  const r = await start(new Request('https://clearbooksfirm.com/api/qbo/start'));
  const loc = new URL(r.headers.get('location'));
  assert.equal(loc.host, 'appcenter.intuit.com');
  assert.equal(loc.searchParams.get('redirect_uri'), 'https://clearbooksfirm.com/api/qbo/callback');
  assert.equal(loc.searchParams.get('scope'), 'com.intuit.quickbooks.accounting');
  assert.match(r.headers.get('set-cookie'), new RegExp('qbo_state=' + loc.searchParams.get('state')));
});

test('happy path: reads once, disconnects, hands data to the page safely', async () => {
  const calls = []; mockFetch(calls);
  const r = await callback(req('code=C&realmId=123&state=abc'));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('referrer-policy'), 'no-referrer', 'the address with the code and company ID must not reach the next page');
  const html = await r.text();
  assert.ok(html.includes('"company":"Sandbox Co"'));
  assert.ok(!html.includes('</script><b>'), 'transaction text must not be able to break out of the script');
  assert.ok(calls.some((u) => u.includes('sandbox-quickbooks.api.intuit.com/v3/company/123/reports/TransactionList')));
  assert.ok(calls.some((u) => u.includes('/tokens/revoke')));
  assert.ok(!html.includes('AT') || !/access_token/.test(html));
});

test('retries with standard columns when the custom column list is rejected', async () => {
  const calls = []; mockFetch(calls, { columnsRejected: true });
  const r = await callback(req('code=C&realmId=123&state=abc'));
  assert.equal(r.status, 200);
  assert.equal(calls.filter((u) => u.includes('TransactionList')).length, 2);
});

test('rejects a reply whose state does not match, without calling Intuit', async () => {
  const calls = []; mockFetch(calls);
  const r = await callback(req('code=C&realmId=123&state=WRONG'));
  assert.equal(r.status, 302); assert.match(r.headers.get('location'), /qbo_error=state/); assert.equal(calls.length, 0);
});

test('visitor cancels on the Intuit screen', async () => {
  const r = await callback(req('error=access_denied&state=abc'));
  assert.match(r.headers.get('location'), /qbo_error=denied/);
});

test('token exchange failure sends the visitor back with an error', async () => {
  const calls = []; mockFetch(calls, { tokenFail: true });
  const r = await callback(req('code=C&realmId=123&state=abc'));
  assert.match(r.headers.get('location'), /qbo_error=failed/);
});

test('a failed QuickBooks read is logged with Intuit\'s transaction id and reported to the visitor', async () => {
  const logged = []; const orig = console.error; console.error = (...a) => logged.push(a.join(' '));
  globalThis.fetch = async (url) => {
    url = String(url);
    if (url.includes('/tokens/bearer')) return json({ access_token: 'AT', refresh_token: 'RT' });
    if (url.includes('/tokens/revoke')) return json({});
    return new Response('{}', { status: 400, headers: { intuit_tid: 'tid-123' } });
  };
  const r = await callback(req('code=C&realmId=123&state=abc'));
  console.error = orig;
  assert.match(r.headers.get('location'), /qbo_error=failed/);
  assert.ok(logged.some((l) => l.includes('tid-123')), 'intuit_tid should be in the log');
});
