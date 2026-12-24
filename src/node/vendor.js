import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const repoRoot = path.resolve(here, '..', '..');

const VENDOR_FILES = ['Readability.js', 'Readability-readerable.js', 'turndown.js'];

let loaded = false;

export function loadVendors() {
  if (loaded) {
    return;
  }
  for (const file of VENDOR_FILES) {
    const source = fs.readFileSync(path.join(repoRoot, 'vendor', file), 'utf8');
    vm.runInThisContext(source, { filename: file });
  }
  loaded = true;
}
