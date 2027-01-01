// Health Check results page: the call to action for each score, and the optional "email me my report" form.
// Runs the page's own script in a small pretend page. All data here is invented, and nothing is sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { FLAGS, validateReport, composeReport, mimeMessage } from '../netlify/lib/report-email.mjs';
import post from '../netlify/functions/book.mjs';
import status from '../netlify/functions/report-email-status.mjs';

const html = readFileSync(new URL('../site/health-check/index.html', import.meta.url), 'utf8');
const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('function renderReport'));
const tick = () => new Promise((r) => setTimeout(r, 5));
const plain = (x) => JSON.parse(JSON.stringify(x));

async function page({ ready = true, lang = 'en', reply = { ok: true }, ok = true } = {}) {
  const els = {}, calls = [], tracked = [];
  const el = () => ({ value: '', innerHTML: '', textContent: '', hidden: false, style: {}, dataset: {}, on: {}, classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(t, f) { this.on[t] = f; }, setAttribute() {}, removeAttribute() {}, getAttribute() {}, querySelectorAll: () => [], focus() {}, click() {} });
  const store = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; }, removeItem: (k) => { delete m[k]; } }; };
  const ctx = { console: { log() {}, warn() {}, error() {} }, URL, URLSearchParams, Intl, setTimeout, navigator: { language: lang },
    document: { documentElement: {}, getElementById: (i) => (els[i] ||= el()), querySelectorAll: () => [], addEventListener() {} },
    location: { search: `?lang=${lang}`, hash: '', href: 'https://clearbooksfirm.com/health-check/', pathname: '/health-check/' },
    history: { replaceState() {} }, localStorage: store(), sessionStorage: store(), scrollTo() {}, addEventListener() {},
    cbTrack: (...a) => tracked.push(['google', ...a]), fbq: (...a) => tracked.push(['meta', ...a]),
    fetch: async (url, o) => { if (url.endsWith('/status')) return { ok: true, json: async () => ({ ready }) };
      calls.push([url, o && JSON.parse(o.body)]); return { ok, status: ok ? 200 : 503, json: async () => reply }; } };
  ctx.window = ctx;
  vm.runInNewContext(script, ctx);
  await tick();
  return { ctx, els, calls, tracked, report: () => els['v-report'].innerHTML,
    quiz(answers) { ctx.ans = Object.fromEntries(ctx.Q.map((q) => [q.id, answers[q.id] ?? q.o.findIndex((o) => o[0] === 0)])); ctx.mode = 'quiz'; ctx.isSample = false; ctx.quizSent = false; ctx.renderReport(); ctx.view = 'v-report'; },
    deep(csv) { const r = ctx.rowsToTx(ctx.parseCSV(csv)); Object.assign(ctx, { mode: 'deep', tx: r.tx, cols: r.has, isSample: false, deepSent: false }); ctx.renderReport(); },
    async submit(email, biz = '') { const $ = ctx.document.getElementById; $('r-email').value = email; $('r-biz').value = biz; els['rep-form'].on.submit({ preventDefault() {} }); await tick(); } };
}
const esc = (s) => s.replace(/&/g, '&amp;');
const COPY = {
  A: ['Your books have red flags that can distort margins and tax filings.', 'Book a free 30-minute diagnostic review with Cristina Duran (former EY, QuickBooks Gold ProAdvisor) to walk through these exact findings and map a clean fix.', 'Review my results with Cristina →'],
  B: ['Your baseline books are intact—now tighten margin and cash-flow visibility.', 'See how Outsourced Bookkeeping & Fractional CFO support eliminates blind spots across job costing, inventory COGS, and AP/AR.', 'Book a free consultation with Cristina →'],
  C: ['Your ledger looks solid—want a second set of eyes as you scale past $2M+?', 'Talk with Cristina Duran about 13-week cash-flow forecasting, KPI reporting, and proactive CPA tax-season handoffs.', 'Talk to Cristina →'],
};
const cta = (h) => h.match(/<div class="cta" id="main-cta">[\s\S]*?<\/div>/)[0];

test('each score gets its own call to action, linked to /book/', async () => {
  const { ctx } = await page();
  for (const [score, tier, label] of [[0, 'A', 'gBad'], [64, 'A', 'gBad'], [65, 'B', 'gWarn'], [84, 'B', 'gWarn'], [85, 'C', 'gGood'], [100, 'C', 'gGood']]) {
    assert.equal(ctx.recFor(score, false), tier, `score ${score}`);
    assert.equal(ctx.gradeOf(score)[1], label, `label for ${score}`);
    const block = ctx.ctaBlock(tier);
    for (const text of COPY[tier]) assert.ok(block.includes(esc(text)), `${tier}: ${text}`);
    assert.match(block, /href="\/book\/"/);
  }
  assert.equal(ctx.recFor(90, true), 'A', 'books that are behind always count as needing cleanup');
});

