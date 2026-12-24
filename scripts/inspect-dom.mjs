/*
 * Dev tool: list the candidate content containers of a page, with their
 * selector, text size and a preview — so a rule can be chosen by looking
 * rather than by guessing.
 *
 * Run: node scripts/inspect-dom.mjs <url> [<url> ...]
 */
import { Window } from 'happy-dom';
import { selectorFor } from './lib/selector.js';

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const NOISE = 'script,style,noscript,template,iframe,form,button,input,select,textarea,svg';

function candidates(document) {
  const rows = [];
  for (const node of document.querySelectorAll('article, main, section, div, td')) {
    const text = (node.textContent || '').trim();
    if (text.length < 200) {
      continue;
    }
    let linkText = 0;
    for (const link of node.querySelectorAll('a')) {
      linkText += (link.textContent || '').trim().length;
    }
    const linkDensity = linkText / text.length;
    if (linkDensity > 0.5) {
      continue;
    }
    const paragraphs = node.querySelectorAll('p').length;
    let score = text.length * (1 - linkDensity) * (1 + Math.min(paragraphs, 30) / 30);
    if (node.tagName === 'ARTICLE') {
      score *= 1.5;
    }
    if (node.querySelector('h1')) {
      score *= 1.4;
    }
    rows.push({ node, score, text, linkDensity, paragraphs });
  }
  rows.sort((a, b) => b.score - a.score);
  return rows;
}

for (const url of process.argv.slice(2)) {
  const response = await fetch(url, { headers: { 'user-agent': USER_AGENT }, redirect: 'follow' });
  const html = await response.text();
  const window = new Window({ url });
  window.document.write(html);
  for (const node of window.document.querySelectorAll(NOISE)) {
    if (node.parentNode) {
      node.parentNode.removeChild(node);
    }
  }
  console.log('\n=== ' + url + ' (HTTP ' + response.status + ')');
  const seen = new Set();
  for (const row of candidates(window.document).slice(0, 12)) {
    const selector = selectorFor(row.node);
    if (seen.has(selector)) {
      continue;
    }
    seen.add(selector);
    console.log(
      '  ' + String(row.text.length).padStart(7) +
        '  link=' + row.linkDensity.toFixed(2) +
        '  p=' + String(row.paragraphs).padStart(3) +
        '  ' + selector.padEnd(44) +
        '  ' + row.text.slice(0, 70).replace(/\s+/g, ' ')
    );
  }
}
