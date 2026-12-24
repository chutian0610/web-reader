export function absolutize(doc, base) {
  const nodes = doc.querySelectorAll('a[href], img[src], source[src], video[src], audio[src]');
  for (const node of nodes) {
    const attribute = node.tagName === 'A' ? 'href' : 'src';
    const value = node.getAttribute(attribute);
    if (!value || value.charAt(0) === '#' || /^(javascript|mailto|tel|data):/i.test(value)) {
      continue;
    }
    try {
      node.setAttribute(attribute, new URL(value, base).href);
    } catch (error) {
      /* keep the original value when it cannot be resolved */
    }
  }
  return doc;
}

export function normaliseImages(doc) {
  for (const image of doc.querySelectorAll('img')) {
    const lazy =
      image.getAttribute('data-src') ||
      image.getAttribute('data-original') ||
      image.getAttribute('data-lazy-src') ||
      image.getAttribute('data-actualsrc') ||
      image.getAttribute('data-echo');
    if (lazy) {
      image.setAttribute('src', lazy);
    }
    image.removeAttribute('srcset');
    image.removeAttribute('sizes');
    image.removeAttribute('loading');
  }
  return doc;
}

const DEFAULT_NOISE_SELECTORS = [
  'script',
  'style',
  'noscript',
  'template',
  'iframe',
  'object',
  'embed',
  'form',
  'button',
  'input',
  'select',
  'textarea',
  'svg',
  'link',
  'meta'
];

const NOISE_CLASS_PATTERN =
  /(^|[\s_-])(ad|ads|adbox|advert|advertisement|banner|cookie-banner|cookie-consent|consent|gdpr|newsletter|subscribe|social-share|share-bar|popup|modal|paywall|promo|related-posts|recommendations|breadcrumb)([\s_-]|$)/i;

export function stripNoise(doc, extraSelectors) {
  const selectors = DEFAULT_NOISE_SELECTORS.concat(extraSelectors || []);
  for (const selector of selectors) {
    let nodes;
    try {
      nodes = doc.querySelectorAll(selector);
    } catch (error) {
      continue;
    }
    for (const node of nodes) {
      if (node.parentNode) {
        node.parentNode.removeChild(node);
      }
    }
  }

  for (const candidate of doc.querySelectorAll('[class], [id]')) {
    if (!candidate.parentNode) {
      continue;
    }
    const marker = (candidate.className && String(candidate.className)) + ' ' + (candidate.id || '');
    if (marker && NOISE_CLASS_PATTERN.test(marker)) {
      candidate.parentNode.removeChild(candidate);
    }
  }
  return doc;
}

export function stripAnchorLinks(doc) {
  for (const anchor of doc.querySelectorAll('a[href^="#"]')) {
    const className = String(anchor.className || '');
    const empty = !(anchor.textContent || '').trim();
    if (empty || /anchor|heading-link|headerlink/i.test(className)) {
      if (anchor.parentNode) {
        anchor.parentNode.removeChild(anchor);
      }
    }
  }
  return doc;
}

export function cloneDocument(source) {
  const clone = source.implementation.createHTMLDocument('');
  clone.documentElement.innerHTML = '<head></head><body></body>';
  if (source.head) {
    clone.head.innerHTML = source.head.innerHTML;
  }
  if (source.body) {
    clone.body.innerHTML = source.body.innerHTML;
  }
  return clone;
}
