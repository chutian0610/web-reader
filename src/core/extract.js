import { absolutize, normaliseImages, removeDecorativeImages, stripAnchorLinks, stripNoise } from './prepare.js';
import { matchRule, ruleContent } from './rules.js';
import { toMarkdown } from './markdown.js';

const DEFAULT_OPTIONS = {
  includeText: false,
  maxChars: 120000,
  minChars: 200,
  charThreshold: 200,
  keepImages: true,
  container: null,
  dropSelectors: [],
  rules: null
};

export function defaultOptions() {
  return Object.assign({}, DEFAULT_OPTIONS);
}

function heuristicContent(doc, charThreshold) {
  const selectors = [
    'article',
    'main',
    '[role="main"]',
    '.post-content',
    '.entry-content',
    '.article-content',
    '.article-body',
    '.markdown-body',
    '#content',
    '.content',
    'body'
  ];
  const candidates = [];
  for (const selector of selectors) {
    let nodes;
    try {
      nodes = doc.querySelectorAll(selector);
    } catch (error) {
      continue;
    }
    for (const node of nodes) {
      candidates.push(node);
    }
  }

  let best = null;
  let bestScore = 0;
  for (const candidate of candidates) {
    const text = (candidate.textContent || '').trim();
    if (text.length < charThreshold) {
      continue;
    }
    let linkText = 0;
    for (const link of candidate.querySelectorAll('a')) {
      linkText += (link.textContent || '').trim().length;
    }
    const linkDensity = linkText / text.length;
    const paragraphs = candidate.querySelectorAll('p').length;
    const score = text.length * (1 - linkDensity) * (1 + Math.min(paragraphs, 20) / 20);
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

function truncate(text, maxChars) {
  if (!maxChars || text.length <= maxChars) {
    return { text, truncated: false };
  }
  return { text: text.slice(0, maxChars), truncated: true };
}

function countMarkdownMedia(markdown, pattern) {
  return (markdown.match(pattern) || []).length;
}

export function extractDocument(doc, options) {
  const opts = Object.assign({}, DEFAULT_OPTIONS, options || {});
  const url = opts.url || doc.baseURI || '';
  const warnings = [];

  absolutize(doc, url);
  if (opts.keepImages) {
    normaliseImages(doc);
  }
  stripNoise(doc, opts.dropSelectors);
  stripAnchorLinks(doc);
  removeDecorativeImages(doc);
  const rule = opts.rules ? matchRule(opts.rules, url) : null;
  if (rule && rule.strip) {
    stripNoise(doc, rule.strip);
  }

  let article = null;
  let mode = 'readability';
  let ruleFallback = false;

  if (opts.container) {
    const forced = doc.querySelector(opts.container);
    if (forced) {
      article = {
        title: doc.title || '',
        byline: '',
        siteName: '',
        excerpt: '',
        publishedTime: '',
        content: forced.innerHTML,
        textContent: forced.textContent || ''
      };
      mode = 'selector';
    } else {
      warnings.push('container not found: ' + opts.container);
    }
  }

  if (!article && rule) {
    const picked = ruleContent(doc, rule);
    const pickedText = picked ? (picked.textContent || '').trim().length : 0;
    // Comics and galleries have a legitimate article body that is mostly
    // images: a rule that finds images is a hit even with no text at all.
    const ruleHit =
      picked && (pickedText >= opts.minChars || (picked.images > 0 && (picked.content || '').length > 0));
    if (ruleHit) {
      article = picked;
      mode = 'selector';
    } else {
      ruleFallback = true;
      warnings.push('site rule matched but extracted too little, fell back to generic extraction');
    }
  }

  if (!article && typeof Readability === 'function') {
    try {
      article = new Readability(doc, {
        charThreshold: opts.charThreshold,
        keepClasses: true,
        nbTopCandidates: 5
      }).parse();
    } catch (error) {
      warnings.push('generic extraction failed: ' + error.message);
      article = null;
    }
  }

  if (!article) {
    const container = heuristicContent(doc, opts.charThreshold);
    article = {
      title: doc.title || '',
      byline: '',
      siteName: '',
      excerpt: '',
      publishedTime: '',
      content: container ? container.innerHTML : '',
      textContent: container ? container.textContent || '' : ''
    };
    mode = 'heuristic';
    warnings.push('fell back to heuristic extraction');
  }

  if (ruleFallback) {
    mode = 'fallback';
  }

  const markdown = toMarkdown(article.content || '');
  const imageCount = countMarkdownMedia(markdown, /(?:^|\s)!\[[^\]]*\]\([^)]*\)/g);
  const videoCount = countMarkdownMedia(markdown, /\[Video\]\([^)]*\)/g);
  const audioCount = countMarkdownMedia(markdown, /\[Audio\]\([^)]*\)/g);
  const text = (article.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
  const markdownResult = truncate(markdown, opts.maxChars);
  const textResult = truncate(text, opts.maxChars);
  if (markdownResult.truncated || textResult.truncated) {
    warnings.push('output truncated at ' + opts.maxChars + ' characters');
  }

  const result = {
    ok: true,
    mode,
    url,
    title: article.title || doc.title || '',
    byline: article.byline || '',
    siteName: article.siteName || '',
    excerpt: article.excerpt || '',
    publishedTime: article.publishedTime || '',
    markdown: markdownResult.text,
    markdownLength: markdown.length,
    textLength: text.length,
    imageCount,
    videoCount,
    audioCount,
    truncated: markdownResult.truncated,
    extractedAt: new Date().toISOString(),
    warnings
  };
  if (rule) {
    result.rule = rule.domains.join(', ');
  }
  if (opts.includeText) {
    result.text = textResult.text;
  }
  return result;
}
