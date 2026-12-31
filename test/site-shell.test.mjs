// The marketing pages each carry their own copy of the header and footer.
// These checks fail if a copy drifts or a page is missing the shared pieces.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const PAGES = [
  'index.html',
  'services/monthly-bookkeeping/index.html',
  'services/cleanup-catch-up/index.html',
  'services/advanced-bookkeeping/index.html',
  'services/accounts-receivable/index.html',
  'who-we-help/index.html',
  'industries/manufacturing/index.html',
  'industries/engineering/index.html',
  'industries/construction/index.html',
  'industries/professional-services/index.html',
  'industries/retail-distribution/index.html',
  'industries/ecommerce/index.html',
  'for-cpas/index.html',
  'contact/index.html',
  'book/index.html',
  'pricing/index.html',
  'about/index.html',
  'case-studies/cash-flow-ap-turnaround/index.html',
];
const STANDALONE = ['health-check/index.html', 'privacy/index.html', 'terms/index.html'];
// The owner supplied this page's exact title and description, which run past the usual limits.
const CASE_STUDY = 'case-studies/cash-flow-ap-turnaround/index.html';
const decode = (t) => t.replace(/&amp;/g, '&').replace(/&#39;/g, "'");
const read = (p) => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const nav = (html) => html.match(/<nav>[\s\S]*?\n<\/nav>/)?.[0];
const footer = (html) => html.match(/<footer>[\s\S]*?<\/footer>/)?.[0];

test('every marketing page has the same header and footer', () => {
  const home = read('index.html');
  for (const p of PAGES) {
    const html = read(p);
    assert.ok(nav(html), `${p}: header missing`);
    assert.equal(nav(html), nav(home), `${p}: header differs from the homepage`);
    assert.equal(footer(html), footer(home), `${p}: footer differs from the homepage`);
  }
});

test('every marketing page loads the shared files, consent, and has its own title and one h1', () => {
  const titles = new Set();
  for (const p of PAGES) {
    const html = read(p);
    assert.match(html, /<link rel="stylesheet" href="\/assets\/site\.css">/, `${p}: stylesheet`);
    assert.match(html, /<script src="\/assets\/site\.js"><\/script>/, `${p}: site.js`);
    assert.match(html, /<script src="\/consent\.js" defer><\/script>/, `${p}: consent banner`);
    assert.match(html, /<link rel="canonical" href="https:\/\/clearbooksfirm\.com\//, `${p}: canonical`);
    assert.doesNotMatch(html, /fbq\('init'/, `${p}: Meta Pixel must only load through consent.js`);
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, `${p}: exactly one h1`);
    const title = html.match(/<title>(.*?)<\/title>/)[1];
    assert.ok(!titles.has(title), `${p}: duplicate title`);
    titles.add(title);
  }
});

test('internal links point to pages that exist', () => {
  for (const p of PAGES) {
    for (const [, href] of read(p).matchAll(/href="(\/[^"#?]*)/g)) {
      if (/\.(css|js|png|jpg|xml|txt)$/.test(href)) continue;
      const file = href.endsWith('/') ? `${href}index.html` : href;
      assert.ok(existsSync(new URL(`../site${file}`, import.meta.url)), `${p}: broken link ${href}`);
    }
  }
});

test('no confidential client fees on any page', () => {
  for (const p of [...PAGES, ...STANDALONE, '404.html']) {
    assert.doesNotMatch(read(p), /\$1,000|\$1,500|\$2,750|\$3,000|\$3,500/, `${p}: internal pricing figure published`);
  }
});

test('in-page and cross-page anchors (#...) point to an id that exists', () => {
  for (const p of PAGES) {
    const html = read(p);
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) {
      assert.match(html, new RegExp(`id="${id}"`), `${p}: #${id} has no target`);
    }
    for (const [, path, id] of html.matchAll(/href="(\/[a-z\-/]*)#([^"]+)"/g)) {
      const target = read(path === '/' ? 'index.html' : `${path.slice(1)}index.html`);
      assert.match(target, new RegExp(`id="${id}"`), `${p}: ${path}#${id} has no target`);
    }
  }
});

test('the 404 page uses the shared header and footer and stays out of search', () => {
  const html = read('404.html');
  assert.equal(nav(html), nav(read('index.html')));
  assert.equal(footer(html), footer(read('index.html')));
  assert.match(html, /name="robots" content="noindex"/);
});

test('every page has share tags, a title of 60 characters or less, and valid structured data', () => {
  for (const p of [...PAGES, ...STANDALONE]) {
    const html = read(p);
    for (const tag of ['og:title', 'og:description', 'og:url']) assert.match(html, new RegExp(`property="${tag}" content="[^"]+"`), `${p}: ${tag}`);
    assert.match(html, /rel="canonical"/, `${p}: canonical`);
    assert.match(html, /property="og:image" content="https:\/\/clearbooksfirm\.com\/share\.png"/, `${p}: share image`);
    assert.match(html, /name="twitter:card" content="summary_large_image"/, `${p}: twitter card`);
    const title = decode(html.match(/<title>(.*?)<\/title>/)[1]);
    assert.ok(title.length <= (p === CASE_STUDY ? 75 : 60), `${p}: title is ${title.length} characters`);
    const desc = decode(html.match(/name="description" content="([^"]*)"/)[1]);
    assert.ok(desc.length >= 120 && desc.length <= (p === CASE_STUDY ? 170 : 160), `${p}: description is ${desc.length} characters`);
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    if (/^(services|industries)\//.test(p)) assert.ok(blocks.some((b) => b['@type'] === 'Service'), `${p}: Service schema`);
  }
});

test('the service is called "Fractional CFO" everywhere, never by its old names', () => {
  const root = new URL('../site/', import.meta.url);
  for (const f of readdirSync(root, { recursive: true })) {
    if (!/\.(html|js)$/.test(f)) continue;
    assert.doesNotMatch(readFileSync(new URL(f, root), 'utf8'), /partial[ -]cfo|cfo parcial|advanced (bookkeeping|support)|advanced (&amp;|&) /i, f);
  }
  assert.match(nav(read('index.html')), /Outsourced Bookkeeping &amp; Fractional CFO/);
  assert.match(footer(read('index.html')), /Outsourced Bookkeeping &amp; Fractional CFO/);
});

test('industry pages share one structure, target $2M+ companies, and their FAQ data matches the page', () => {
  const plain = (t) => decode(t.replace(/<[^>]+>/g, ''));
  const outline = (html) => [...html.matchAll(/<section id="([^"]+)"/g)].map((m) => m[1]);
  const base = outline(read('industries/manufacturing/index.html'));
  for (const p of PAGES.filter((f) => f.startsWith('industries/'))) {
    const html = read(p);
    assert.deepEqual(outline(html), base, `${p}: sections`);
    assert.match(html, /name="description" content="[^"]*\$2M\+/, `${p}: $2M+`);
    assert.equal((html.match(/class="process-num"/g) || []).length, 4, `${p}: monthly close steps`);
    const seen = [...html.matchAll(/<summary>(.*?)<\/summary>\s*<p>(.*?)<\/p>/g)].map((m) => [plain(m[1]), plain(m[2])]);
    const data = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).find((b) => b['@type'] === 'FAQPage');
    assert.equal(seen.length, 5, `${p}: questions`);
    assert.deepEqual(data.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]), seen, `${p}: FAQ data`);
    assert.doesNotMatch(html, /consultation with (Cristina|Alex)/, `${p}: consultation host`);
  }
});

