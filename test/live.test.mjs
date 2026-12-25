/*
 * Live browser integration test: loads a real article in Chrome and checks
 * that its site rule still holds. It needs the network, so it is not part of
 * `npm test`.
 *
 * Run: npm run test:live
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { injectReader, launchChrome, navigateToPage, withPage } from '../scripts/lib/cdp.js';

const target = {
  domain: 'techcrunch.com',
  url: 'https://techcrunch.com/2026/12/16/google-launches-titanium-its-first-dedicated-frontier-cyber-model/'
};

let browser;

before(async () => {
  browser = await launchChrome({ timeoutMs: 20000 });
});

after(async () => {
  await browser?.close();
});

test('live extraction for ' + target.domain, async () => {
  const result = await withPage(browser, async (connection) => {
    await navigateToPage(connection, target.url);
    return injectReader(connection);
  });

  assert.equal(result.mode, 'selector', 'the site rule should take precedence over generic extraction');
  assert.equal(result.rule, target.domain);
  assert.ok(result.textLength > 500, 'expected a substantial article body');
  assert.ok(result.markdown.includes('Titanium'), 'expected the article body in the Markdown output');
});
