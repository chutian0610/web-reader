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
import { matchRule } from '../src/core/rules.js';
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

const NON_ARTICLE_PATTERN =
  /\/(feed|rss|atom|wp-json|wp-content|comments\/feed|tag|tags|category|categories|author|authors|search|subscribe|login|signin|register|account|help|about|contact|privacy|terms|impressum|newsletter|podcast|podcasts|events|store|shop|jobs|jobs|careers)(\/|$|\?)/i;

const ARTICLE_SLUG_PATTERN = /[a-z0-9]+-[a-z0-9-]{6,}/i;

function candidateLinks(html, domain) {
  const links = [];
  const pattern = new RegExp('href="(https?://[^"]*' + domain.replace('.', '\\.') + '[^"]*)"', 'gi');
  let match;
  while ((match = pattern.exec(html)) && links.length < 200) {
    const url = match[1].replace(/[?#].*$/, '');
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    if (path === '/' || path === '') {
      continue;
    }
    if (ASSET_PATTERN.test(path) || NON_ARTICLE_PATTERN.test(path)) {
      continue;
    }
    const segments = path.split('/').filter(Boolean);
    const looksLikeArticle =
      segments.length >= 2 || ARTICLE_SLUG_PATTERN.test(segments[segments.length - 1] || '');
    if (!looksLikeArticle) {
      continue;
    }
    if (!links.includes(url)) {
      links.push(url);
    }
  }
  return links;
}

const SITEMAP_PATHS = [
  '/sitemap.xml',
  '/sitemap_index.xml',
  '/sitemap/sitemap.xml',
  '/news-sitemap.xml',
  '/post-sitemap.xml',
  '/sitemap-posts.xml'
];

async function sitemapUrls(domain) {
  for (const path of SITEMAP_PATHS) {
    const page = await fetchText('https://' + domain + path);
    if (!page.ok || !page.html.includes('<loc>')) {
      continue;
    }
    const locs = [];
    const pattern = /<loc>\s*([^<]+?)\s*<\/loc>/gi;
    let match;
    while ((match = pattern.exec(page.html)) && locs.length < 300) {
      const url = match[1].trim();
      if (url.includes(domain) && !ASSET_PATTERN.test(url) && !NON_ARTICLE_PATTERN.test(url)) {
        locs.push(url);
      }
    }
    if (locs.length) {
      return locs;
    }
  }
  return [];
}

async function checkDomain(domain) {
  const known = samples[domain];
  const urls = known ? [known] : [];
  if (!urls.length) {
    const sitemaps = await sitemapUrls(domain);
    if (sitemaps.length) {
      urls.push(...sitemaps.slice(0, CANDIDATES_PER_SITE * 2));
    }
    if (!urls.length) {
      const home = await fetchText('https://' + domain + '/');
      if (!home.ok) {
        return { domain, status: '抓取失败', detail: String(home.status), sample: null };
      }
      urls.push(...candidateLinks(home.html, domain).slice(0, CANDIDATES_PER_SITE * 2));
    }
    if (!urls.length) {
      return { domain, status: '无候选页', detail: '首页与 sitemap 里都找不到文章链接', sample: null };
    }
  }

  let best = { status: '规则未覆盖', detail: '', sample: urls[0] };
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
    const matched = matchRule(rules, url);
    best = {
      domain,
      status: matched && matched.browserOnly
        ? '需浏览器'
        : result.mode === 'fallback'
          ? '规则腐化'
          : '规则未覆盖',
      detail: result.mode + ' / ' + result.textLength + ' 字符',
      sample: url
    };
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

const counts = rows.reduce((acc, row) => {
  acc[row.status] = (acc[row.status] || 0) + 1;
  return acc;
}, {});
console.log('');
for (const status of ['命中', '规则腐化', '规则未覆盖', '需浏览器', '反爬拦截', '无候选页', '抓取失败']) {
  if (counts[status]) {
    console.log(status + '：' + counts[status]);
  }
}
const rotten = rows.filter((row) => row.status === '规则腐化');
console.log('\n' + (rotten.length ? '需要修规则：' + rotten.map((row) => row.domain).join(', ') : '没有发现腐化的规则'));
process.exit(rotten.length ? 1 : 0);