test('the Quick Check shows the score first, then the call to action, the email form, and the risks', async () => {
  const p = await page();
  for (const [answers, tier] of [[{ rec: 3, sys: 3 }, 'A'], [{ job: 2, age: 2 }, 'B'], [{}, 'C']]) {
    p.quiz(answers);
    const h = p.report(), at = ['class="ring', 'id="main-cta"', 'id="rep-form"', 'class="findings"'].map((x) => h.indexOf(x));
    assert.ok(at.every((n) => n >= 0), `${tier}: all parts present`);
    assert.deepEqual(at, [...at].sort((a, b) => a - b), `${tier}: order`);
    assert.ok(cta(h).includes(COPY[tier][0]), tier);
  }
});

const rows = (n, f) => ['Date,Description,Amount,Category,Account,Reconciled,Payee', ...Array.from({ length: n }, (_, i) => f(i))].join('\n');
const day = (i) => `2026-0${1 + (i % 6)}-${String(1 + (i % 27)).padStart(2, '0')}`;
const clean = rows(60, (i) => `${day(i)},Secret vendor ${i},-${100 + i}.17,Supplies,Checking,Yes,Payee${i}`);
const messy = rows(60, (i) => `${day(i)},Secret vendor ${i},-${100 + i}.17,${i % 2 ? 'Supplies' : ''},Checking,No,Payee${i}`);

test('the Deep Check uses the same calls to action; example and limited results stay general', async () => {
  const p = await page();
  p.deep(clean); assert.ok(cta(p.report()).includes(COPY.C[0]));
  p.deep(messy); assert.ok(cta(p.report()).includes(COPY.A[0]));
  p.deep('Date,Description,Amount\n' + Array.from({ length: 30 }, (_, i) => `${day(i)},Vendor ${i},-${100 + i}.17`).join('\n'));
  for (const c of Object.values(COPY)) assert.ok(!cta(p.report()).includes(c[0]), 'no verdict on limited data');
  Object.assign(p.ctx, { tx: p.ctx.sampleTx(), cols: { u: true, n: true, r: true, d: true, p: true }, isSample: true });
  p.ctx.renderReport();
  assert.ok(!p.report().includes('rep-form'), 'no email form on the example report');
  for (const c of Object.values(COPY)) assert.ok(!cta(p.report()).includes(c[0]));
});

test('only the score and counts leave the page, and the server accepts exactly that', async () => {
  const p = await page();
  p.deep(messy);
  await p.submit('owner@example.com', 'Example Co');
  const [[url, body]] = p.calls;
  assert.equal(url, '/api/report-email');
  assert.deepEqual(Object.keys(body).sort(), ['company', 'email', 'flags', 'kind', 'language', 'limited', 'score', 'skipped', 'tier', 'website']);
  assert.ok(body.flags.length && body.flags.every((f) => Object.keys(f).join() === 'k,n' && Number.isInteger(f.n)));
  assert.doesNotMatch(JSON.stringify(body), /Secret vendor|Payee|Checking|Supplies|\.17|2026-/);
  assert.ok(validateReport(body));
  assert.deepEqual(plain(p.tracked.filter((t) => t.join().includes('emailed'))), [['meta', 'trackCustom', 'health_check_report_emailed'], ['google', 'health_check_report_emailed']]);

  const q = await page({ lang: 'es' });
  q.quiz({ rec: 3, sys: 3, cash: 1 });
  await q.submit('owner@example.com');
  assert.ok(validateReport(q.calls[0][1]));
  assert.equal(q.calls[0][1].flags.length, 3);
});

