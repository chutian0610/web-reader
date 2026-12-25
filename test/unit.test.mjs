import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { extractWithOptions, launchChrome, withHtmlPage } from '../scripts/lib/cdp.js';
import { loadRules } from '../src/node/adapter.js';
import { repoRoot } from '../src/node/vendor.js';

const fixturesDir = path.join(repoRoot, 'test', 'fixtures');
let browser;

before(async () => {
  browser = await launchChrome({ timeoutMs: 20000 });
});

after(async () => {
  await browser?.close();
});

function extractFixture(url, html, options = {}) {
  return withHtmlPage(browser, url, html, (connection) => extractWithOptions(connection, options));
}

test('site rules are loaded and cover the vendored rule set', () => {
  const rules = loadRules();
  assert.ok(rules.rules.length >= 50, 'expected the vendored rule set to be present');
  assert.ok(rules.rules.every((rule) => rule.domains.length && rule.selector));
});

test('rule domains match exactly and by wildcard', async () => {
  const rules = {
    version: 1,
    rules: [
      { domains: ['example.com'], selector: '.a' },
      { domains: ['*.docs.example.com'], selector: '.b' }
    ]
  };
  const exact = await extractFixture(
    'https://example.com/post',
    '<html><body><div class="a">' + 'x'.repeat(400) + '</div></body></html>',
    { rules }
  );
  assert.equal(exact.rule, 'example.com');
  assert.equal(exact.mode, 'selector');

  const wildcard = await extractFixture(
    'https://team.docs.example.com/post',
    '<html><body><div class="b">' + 'x'.repeat(400) + '</div></body></html>',
    { rules }
  );
  assert.equal(wildcard.rule, '*.docs.example.com');
  assert.equal(wildcard.mode, 'selector');
});

test('a stale rule falls back to generic extraction and says so', async () => {
  const rules = { version: 1, rules: [{ domains: ['example.com'], selector: '.gone' }] };
  const html =
    '<html><head><title>T</title></head><body><article><p>' +
    'real content '.repeat(40) +
    '</p></article></body></html>';
  const result = await extractFixture('https://example.com/post', html, { rules });
  assert.equal(result.mode, 'fallback');
  assert.equal(result.rule, 'example.com');
  assert.ok(result.warnings.some((warning) => warning.includes('fell back')));
  assert.ok(result.textLength > 200);
});

test('generic extraction keeps code language, tables and images', async () => {
  const paragraph = 'intro paragraph with enough words to be selected as the article body. '.repeat(4);
  const html =
    '<html><head><title>Doc</title></head><body><article>' +
    '<p>' + paragraph + '</p>' +
    '<pre><code class="language-js">const x = 1;</code></pre>' +
    '<table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table>' +
    '<img alt="diagram" src="/i.png">' +
    '</article></body></html>';
  const result = await extractFixture('https://example.com/post', html);
  assert.match(result.markdown, /```js\nconst x = 1;\n```/);
  assert.match(result.markdown, /\| a \| b \|\n\| --- \| --- \|/);
  assert.match(result.markdown, /!\[diagram\]\(https:\/\/example\.com\/i\.png\)/);
  assert.equal(result.imageCount, 1);
  assert.ok(result.extractedAt, 'extraction timestamp is present');
});

test('relative links become absolute', async () => {
  const html =
    '<html><body><article><p>' + 'text '.repeat(60) + '</p><a href="/next">next</a></article></body></html>';
  const result = await extractFixture('https://example.com/a/b', html);
  assert.match(result.markdown, /https:\/\/example\.com\/next/);
});

test('noise stripping never removes the document shell', async () => {
  const html =
    '<html><body class="transparent-header enable-nav-button ad">\n' +
    '<article><p>' + 'body text that must survive noise stripping. '.repeat(20) + '</p></article>' +
    '<div class="advert"><p>buy things</p></div>' +
    '</body></html>';
  const result = await extractFixture('https://example.com/post', html);
  assert.ok(result.textLength > 200, 'the article body must survive');
  assert.ok(result.markdown.includes('body text that must survive'));
  assert.ok(!result.markdown.includes('buy things'), 'the advert block must be gone');
});

for (const domain of fs.readdirSync(fixturesDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)) {
  test('fixture ' + domain + ' extracts through its site rule', async () => {
    const directory = path.join(fixturesDir, domain);
    const html = fs.readFileSync(path.join(directory, 'page.html'), 'utf8');
    const expected = fs.readFileSync(path.join(directory, 'expected.md'), 'utf8');
    const result = await extractFixture('https://' + domain + '/article', html);

    assert.equal(result.mode, 'selector', 'the site rule should take precedence');
    assert.equal(result.rule, domain);
    assert.ok(result.textLength > 200);

    const expectedHeadings = expected.split('\n').filter((line) => line.startsWith('#')).slice(0, 3);
    for (const heading of expectedHeadings) {
      assert.ok(result.markdown.includes(heading), 'expected heading missing: ' + heading);
    }
  });
}
