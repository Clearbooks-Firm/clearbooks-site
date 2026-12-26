// The marketing pages each carry their own copy of the header and footer.
// These checks fail if a copy drifts or a page is missing the shared pieces.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const PAGES = [
  'index.html',
  'services/monthly-bookkeeping/index.html',
  'services/cleanup-catch-up/index.html',
  'services/advanced-bookkeeping/index.html',
  'who-we-help/index.html',
  'industries/engineering/index.html',
  'industries/construction/index.html',
  'industries/professional-services/index.html',
  'industries/ecommerce/index.html',
  'pricing/index.html',
  'about/index.html',
  'contact/index.html',
  'for-cpas/index.html',
];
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
  for (const p of PAGES) {
    assert.doesNotMatch(read(p), /\$1,500|\$2,750|\$3,000|\$3,500/, `${p}: internal pricing figure published`);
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
