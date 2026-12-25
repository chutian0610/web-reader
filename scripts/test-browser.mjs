#!/usr/bin/env node

/*
 * Browser integration test over the Chrome DevTools Protocol.
 *
 * By default this starts a temporary headless Chrome profile, injects the
 * generated bundle into controlled pages, and asserts the extraction result.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  attachChrome,
  extractWithOptions,
  injectReader,
  launchChrome,
  navigateToPage,
  withHtmlPage,
  withPage
} from './lib/cdp.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const githubFixturePath = path.join(repoRoot, 'test', 'fixtures', 'github.com', 'page.html');
const args = process.argv.slice(2);
const customUrls = [];
let cdpUrl = process.env.WEB_READER_CDP_URL || '';
let chromePath = process.env.WEB_READER_CHROME || '';
let timeoutMs = Number.parseInt(process.env.WEB_READER_TEST_TIMEOUT || '20000', 10);
let headed = false;

for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === '--cdp') {
    cdpUrl = value(args, ++index, '--cdp');
  } else if (arg.startsWith('--cdp=')) {
    cdpUrl = value(args, index, '--cdp=');
  } else if (arg === '--chrome') {
    chromePath = value(args, ++index, '--chrome');
  } else if (arg.startsWith('--chrome=')) {
    chromePath = value(args, index, '--chrome=');
  } else if (arg === '--timeout') {
    timeoutMs = timeout(value(args, ++index, '--timeout'));
  } else if (arg.startsWith('--timeout=')) {
    timeoutMs = timeout(value(args, index, '--timeout='));
  } else if (arg === '--headed') {
    headed = true;
  } else if (arg === '--help' || arg === '-h') {
    usage();
    process.exit(0);
  } else if (arg.startsWith('-')) {
    throw new Error('unknown option: ' + arg);
  } else {
    customUrls.push(arg);
  }
}

function value(source, index, option) {
  const parsed = option.endsWith('=')
    ? source[index].slice(option.length)
    : source[index];
  if (!parsed) {
    throw new Error(option + ' requires a value');
  }
  return parsed;
}

function timeout(input) {
  const parsed = Number.parseInt(input, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error('timeout must be a positive integer: ' + input);
  }
  return parsed;
}

function usage() {
  console.log(`Usage: node scripts/test-browser.mjs [options] [url ...]

Starts a temporary headless Chrome unless --cdp is supplied.

Options:
  --cdp <url>        attach to an existing Chrome debug endpoint
  --chrome <path>    Chrome/Chromium executable (env: WEB_READER_CHROME)
  --timeout <ms>     CDP and navigation timeout (default: 20000)
  --headed           show the temporary Chrome window
  -h, --help         show help

Environment:
  WEB_READER_CDP_URL         same as --cdp
  WEB_READER_CHROME          same as --chrome
  WEB_READER_TEST_TIMEOUT    same as --timeout`);
}

function syntheticReadabilityPage() {
  const paragraphs = Array.from({ length: 30 }, (_, index) => {
    return `<p>Readable paragraph ${index + 1} carries enough prose for the extraction engine. ` +
      'Mozilla Readability should select this article body instead of the noise below it.</p>';
  }).join('\n');
  return `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Readability integration fixture</title></head>
<body>
  <nav>site navigation must not win</nav>
  <article>
    <h1>Readability fallback works</h1>
    ${paragraphs}
  </article>
  <aside>related articles must not win</aside>
</body>
</html>`;
}

async function assertSiteRule(browser) {
  const html = fs.readFileSync(githubFixturePath, 'utf8');
  const url = 'https://github.com/erfanzar/inferrex';
  const result = await withHtmlPage(browser, url, html, (connection) => {
    return extractWithOptions(connection);
  });
  assert.equal(result.mode, 'selector', 'expected the built-in site rule to win');
  assert.equal(result.rule, 'github.com');
  assert.ok(result.textLength > 200, 'expected the site rule to extract the fixture body');
  console.log(`PASS site rule     ${url}  mode=${result.mode} text=${result.textLength}`);
}

async function assertReadability(browser) {
  const url = 'https://web-reader.test/readability-fallback';
  const result = await withHtmlPage(browser, url, syntheticReadabilityPage(), (connection) => {
    return extractWithOptions(connection);
  });
  assert.equal(result.mode, 'readability', 'expected Readability to handle an unruled page');
  assert.ok(result.textLength > 1000, 'expected Readability to extract the synthetic article');
  assert.ok(result.markdown.includes('Readable paragraph 30'), 'expected synthetic article text');
  assert.ok(!result.markdown.includes('related articles must not win'), 'expected noise to be removed');
  console.log(`PASS Readability   ${url}  mode=${result.mode} text=${result.textLength}`);
}

async function assertSmokeUrl(browser, url) {
  const result = await withPage(browser, async (connection) => {
    await navigateToPage(connection, url);
    return injectReader(connection);
  });
  assert.equal(result.ok, true, 'extraction failed');
  assert.ok(result.textLength > 0, 'extracted no body text');
  console.log(`PASS smoke         ${url}  mode=${result.mode} text=${result.textLength}`);
}

async function main() {
  const browser = cdpUrl
    ? await attachChrome(cdpUrl, timeoutMs)
    : await launchChrome({ executablePath: chromePath, headed, timeoutMs });
  try {
    console.log('Chrome:', browser.version.Browser || browser.version.browser || 'unknown browser');
    if (customUrls.length) {
      for (const url of customUrls) {
        await assertSmokeUrl(browser, url);
      }
    } else {
      await assertSiteRule(browser);
      await assertReadability(browser);
    }
    console.log(`browser tests passed (${customUrls.length || 2})`);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