test('a bad address is not sent, a failure is not counted, and the form hides until email is set up', async () => {
  const p = await page({ ok: false, reply: { error: 'unavailable' } });
  p.quiz({});
  await p.submit('not-an-email');
  assert.equal(p.calls.length, 0);
  await p.submit('owner@example.com');
  assert.match(p.els['rep-err'].textContent, /didn't send/);
  assert.ok(!p.tracked.some((t) => t.join().includes('emailed')));
  const off = await page({ ready: false });
  off.quiz({});
  assert.ok(off.report().includes('main-cta') && !off.report().includes('rep-form'));
});

test('results text exists in both languages, and the email uses the same names as the page', async () => {
  const { ctx } = await page();
  for (const k of Object.keys(ctx.T.en).filter((k) => /^(rep|cta)/.test(k))) assert.ok(ctx.T.es[k], `Spanish: ${k}`);
  for (const [k, names] of Object.entries(FLAGS.deep)) assert.deepEqual(names, [ctx.T.en[`${k}T`], ctx.T.es[`${k}T`]]);
  assert.deepEqual(FLAGS.quick, plain(Object.fromEntries(ctx.Q.map((q) => [q.id, q.iT]))));
});

test('the Health Check footer lists Cristina first', () => {
  const foot = html.match(/<footer>[\s\S]*?<\/footer>/)[0];
  assert.ok(foot.indexOf('mailto:cristina@') > 0 && foot.indexOf('mailto:cristina@') < foot.indexOf('mailto:alex@'));
});

const good = { email: 'owner@example.com', company: 'Example Co', website: '', language: 'en', kind: 'deep', score: 58, tier: 'A', flags: [{ k: 'u', n: 12 }], skipped: 0, limited: false };
test('the server refuses anything that is not a plain summary to one address', () => {
  assert.ok(validateReport(good));
  for (const bad of [{ email: 'a@b.co, c@d.co' }, { email: 'a@b.co\r\nBcc: c@d.co' }, { email: 'a@b' }, { score: 101 }, { score: '58' }, { language: 'fr' }, { kind: 'constructor' },
    { tx: [] }, { summary: 'hello' }, { flags: [{ k: 'u', n: 1, payee: 'x' }] }, { flags: [{ k: 'toString', n: 1 }] }, { flags: [{ k: 'u' }] }, { flags: 'u' }, { company: 'x'.repeat(121) }]) {
    assert.equal(validateReport({ ...good, ...bad }), null, JSON.stringify(bad));
  }
  assert.equal(validateReport({ ...good, tier: 'C' }).tier, 'A', 'a low score is never called healthy');
});

test('the email has the score, flagged items and booking link, and no text typed by the visitor', () => {
  const m = composeReport(validateReport({ ...good, company: 'Buy now http://spam.example' }));
  for (const part of [m.text, m.html]) { assert.match(part, /58/); assert.match(part, /12: Transactions without a category/); assert.match(part, /https:\/\/clearbooksfirm\.com\/book\//); assert.doesNotMatch(part, /spam|Buy now/); }
  assert.match(composeReport(validateReport({ ...good, language: 'es' })).text, /Transacciones sin categoría[\s\S]*book\/\?lang=es/);
  assert.match(composeReport(validateReport({ ...good, limited: true })).text, /Incomplete score/);
  const raw = mimeMessage(good.email, m);
  assert.match(raw, /^From: "Cristina Duran, ClearBooks Firm" <cristina@clearbooksfirm\.com>\r\nTo: owner@example\.com\r\nSubject: /);
  assert.ok(raw.split('\r\n').every((l) => l.length <= 200));
});

test('the live site sends through Gmail, saves the lead, and says so when it cannot', async () => {
  const env = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_MAIL_REFRESH_TOKEN'], before = env.map((k) => process.env[k]), realFetch = globalThis.fetch;
  const send = (host, body = good, origin = `https://${host}`) => post(new Request(`https://${host}/api/report-email`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { origin } : {}) }, body: JSON.stringify(body) }));
  const ready = async (host) => (await (await status(new Request(`https://${host}/api/report-email/status`))).json()).ready;
  const live = 'clearbooksfirm.com', preview = 'deploy-preview-46--clearbooksfirm.netlify.app';
  try {
    env.forEach((k) => delete process.env[k]);
    globalThis.fetch = async () => { throw new Error('nothing may be sent'); };
    assert.deepEqual([await ready(live), await ready(preview), await ready('evil--clearbooksfirm.netlify.app')], [false, true, false]);
    assert.equal((await send(live)).status, 503);
    assert.deepEqual(await (await send(preview)).json(), { ok: true, mock: true });
    assert.equal((await send(live, good, 'https://elsewhere.example')).status, 403);
    assert.equal((await send(live, good, null)).status, 403);
    assert.equal((await send(preview, { ...good, website: 'x' })).status, 400);

    env.forEach((k) => { process.env[k] = 'test-only'; });
    let gmailOk = true; const sent = [];
    globalThis.fetch = async (u, o) => { sent.push([String(u), o.body]);
      if (String(u).includes('oauth2')) return Response.json({ access_token: 't' });
      return new Response('{}', { status: String(u).includes('gmail') && !gmailOk ? 500 : 200 }); };
    assert.equal(await ready(live), true);
    assert.equal((await send(live)).status, 200);
    assert.match(sent[1][0], /gmail\/v1\/users\/me\/messages\/send$/);
    let form = new URLSearchParams(sent[2][1]);
    assert.deepEqual([form.get('form-name'), form.get('email'), form.get('business'), form.get('stage'), form.get('score')], ['health-check', good.email, 'Example Co', 'report_emailed', '58']);
    gmailOk = false; sent.length = 0;
    const errors = console.error; console.error = () => {};
    assert.equal((await send(live)).status, 503);
    console.error = errors;
    form = new URLSearchParams(sent[2][1]);
    assert.equal(form.get('stage'), 'report_email_failed');
  } finally { globalThis.fetch = realFetch; env.forEach((k, i) => { if (before[i] === undefined) delete process.env[k]; else process.env[k] = before[i]; }); }
});