test('every page carries the same business details, and the footer names the headquarters', () => {
  const details = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).filter((b) => b['@type'] === 'AccountingService');
  const [home] = details(read('index.html'));
  assert.equal(home.address.addressLocality, 'Port Charlotte');
  assert.equal(home.areaServed, 'US');
  assert.deepEqual(home.knowsLanguage, ['English', 'Spanish']);
  assert.equal(home.founder.name, 'Cristina Duran');
  assert.doesNotMatch(JSON.stringify(home), /CPA/, 'no CPA claim without saying it is Venezuelan');
  for (const p of [...PAGES, ...STANDALONE, '404.html']) {
    const html = read(p);
    assert.deepEqual(details(html.slice(0, html.indexOf('</head>'))), [home], `${p}: business details`);
    assert.match(html.match(/<footer>[\s\S]*?<\/footer>/)[0], /Port Charlotte, Florida/, `${p}: footer location`);
  }
});

test('the footer and contact page list both owners\' emails', () => {
  for (const p of PAGES) {
    const foot = read(p).match(/<footer>[\s\S]*<\/footer>/)[0];
    for (const who of ['alex', 'cristina']) assert.ok(foot.includes(`href="mailto:${who}@clearbooksfirm.com"`), `${p}: ${who}`);
  }
  const card = read('contact/index.html').match(/<h2>Call or email<\/h2>[\s\S]*?<\/div>/)[0];
  assert.match(card, /mailto:alex@/); assert.match(card, /mailto:cristina@/);
});

