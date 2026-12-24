/*
 * Dev tool: derive a site rule from a real article page.
 *
 * It finds the element that holds the article body (highest text density,
 * low link density) and turns it into a CSS selector that a human can then
 * accept or adjust.
 *
 * Run: node scripts/learn-rule.mjs <url> [<url> ...] [--apply]
 */
import fs from 'node:fs';
import path from 'node:path';
import { Window } from 'happy-dom';
import { repoRoot } from '../src/node/vendor.js';

const samplesFile = path.join(repoRoot, 'rules', 'samples.json');

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const domainMode = args.includes('--domain');
const domainArg = args.indexOf('--domain');
const domains = domainArg >= 0 ? [args[domainArg + 1]] : [];
const urls = args.filter((arg, index) => !arg.startsWith('--') && !(index > 0 && args[index - 1] === '--domain'));
if (!urls.length && !domainMode) {
  console.error('usage: node scripts/learn-rule.mjs <url> [...] [--apply] | --domain <domain>');
  process.exit(1);
}

const NOISE = 'script,style,noscript,template,iframe,form,button,input,select,textarea,svg,nav,footer,aside,header';

function bestContainer(document) {
  let best = null;
  let bestScore = 0;
  const candidates = document.querySelectorAll('article, main, [role="main"], div, section, td');
  for (const node of candidates) {
    const text = (node.textContent || '').trim();
    if (text.length < 200) {
      continue;
    }
    let linkText = 0;
    for (const link of node.querySelectorAll('a')) {
      linkText += (link.textContent || '').trim().length;
    }
    const linkDensity = linkText / text.length;
    if (linkDensity > 0.55) {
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
    if (node.getAttribute('itemprop') === 'articleBody') {
      score *= 2;
    }
    if (score > bestScore) {
      bestScore = score;
      best = node;
    }
  }
  return best;
}

const GENERATED_ID = /^(article|post|entry|content|node)-[0-9a-f]{6,}$/i;

function selectorFor(node) {
  if (node.id && /^[A-Za-z][\w-]*$/.test(node.id) && !GENERATED_ID.test(node.id)) {
    return '#' + node.id;
  }
  const classes = String(node.className || '')
    .split(/\s+/)
    .filter((name) => name && !/^(is-|has-|js-)/.test(name) && name.length < 40);
  const meaningful = classes.filter((name) => /post|entry|article|content|body|main|story|prose/i.test(name));
  if (meaningful.length) {
    return node.tagName.toLowerCase() + '.' + meaningful.slice(0, 2).join('.');
  }
  const tag = node.tagName.toLowerCase();
  if (['article', 'main', 'section'].includes(tag) && node.ownerDocument.querySelectorAll(tag).length === 1) {
    return tag;
  }
  if (classes.length) {
    return tag + '.' + classes.slice(0, 2).join('.');
  }
  const segments = [];
  let current = node;
  while (current && current.tagName && segments.length < 4) {
    const parent = current.parentElement;
    if (!parent) {
      break;
    }
    const index = Array.prototype.indexOf.call(parent.children, current) + 1;
    segments.unshift(current.tagName.toLowerCase() + ':nth-child(' + index + ')');
    current = parent;
  }
  return segments.join(' > ');
}

function isFragile(selector) {
  return /:nth-child\(/.test(selector) || /\.(log-|env-|flex|grid|min-w|max-w|text-|font-)/.test(selector);
}

async function fetchHtml(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(url, {
      headers: {
        'user-agent': USER_AGENT,
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'accept-language': 'en-US,en;q=0.9'
      },
      redirect: 'follow',
      signal: controller.signal
    });
    if (!response.ok) {
      return { ok: false, reason: 'HTTP ' + response.status };
    }
    return { ok: true, html: await response.text(), finalUrl: response.url };
  } catch (error) {
    return { ok: false, reason: String(error.message).slice(0, 60) };
  } finally {
    clearTimeout(timer);
  }
}

async function feedCandidates(domain) {
  const paths = ['/feed', '/feed/', '/rss', '/rss.xml', '/feed.xml', '/atom.xml', '/index.xml', '/index.xml/feed'];
  for (const path of paths) {
    const page = await fetchHtml('https://' + domain + path);
    if (!page.ok || !/<(item|entry)/i.test(page.html)) {
      continue;
    }
    const links = [];
    const pattern = /<(?:link|guid)[^>]*>(?:<!\[CDATA\[)?(https?:\/\/[^<\]\s]+)/gi;
    let match;
    while ((match = pattern.exec(page.html)) && links.length < 40) {
      const url = match[1].trim();
      if (url.includes(domain) && !/\.(css|js|png|jpe?g|xml|json|rss)$/i.test(url) && !links.includes(url)) {
        links.push(url);
      }
    }
    if (links.length) {
      return links;
    }
  }
  return [];
}

async function sitemapCandidates(domain) {
  for (const path of ['/sitemap.xml', '/sitemap_index.xml', '/news-sitemap.xml', '/post-sitemap.xml']) {
    const page = await fetchHtml('https://' + domain + path);
    if (!page.ok || !page.html.includes('<loc>')) {
      continue;
    }
    const locs = [];
    const pattern = /<loc>\s*([^<]+?)\s*<\/loc>/gi;
    let match;
    while ((match = pattern.exec(page.html)) && locs.length < 60) {
      const url = match[1].trim();
      if (url.includes(domain) && !/\.(css|js|png|jpe?g|xml|json|rss)$/i.test(url)) {
        locs.push(url);
      }
    }
    if (locs.length) {
      return locs;
    }
  }
  return [];
}

const targetUrls = [];
if (domainMode) {
  for (const domain of domains) {
    const samples = fs.existsSync(samplesFile) ? JSON.parse(fs.readFileSync(samplesFile, 'utf8')) : {};
    const candidates = [];
    if (samples[domain]) {
      candidates.push(samples[domain]);
    }
    candidates.push(...(await sitemapCandidates(domain)));
    if (candidates.length < 3) {
      candidates.push(...(await feedCandidates(domain)));
    }
    targetUrls.push(...candidates.slice(0, 4));
  }
} else {
  targetUrls.push(...urls);
}

const proposals = [];
for (const url of targetUrls) {
  const page = await fetchHtml(url);
  if (!page.ok) {
    console.error('抓取失败 ' + url + ' —— ' + page.reason);
    continue;
  }
  const hostname = new URL(page.finalUrl || url).hostname.replace(/^www\./, '');
  const window = new Window({ url: page.finalUrl || url });
  window.document.write(page.html);
  for (const node of window.document.querySelectorAll(NOISE)) {
    if (node.parentNode) {
      node.parentNode.removeChild(node);
    }
  }
  let container = bestContainer(window.document);
  let loose = false;
  if (!container) {
    container = window.document.querySelectorAll('div, section, td').values().next().value;
    for (const node of window.document.querySelectorAll('div, section, td')) {
      const text = (node.textContent || '').trim();
      if (text.length > ((container && (container.textContent || '').trim().length) || 0)) {
        container = node;
      }
    }
    loose = true;
  }
  if (!container) {
    console.error('找不到正文容器 ' + url);
    continue;
  }
  const text = (container.textContent || '').trim();
  const heading = container.querySelector('h1');
  const proposal = {
    domains: [hostname],
    selector: selectorFor(container),
    titleSelector: heading ? 'h1' : undefined,
    source: 'local'
  };
  const previous = proposals.find((item) => item.proposal.domains[0] === hostname);
  if (!previous || text.length > previous.chars) {
    proposals.push({ url, proposal, chars: text.length, heading: heading ? heading.textContent.trim() : null });
  }
  const fragile = isFragile(proposal.selector) || loose;
  console.log(
    hostname.padEnd(28) +
      proposal.selector.padEnd(40) +
      String(text.length).padStart(7) +
      ' 字符  ' +
      (fragile ? '[脆弱] ' : '         ') +
      (heading ? heading.textContent.trim().slice(0, 36) : '(无 h1)')
  );
}

if (apply && proposals.length) {
  const file = path.join(repoRoot, 'rules', 'sites.json');
  const rules = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const { proposal } of proposals) {
    const existing = rules.rules.find((rule) => (rule.domains || []).includes(proposal.domains[0]));
    if (existing) {
      console.log('跳过（已有规则）：' + proposal.domains[0]);
      continue;
    }
    rules.rules.push(proposal);
    console.log('新增规则：' + proposal.domains[0] + ' -> ' + proposal.selector);
  }
  rules.rules.sort((a, b) => a.domains[0].localeCompare(b.domains[0]));
  fs.writeFileSync(file, JSON.stringify(rules, null, 2) + '\n');
}
