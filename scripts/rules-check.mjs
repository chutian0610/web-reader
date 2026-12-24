/*
 * Rule health check: for every site in the rule set, extract a real article
 * and report whether the rule still holds. Rules rot when sites change their
 * markup, and the only way to notice is to look.
 *
 * Run: npm run rules:check
 *      npm run rules:check -- techcrunch.com github.com
 *      npm run rules:check -- --discover   (refresh rules/samples.json)
 */
import fs from 'node:fs';
import path from 'node:path';
import { extractHtml, loadRules } from '../src/node/adapter.js';
import { repoRoot } from '../src/node/vendor.js';

const HEADERS = {
  'user-agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'accept-language': 'en-US,en;q=0.9',
  'upgrade-insecure-requests': '1'
};
const TIMEOUT_MS = 15000;
const CONCURRENCY = 4;
const CANDIDATES_PER_SITE = 3;

const args = process.argv.slice(2);
const discover = args.includes('--discover');
const requested = args.filter((arg) => !arg.startsWith('--'));

const samplesFile = path.join(repoRoot, 'rules', 'samples.json');
const samples = fs.existsSync(samplesFile) ? JSON.parse(fs.readFileSync(samplesFile, 'utf8')) : {};

const rules = loadRules();
const domains = requested.length
  ? requested
  : [...new Set(rules.rules.flatMap((rule) => rule.domains))];

async function fetchText(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: HEADERS,
      redirect: 'follow',
      signal: controller.signal
    });
    if (!response.ok) {
      return { ok: false, status: response.status, html: '' };
    }
    return { ok: true, status: response.status, html: await response.text() };
  } catch (error) {
    return { ok: false, status: error.message, html: '' };
  } finally {
    clearTimeout(timer);
  }
}

const ASSET_PATTERN = /\.(css|js|mjs|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|xml|json|rss|atom|pdf|zip|mp4|webm)$/i;

function candidateLinks(html, domain) {
  const links = [];
  const pattern = new RegExp('href="(https?://[^"]*' + domain.replace('.', '\\.') + '[^"]*)"', 'gi');
  let match;
  while ((match = pattern.exec(html)) && links.length < 120) {
    const url = match[1].replace(/[?#].*$/, '');
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    if (path === '/' || path === '') {
      continue;
    }
    if (ASSET_PATTERN.test(path)) {
      continue;
    }
    if (/\/(feed|rss|wp-json|wp-content|comments\/feed|api|tag|category|author|page|search)\b/i.test(path)) {
      continue;
    }
    if (path.split('/').filter(Boolean).length < 1) {
      continue;
    }
    if (!links.includes(url)) {
      links.push(url);
    }
  }
  return links;
}

async function checkDomain(domain) {
  const known = samples[domain];
  const urls = known ? [known] : [];
  if (!urls.length) {
    const home = await fetchText('https://' + domain + '/');
    if (!home.ok) {
      return { domain, status: '抓取失败', detail: String(home.status), sample: null };
    }
    urls.push(...candidateLinks(home.html, domain).slice(0, CANDIDATES_PER_SITE));
    if (!urls.length) {
      return { domain, status: '无候选页', detail: '首页里找不到文章链接', sample: null };
    }
  }

  let best = { status: '未命中', detail: '', sample: urls[0] };
  for (const url of urls) {
    const page = await fetchText(url);
    if (!page.ok) {
      best = { domain, status: '抓取失败', detail: String(page.status), sample: url };
      continue;
    }
    const result = extractHtml(page.html, { url, rules });
    if (result.mode === 'selector') {
      return { domain, status: '命中', detail: result.textLength + ' 字符', sample: url };
    }
    best = { domain, status: '未命中', detail: result.mode + ' / ' + result.textLength + ' 字符', sample: url };
  }
  return best;
}

const rows = [];
const queue = [...domains];
async function worker() {
  while (queue.length) {
    const domain = queue.shift();
    rows.push(await checkDomain(domain));
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));

rows.sort((a, b) => a.domain.localeCompare(b.domain));
const width = Math.max(...rows.map((row) => row.domain.length));
for (const row of rows) {
  console.log(row.domain.padEnd(width) + '  ' + row.status.padEnd(6) + '  ' + row.detail + (row.sample ? '  ' + row.sample : ''));
}

if (discover) {
  let changed = 0;
  for (const row of rows) {
    if (row.status === '命中' && row.sample) {
      if (samples[row.domain] !== row.sample) {
        samples[row.domain] = row.sample;
        changed += 1;
      }
    }
  }
  fs.writeFileSync(samplesFile, JSON.stringify(samples, null, 2) + '\n');
  console.log('\nsamples.json 更新了 ' + changed + ' 条');
}

const broken = rows.filter((row) => row.status !== '命中');
console.log('\n命中 ' + (rows.length - broken.length) + '/' + rows.length + '，其余需要人工检查');
process.exit(broken.length ? 1 : 0);