test('1099 wording says we prepare records and the CPA files', () => {
  for (const p of ['index.html', 'services/advanced-bookkeeping/index.html', 'services/cleanup-catch-up/index.html', 'services/monthly-bookkeeping/index.html', 'for-cpas/index.html']) {
    const html = read(p);
    assert.match(html, /flag missing W-9s/, p);
    assert.match(html, /(CPA files the forms|CPA e-files|CPA can review and e-file|you e-file)/, p);
    assert.doesNotMatch(html, /\bwe (can )?(e-?)?file (your |the )?(1099|forms)/i, p);
  }
});

test('the sitemap lists every page', () => {
  const xml = read('sitemap.xml');
  const listed = [...xml.matchAll(/<loc>https:\/\/clearbooksfirm\.com\/(.*?)<\/loc>/g)].map((m) => `${m[1]}index.html`).sort();
  assert.deepEqual(listed, [...PAGES, ...STANDALONE].sort());
});

test('Netlify can find every form, with the fields each one sends', () => {
  const hc = read('health-check/index.html');
  assert.match(hc, /<form name="health-check" method="POST" data-netlify="true"/);
  for (const f of ['name', 'email', 'phone', 'business', 'business_type', 'language', 'stage', 'score', 'grade', 'summary', 'cleanup_estimate_hours', 'page']) {
    assert.match(hc, new RegExp(`name="${f}"`), `health-check form: ${f}`);
  }
  assert.match(read('contact/index.html'), /name="contact" method="POST" data-netlify="true"/);
  const bk = read('book/index.html'), fn = readFileSync(new URL('../netlify/functions/book.mjs', import.meta.url), 'utf8');
  const form = bk.match(/<form name="consultation-booking" method="POST" data-netlify="true" hidden>[\s\S]*?<\/form>/)[0];
  for (const [, f] of form.matchAll(/name="([a-z_]+)">/g)) assert.match(fn, new RegExp(`\\b${f}:`), `consultation-booking form: ${f}`);
});

test('the old scheduling service is gone from the whole repository', () => {
  const old = new RegExp('koal' + 'endar|koa' + '-pop', 'i'), root = new URL('../', import.meta.url);
  for (const f of readdirSync(root, { recursive: true })) {
    if (/^(\.git|node_modules)(\/|$)/.test(f) || !/\.(html|css|m?js|md|toml|xml|txt)$/.test(f)) continue;
    assert.doesNotMatch(readFileSync(new URL(f, root), 'utf8'), old, f);
  }
});

