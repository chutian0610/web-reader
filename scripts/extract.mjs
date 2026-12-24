/*
 * Dev tool: extract one page to Markdown, without a browser and without an AI.
 *
 * Run: node scripts/extract.mjs <file.html|url> [--url <page-url>] [--json]
 */
import fs from 'node:fs';
import { extractHtml, loadRules } from '../src/node/adapter.js';

const args = process.argv.slice(2);
const target = args.find((arg) => !arg.startsWith('--'));
if (!target) {
  console.error('usage: node scripts/extract.mjs <file.html|url> [--url <page-url>] [--json]');
  process.exit(1);
}

const urlIndex = args.indexOf('--url');
const url = urlIndex >= 0 ? args[urlIndex + 1] : undefined;

let html;
let pageUrl = url;
if (/^https?:\/\//.test(target)) {
  const response = await fetch(target, { redirect: 'follow' });
  if (!response.ok) {
    console.error('fetch failed:', response.status);
    process.exit(1);
  }
  html = await response.text();
  pageUrl = pageUrl || target;
} else {
  html = fs.readFileSync(target, 'utf8');
  pageUrl = pageUrl || 'file://' + target;
}

const result = extractHtml(html, { url: pageUrl, rules: loadRules() });
if (args.includes('--json')) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(result.markdown);
  console.error(
    '\n[' +
      result.mode +
      ' / ' +
      result.textLength +
      ' 字符 / ' +
      (result.rule || '通用识别') +
      (result.warnings.length ? ' / ' + result.warnings.join('; ') : '') +
      ']'
  );
}
