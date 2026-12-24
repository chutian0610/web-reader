/*
 * Dev tool: fetch a live article and store a trimmed fixture plus the expected
 * Markdown, so the offline test suite can assert extraction without network.
 *
 * Usage: node scripts/make-fixture.mjs <url> <domain> [--keep-html]
 */
import fs from 'node:fs';
import path from 'node:path';
import { extractHtml, loadRules } from '../src/node/adapter.js';
import { repoRoot } from '../src/node/vendor.js';

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const [url, domain] = process.argv.slice(2);
if (!url || !domain) {
  console.error('usage: node scripts/make-fixture.mjs <url> <domain>');
  process.exit(1);
}

const response = await fetch(url, { headers: { 'user-agent': USER_AGENT }, redirect: 'follow' });
if (!response.ok) {
  console.error('fetch failed:', response.status, url);
  process.exit(1);
}
const html = await response.text();

const rules = loadRules();
const result = extractHtml(html, { url, rules });
console.log('mode:', result.mode, '| rule:', result.rule || '-', '| textLength:', result.textLength);
if (result.mode !== 'selector') {
  console.error('the site rule did not match; fixture would not exercise rule extraction');
  process.exit(1);
}

const directory = path.join(repoRoot, 'test', 'fixtures', domain);
fs.mkdirSync(directory, { recursive: true });

const { Window } = await import('happy-dom');
const window = new Window({ url });
window.document.write(html);
const selector = rules.rules
  .filter((rule) => (rule.domains || []).includes(domain))
  .map((rule) => rule.selector)
  .join(', ');
const parts = [];
for (const node of window.document.querySelectorAll(selector)) {
  parts.push(node.outerHTML);
}
const trimmed = parts.join('\n');
fs.writeFileSync(path.join(directory, 'page.html'), '<!doctype html>\n<html><head><title>' + result.title + '</title></head><body>\n' + trimmed + '\n</body></html>\n');
fs.writeFileSync(path.join(directory, 'expected.md'), result.markdown + '\n');

const leaks = result.markdown.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) || [];
console.log('fixture written:', path.relative(repoRoot, directory));
console.log('html bytes:', trimmed.length, '| markdown chars:', result.markdown.length);
if (leaks.length) {
  console.warn('warning: possible personal data in extracted text:', leaks.slice(0, 5));
}
