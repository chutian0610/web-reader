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

  for (const media of doc.querySelectorAll('video, audio')) {
    if (media.getAttribute('src')) {
      continue;
    }
    const source = media.querySelector('source[src]');
    if (source) {
      media.setAttribute('src', source.getAttribute('src'));
    }
  }

  return doc;
}

function numericSize(value) {
  const size = Number.parseFloat(value);
  return Number.isFinite(size) ? size : 0;
}

export function isDecorativeImage(node) {
  const src = node.getAttribute('src') || '';
  const alt = node.getAttribute('alt') || '';
  const iconPattern =
    /(^|\/)(external[-_ ]?link|heading[-_ ]?link|permalink|anchor|new[-_ ]?window|open[-_ ]?in[-_ ]?new|link[-_ ]?icon|icon[-_ ]?link)([-_.@][^\/]*)?\.(svg|png|webp|gif|jpe?g)$/i;
  if (iconPattern.test(src)) {
    return true;
  }
  if (alt) {
    return false;
  }
  if (node.getAttribute('aria-hidden') === 'true') {
    return true;
  }
  const width = numericSize(node.getAttribute('width') || node.width || node.clientWidth);
  const height = numericSize(node.getAttribute('height') || node.height || node.clientHeight);
  return width > 0 && height > 0 && width <= 32 && height <= 32;
}

export function removeDecorativeImages(doc) {
  for (const image of Array.from(doc.querySelectorAll('img'))) {
    if (!isDecorativeImage(image)) {
      continue;
    }
    const anchor = image.closest('a');
    image.remove();
    if (anchor && !(anchor.textContent || '').trim() && !anchor.querySelector('video, audio, figure')) {
      anchor.remove();
    }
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

  const totalText = (doc.body ? doc.body.textContent || '' : '').trim().length;

  for (const candidate of doc.querySelectorAll('[class], [id]')) {
    if (!candidate.parentNode) {
      continue;
    }
    // Never remove the document shell: some sites put their noise words on
    // <body> itself, and removing it wipes the whole page.
    if (['BODY', 'HTML', 'HEAD'].includes(candidate.tagName)) {
      continue;
    }
    const marker = (candidate.className && String(candidate.className)) + ' ' + (candidate.id || '');
    // Generated ids (item-6b2553b48d7f8262bb18f13d) carry no meaning and
    // would match noise words by accident.
    const id = candidate.id || '';
    if (id && /[0-9a-f]{10,}/i.test(id)) {
      continue;
    }
    // A large block is content, not noise, even if its class name looks dirty.
    const candidateText = (candidate.textContent || '').trim().length;
    if (totalText && candidateText > totalText * 0.15) {
      continue;
    }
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