test('the booking page has every English text in Spanish', () => {
  const js = readFileSync(new URL('../site/assets/book.js', import.meta.url), 'utf8');
  const T = Function(`return ${js.match(/var T = (\{[\s\S]*?\n  \});/)[1]}`)();
  assert.deepEqual(Object.keys(T.en).sort(), Object.keys(T.es).sort());
  for (const [, k] of read('book/index.html').matchAll(/data-t="([^"]+)"/g)) assert.ok(T.en[k], k);
});

test('the questions Google reads match the questions on the page', () => {
  const text = (h) => decode(h.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
  for (const p of PAGES) {
    const html = read(p);
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    const faq = blocks.find((b) => b['@type'] === 'FAQPage');
    const shown = [...html.matchAll(/<summary>(.*?)<\/summary>\s*<p>([\s\S]*?)<\/p>/g)].map((m) => [text(m[1]), text(m[2])]);
    if (/^(services|industries)\//.test(p) || p === 'index.html') assert.ok(faq, `${p}: FAQPage schema`);
    if (faq) assert.deepEqual(faq.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]), shown, `${p}: FAQ differs`);
    if (!p.startsWith('industries/')) continue;
    assert.ok(shown.length >= 4, `${p}: at least 4 questions`);
    assert.ok(blocks.some((b) => b['@type'] === 'BreadcrumbList'), `${p}: BreadcrumbList schema`);
    for (const id of ['in-depth', 'monthly-close', 'reports', 'faq']) assert.match(html, new RegExp(`id="${id}"`), `${p}: #${id}`);
    for (const l of ['/book/', '/health-check/', '/services/']) assert.ok(html.match(/<main[\s\S]*<\/main>/)[0].includes(`href="${l}`), `${p}: link to ${l}`);
  }
});

test('receivables pages use careful wording', () => {
  const words = new RegExp('coll' + 'ections|coll' + 'ector|debt', 'i');
  // Exact case study wording supplied by the owner: the client quote, one result line, and the page description.
  const supplied = ['Having Cristina take over collections and cash management', '100% relieved of daily collections &amp; vendor calls', 'accelerate overdue AR collections, and relieve'];
  for (const p of PAGES) assert.doesNotMatch(supplied.reduce((h, t) => h.replaceAll(t, ''), read(p)), words, p);
  assert.doesNotMatch(read('services/accounts-receivable/index.html'), /Creek|Chameleon|Dreamshyre|JSN|FC Way/);
});

test('the Health Check start page has real text without JavaScript, matching the script', () => {
  const html = read('health-check/index.html');
  const a = html.indexOf('var T={'), e = html.indexOf('\n', html.lastIndexOf('\nObject.assign(T.') + 1);
  const en = Function(`${html.slice(a, e)};return T.en`)();
  const start = html.match(/id="v-home">[\s\S]*?<\/section>/)[0];
  const shown = [...start.matchAll(/data-i="([A-Za-z0-9]+)"[^>]*>([^<]*)</g)];
  assert.ok(shown.length > 10);
  for (const [, k, v] of shown) assert.equal(decode(v), en[k], k);
});

test('the homepage keeps its Google Search Console tag', () => {
  assert.match(read('index.html'), /<meta name="google-site-verification" content="-Q7Bay5kNnL0NL4ENfGSwJUOwSvM18hKJwsB9l5y5QA">/);
});

test('the booking page HTML carries no calendar status, error or test wording', () => {
  const html = read('book/index.html'), js = read('assets/book.js');
  const steps = [...html.matchAll(/<template data-view="(\w+)">[\s\S]*?<\/template>/g)];
  assert.deepEqual(steps.map((m) => m[1]), ['time', 'details', 'done', 'fail']);
  const page = html.replace(/<template[\s\S]*?<\/template>/g, '');
  assert.doesNotMatch(page, /data-t="(failT|failB|done|meetLater|loading|none|mock)"/);
  for (const text of [html, js]) assert.doesNotMatch(text, /no open times|test mode|pretend calendar|no hay horarios|modo de prueba|calendario ficticio/i);
});
