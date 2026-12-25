import fs from 'node:fs';
import path from 'node:path';
import { Window } from 'happy-dom';
import { defaultOptions, extractDocument } from '../core/extract.js';
import { loadVendors, repoRoot } from './vendor.js';

export { loadVendors };

let rulesCache = null;

export function loadRules() {
  if (!rulesCache) {
    const file = path.join(repoRoot, 'rules', 'sites.json');
    rulesCache = JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  return rulesCache;
}

export function extractHtml(html, options = {}) {
  loadVendors();
  const opts = Object.assign(defaultOptions(), { rules: loadRules() }, options);
  const url = opts.url || 'https://example.invalid/';

  const window = new Window({ url });
  window.document.write(html);

  const previousDocument = globalThis.document;
  globalThis.document = window.document;
  try {
    return extractDocument(window.document, opts);
  } finally {
    globalThis.document = previousDocument;
  }
}

export function extractFile(file, options = {}) {
  const html = fs.readFileSync(file, 'utf8');
  return extractHtml(html, Object.assign({ url: options.url || 'file://' + path.resolve(file) }, options));
}
