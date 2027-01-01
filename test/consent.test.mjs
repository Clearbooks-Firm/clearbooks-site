// Google Analytics and the Meta Pixel: nothing before Allow, names only, live site only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const code = read('consent.js');
const TEST_ID = 'G-TEST000000';

// Runs consent.js in a small pretend page. No network: script tags are only recorded.
function page({ choice = null, host = 'clearbooksfirm.com', url = `https://${host}/`, referrer = '', id = TEST_ID, cookie = '' } = {}) {
  const store = new Map(choice ? [['cb_consent', choice]] : []), scripts = [], byId = {}, clicks = [], cookies = [];
  let reloads = 0;
  const el = (tag) => ({ tag, kids: [], on: {}, setAttribute() {}, addEventListener(t, f) { this.on[t] = f; },
    appendChild(k) { k.parentNode = this; this.kids.push(k); if (k.id) byId[k.id] = k; if (k.tag === 'script') scripts.push(k.src); return k; },
    insertBefore(k) { scripts.push(k.src); }, removeChild(k) { delete byId[k.id]; } });
  const first = el('script'); first.parentNode = el('head');
  const document = { documentElement: { lang: 'en' }, head: el('head'), body: el('body'), referrer,
    createElement: el, createTextNode: (t) => ({ text: t }), getElementById: (i) => byId[i] || null, getElementsByTagName: () => [first],
    addEventListener: (t, f) => clicks.push(f), get cookie() { return cookie; }, set cookie(v) { cookies.push(v); } };
  const ctx = { document, URL, URLSearchParams, setTimeout: () => 0,
    location: { hostname: host, href: url, reload() { reloads++; } },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } };
  ctx.window = ctx;
  vm.runInNewContext(code.replace(/var GA = '[^']*'/, `var GA = '${id}'`), ctx);
  const button = (c) => byId['cb-consent'].kids[1].kids.find((b) => b.className === c).on.click();
  return { ctx, scripts, cookies, store, banner: () => !!byId['cb-consent'], note: () => byId['cb-test-note']?.textContent,
    allow: () => button('cb-allow'), decline: () => button('cb-decline'), reloads: () => reloads,
    tap: (href) => clicks.forEach((f) => f({ target: { closest: (s) => (s.includes('tel:') ? { getAttribute: () => href } : null) }, preventDefault() {} })),
    google: () => scripts.some((s) => s.includes('googletagmanager')), meta: () => scripts.some((s) => s.includes('facebook')),
    sent: () => Array.from(ctx.dataLayer || []).map((a) => JSON.parse(JSON.stringify([...a]))) };
}
const events = (p) => p.sent().filter((a) => a[0] === 'event');

test('nothing loads or is counted before a visitor clicks Allow, or after Decline', () => {
  const p = page();
  assert.ok(p.banner());
  p.ctx.cbTrack('phone_tap');
  assert.deepEqual([p.scripts, p.sent()], [[], []]);
  p.decline(); p.ctx.cbTrack('phone_tap');
  assert.deepEqual([p.scripts, p.sent(), p.banner()], [[], [], false]);
  const q = page({ choice: 'denied' });
  assert.deepEqual([q.scripts, q.banner()], [[], false]);
});

test('Allow loads both, and each action is sent once by name only', () => {
  const p = page();
  p.allow();
  assert.ok(p.google() && p.meta());
  p.ctx.cbTrack('consultation_booked', { email: 'someone@example.com' });
  p.ctx.cbTrack('something_else');
  p.tap('tel:+19415649068'); p.tap('mailto:alex@clearbooksfirm.com');
  assert.deepEqual(events(p), [['event', 'consultation_booked'], ['event', 'phone_tap'], ['event', 'email_tap']]);
});

test('visitors who allowed only Meta before are asked again before Google loads', () => {
  const p = page({ choice: 'granted' });
  assert.ok(p.banner() && p.meta() && !p.google());
  p.allow();
  assert.ok(p.google());
  assert.equal(p.scripts.filter((s) => s.includes('facebook')).length, 1);
});

test('page addresses are stripped before they reach Google', () => {
  const p = page({ choice: 'granted2', url: 'https://clearbooksfirm.com/health-check/?qbo=1&email=a@b.co&utm_source=fb#report',
    referrer: 'https://clearbooksfirm.com/api/qbo/callback?code=SECRET&realmId=123' });
  // Google ignores settings passed with "config", so they must be "set" before anything else
  const [consent, set, js, config, ...rest] = p.sent();
  assert.deepEqual(consent, ['consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' }]);
  assert.deepEqual(set, ['set', { page_location: 'https://clearbooksfirm.com/health-check/?utm_source=fb',
    page_referrer: 'https://clearbooksfirm.com/api/qbo/callback', allow_google_signals: false, allow_ad_personalization_signals: false }]);
  assert.equal(js[0], 'js');
  assert.deepEqual(config, ['config', TEST_ID]);
  assert.equal(rest.length, 0);
});

test('previews show a test note and never load Google Analytics; no ID means off', () => {
  const p = page({ choice: 'granted2', host: 'deploy-preview-1--clearbooksfirm.netlify.app' });
  p.ctx.cbTrack('contact_message_sent');
  assert.ok(!p.google());
  assert.equal(p.note(), 'Test mode: would count "Contact message sent"');
  const q = page({ choice: 'granted2', id: '' });
  q.ctx.cbTrack('phone_tap');
  assert.ok(!q.google() && !q.note());
});

test('changing an earlier Allow to Decline clears the Google cookies and reloads', () => {
  const q = page({ choice: 'granted', cookie: '_ga=1; other=2; _ga_TEST=3' });
  q.decline();
  assert.equal(q.store.get('cb_consent'), 'denied');
  assert.equal(q.reloads(), 1);
  assert.deepEqual([...new Set(q.cookies.map((c) => c.split('=')[0]))], ['_ga', '_ga_TEST']);
});

test('each counted action is wired to its success point, and the policy names Google Analytics', () => {
  assert.match(code, /var GA = 'G-4Z47ZCP706';/);
  assert.match(read('assets/site.js'), /if \(!r\.ok\) throw[\s\S]{0,120}cbTrack\('contact_message_sent'\)/);
  assert.match(read('assets/book.js'), /r\.s === 200 && d\.ok[\s\S]{0,400}cbTrack\('consultation_booked'\)/);
  assert.match(read('health-check/index.html'), /cbTrack\('health_check_finished'\)/);
  assert.match(read('health-check/index.html'), /d\.ok\)throw[\s\S]{0,120}trackReport\(/);
  assert.match(read('privacy/index.html'), /Site measurement \(Google Analytics\)/);
});
