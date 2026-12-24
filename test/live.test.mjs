/*
 * Live integration test: fetches real pages and checks that the site rules
 * still hold. It needs the network, so it is not part of `npm test`.
 *
 * Run: npm run test:live
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { extractHtml, loadRules } from '../src/node/adapter.js';

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const TARGETS = [
  {
    domain: 'techcrunch.com',
    url: 'https://techcrunch.com/2026/12/16/google-launches-titanium-its-first-dedicated-frontier-cyber-model/'
  }
];

const TIMEOUT_MS = 20000;

for (const target of TARGETS) {
  test('live extraction for ' + target.domain, async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const response = await fetch(target.url, {
      headers: { 'user-agent': USER_AGENT },
      redirect: 'follow',
      signal: controller.signal
    });
    clearTimeout(timer);
    assert.ok(response.ok, 'fetch failed with status ' + response.status);
    const html = await response.text();

    const result = extractHtml(html, { url: target.url, rules: loadRules() });
    assert.equal(result.mode, 'selector', 'the site rule should take precedence over generic extraction');
    assert.equal(result.rule, target.domain);
    assert.ok(result.textLength > 500, 'expected a substantial article body');
    assert.ok(result.markdown.includes('Titanium'), 'expected the article body in the Markdown output');
  });
}
