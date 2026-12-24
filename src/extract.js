/*
 * web-reader extraction core.
 *
 * Runs inside the page (injected by an MCP browser tool) and turns the current
 * document into clean article content: the Firefox Reader Mode algorithm
 * (Mozilla Readability) for detection, Turndown for HTML -> Markdown.
 *
 * Requires two globals, provided by the vendored libraries:
 *   - Readability      (vendor/Readability.js)
 *   - TurndownService  (vendor/turndown.js)
 *
 * The bundle's last statement must be an expression so that tools returning the
 * script completion value (e.g. chrome-devtools evaluate_script with
 * format: "script") get the extraction result.
 */
(function () {
  'use strict';

  var DEFAULTS = {
    // Also return the plain-text rendering of the article.
    includeText: false,
    // Hard cap on the returned Markdown, in characters. 0 disables the cap.
    maxChars: 120000,
    // Minimum character count for a candidate to be treated as an article.
    charThreshold: 200,
    // Below this many extracted characters the result is considered thin.
    minChars: 200,
    // Extra CSS selectors to remove before extraction.
    dropSelectors: [],
    // Force extraction from this selector instead of running detection.
    container: null,
    // Skip image normalisation (lazy-loading attribute rewriting).
    keepImages: true
  };

  var NOISE_SELECTORS = [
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

  var NOISE_CLASS_PATTERN =
    /(^|[\s_-])(ad|ads|adbox|advert|advertisement|banner|cookie-banner|cookie-consent|consent|gdpr|newsletter|subscribe|social-share|share-bar|popup|modal|paywall|promo|related-posts|recommendations|breadcrumb)([\s_-]|$)/i;

  var FALLBACK_CONTAINERS = [
    'article',
    'main',
    '[role="main"]',
    '.post-content',
    '.entry-content',
    '.article-content',
    '.article-body',
    '.markdown-body',
    '#content',
    '.content'
  ];

  function readOptions() {
    var provided = window.__WEB_READER_OPTIONS__ || {};
    var options = {};
    Object.keys(DEFAULTS).forEach(function (key) {
      options[key] = DEFAULTS[key];
    });
    Object.keys(provided).forEach(function (key) {
      options[key] = provided[key];
    });
    if (!Array.isArray(options.dropSelectors)) {
      options.dropSelectors = options.dropSelectors
        ? String(options.dropSelectors).split(',').map(function (item) {
            return item.trim();
          }).filter(Boolean)
        : [];
    }
    return options;
  }

  function cloneDocument(source) {
    var clone = document.implementation.createHTMLDocument('');
    clone.documentElement.innerHTML = '<head></head><body></body>';
    if (source.head) {
      clone.head.innerHTML = source.head.innerHTML;
    }
    if (source.body) {
      clone.body.innerHTML = source.body.innerHTML;
    }
    return clone;
  }

  function absolutize(doc, base) {
    var nodes = doc.querySelectorAll('a[href], img[src], source[src], video[src], audio[src]');
    for (var i = 0; i < nodes.length; i += 1) {
      var node = nodes[i];
      var attribute = node.tagName === 'IMG' || node.tagName === 'SOURCE'
        ? 'src'
        : node.tagName === 'A'
          ? 'href'
          : 'src';
      var value = node.getAttribute(attribute);
      if (!value) {
        continue;
      }
      if (value.charAt(0) === '#' || /^(javascript|mailto|tel|data):/i.test(value)) {
        continue;
      }
      try {
        node.setAttribute(attribute, new URL(value, base).href);
      } catch (error) {
        /* keep the original value when it cannot be resolved */
      }
    }
  }

  function normaliseImages(doc) {
    var images = doc.querySelectorAll('img');
    for (var i = 0; i < images.length; i += 1) {
      var image = images[i];
      var lazy =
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
  }

  function stripNoise(doc, extraSelectors) {
    var selectors = NOISE_SELECTORS.concat(extraSelectors || []);
    selectors.forEach(function (selector) {
      var nodes;
      try {
        nodes = doc.querySelectorAll(selector);
      } catch (error) {
        return;
      }
      for (var i = 0; i < nodes.length; i += 1) {
        nodes[i].parentNode && nodes[i].parentNode.removeChild(nodes[i]);
      }
    });

    var candidates = doc.querySelectorAll('[class], [id]');
    for (var j = 0; j < candidates.length; j += 1) {
      var candidate = candidates[j];
      if (!candidate.parentNode) {
        continue;
      }
      var marker = (candidate.className && String(candidate.className)) + ' ' + (candidate.id || '');
      if (marker && NOISE_CLASS_PATTERN.test(marker)) {
        candidate.parentNode.removeChild(candidate);
      }
    }
  }

  function createTurndown() {
    var service = new TurndownService({
      headingStyle: 'atx',
      hr: '---',
      bulletListMarker: '-',
      codeBlockStyle: 'fenced',
      fence: '```',
      emDelimiter: '*',
      strongDelimiter: '**',
      linkStyle: 'inlined',
      preformattedCode: true
    });

    service.addRule('webReaderFencedCode', {
      filter: function (node) {
        return (
          node.nodeName === 'PRE' &&
          node.firstChild &&
          node.firstChild.nodeName === 'CODE'
        );
      },
      replacement: function (content, node) {
        var code = node.firstChild;
        var className = (code.className || '') + ' ' + (node.className || '');
        var match = className.match(/(?:language|lang|highlight-source|brush:?)[-_:\s]([A-Za-z0-9+#.-]+)/i);
        var language = match ? match[1] : '';
        var text = (code.textContent || '').replace(/\n+$/, '');
        return '\n\n```' + language + '\n' + text + '\n```\n\n';
      }
    });

    service.addRule('webReaderTable', {
      filter: function (node) {
        return node.nodeName === 'TABLE';
      },
      replacement: function (content, node) {
        var rows = [];
        var trs = node.querySelectorAll('tr');
        for (var i = 0; i < trs.length; i += 1) {
          var cells = trs[i].querySelectorAll('th, td');
          if (!cells.length) {
            continue;
          }
          var row = [];
          for (var j = 0; j < cells.length; j += 1) {
            var text = (cells[j].textContent || '')
              .replace(/\s+/g, ' ')
              .trim()
              .replace(/\|/g, '\\|');
            row.push(text);
          }
          rows.push(row);
        }
        if (!rows.length) {
          return content;
        }
        var width = rows.reduce(function (max, row) {
          return Math.max(max, row.length);
        }, 0);
        var lines = [];
        rows.forEach(function (row, index) {
          while (row.length < width) {
            row.push('');
          }
          lines.push('| ' + row.join(' | ') + ' |');
          if (index === 0) {
            lines.push('| ' + new Array(width + 1).join('--- | ') + '|');
          }
        });
        return '\n\n' + lines.join('\n') + '\n\n';
      }
    });

    service.addRule('webReaderImage', {
      filter: 'img',
      replacement: function (content, node) {
        var alt = node.getAttribute('alt') || '';
        var src = node.getAttribute('src') || '';
        var title = node.getAttribute('title') || '';
        if (!src) {
          return alt ? '\n\n' + alt + '\n\n' : '';
        }
        return '\n\n![' + alt + '](' + src + (title ? ' "' + title + '"' : '') + ')\n\n';
      }
    });

    service.keep(function (node) {
      return node.nodeName === 'FIGURE' || node.nodeName === 'FIGCAPTION';
    });

    return service;
  }

  function heuristicContainer(doc, charThreshold) {
    var candidates = [];
    var selectors = FALLBACK_CONTAINERS.concat(['body']);
    selectors.forEach(function (selector) {
      var nodes;
      try {
        nodes = doc.querySelectorAll(selector);
      } catch (error) {
        return;
      }
      for (var i = 0; i < nodes.length; i += 1) {
        candidates.push(nodes[i]);
      }
    });

    var best = null;
    var bestScore = 0;
    candidates.forEach(function (candidate) {
      var text = (candidate.textContent || '').trim();
      if (text.length < charThreshold) {
        return;
      }
      var linkText = 0;
      var links = candidate.querySelectorAll('a');
      for (var i = 0; i < links.length; i += 1) {
        linkText += (links[i].textContent || '').trim().length;
      }
      var linkDensity = linkText / text.length;
      var paragraphs = candidate.querySelectorAll('p').length;
      var score = text.length * (1 - linkDensity) * (1 + Math.min(paragraphs, 20) / 20);
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    });

    return best || doc.body;
  }

  function truncate(text, maxChars) {
    if (!maxChars || text.length <= maxChars) {
      return { text: text, truncated: false };
    }
    return { text: text.slice(0, maxChars), truncated: true };
  }

  function extractFromDocument(source, options) {
    var base = source.baseURI || document.baseURI;
    var doc = cloneDocument(source);
    absolutize(doc, base);
    if (options.keepImages) {
      normaliseImages(doc);
    }
    stripNoise(doc, options.dropSelectors);

    var warnings = [];
    var article = null;
    var mode = 'readability';

    if (options.container) {
      var forced = doc.querySelector(options.container);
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
        warnings.push('container not found: ' + options.container);
      }
    }

    if (!article && typeof Readability === 'function') {
      try {
        article = new Readability(doc, {
          charThreshold: options.charThreshold,
          keepClasses: false,
          nbTopCandidates: 5
        }).parse();
      } catch (error) {
        warnings.push('readability failed: ' + error.message);
        article = null;
      }
    }

    if (!article) {
      var container = heuristicContainer(doc, options.charThreshold);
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

    var turndown = createTurndown();
    var markdown = turndown.turndown(article.content || '');
    markdown = markdown.replace(/\n{3,}/g, '\n\n').trim();
    var text = (article.textContent || '').replace(/\n{3,}/g, '\n\n').trim();

    var markdownResult = truncate(markdown, options.maxChars);
    var textResult = truncate(text, options.maxChars);
    if (markdownResult.truncated || textResult.truncated) {
      warnings.push('output truncated at ' + options.maxChars + ' characters');
    }

    var images = doc.querySelectorAll('img').length;

    var result = {
      ok: true,
      mode: mode,
      url: source.location ? source.location.href : base,
      title: article.title || doc.title || '',
      byline: article.byline || '',
      siteName: article.siteName || '',
      excerpt: article.excerpt || '',
      publishedTime: article.publishedTime || '',
      markdown: markdownResult.text,
      markdownLength: markdown.length,
      textLength: text.length,
      imageCount: images,
      truncated: markdownResult.truncated,
      warnings: warnings
    };
    if (options.includeText) {
      result.text = textResult.text;
    }
    return result;
  }

  function sameOriginFrames() {
    var frames = [];
    var iframes = document.querySelectorAll('iframe, frame');
    for (var i = 0; i < iframes.length; i += 1) {
      var frame = iframes[i];
      var frameDocument = null;
      try {
        frameDocument = frame.contentDocument;
      } catch (error) {
        frameDocument = null;
      }
      if (!frameDocument || !frameDocument.body) {
        continue;
      }
      frames.push(frameDocument);
    }
    return frames;
  }

  function frameCandidates() {
    var candidates = [];
    var iframes = document.querySelectorAll('iframe[src], frame[src]');
    for (var i = 0; i < iframes.length && candidates.length < 6; i += 1) {
      var src = iframes[i].getAttribute('src');
      if (!src || src.charAt(0) === 'about:') {
        continue;
      }
      var url = src;
      try {
        url = new URL(src, document.baseURI).href;
      } catch (error) {
        continue;
      }
      candidates.push({ url: url, note: 'content may live in this frame' });
    }
    return candidates;
  }

  function extract(options) {
    var sources = [document].concat(sameOriginFrames());
    var best = null;
    var errors = [];

    for (var i = 0; i < sources.length; i += 1) {
      var result;
      try {
        result = extractFromDocument(sources[i], options);
      } catch (error) {
        errors.push(error.message);
        continue;
      }
      if (!best || result.textLength > best.textLength) {
        best = result;
      }
    }

    if (!best) {
      return {
        ok: false,
        error: 'extraction failed',
        details: errors,
        url: location.href
      };
    }
    if (sources.length > 1) {
      best.sourcesInspected = sources.length;
      best.source = best.url === location.href ? 'main' : 'iframe';
    }
    if (best.textLength < (options.minChars || 200)) {
      best.frameCandidates = frameCandidates();
      best.warnings = (best.warnings || []).concat(
        'little text extracted: the article may render inside an iframe'
      );
    }
    if (errors.length) {
      best.warnings = (best.warnings || []).concat(errors);
    }
    return best;
  }

  var api = {
    extract: extract,
    version: '1.0.0'
  };
  window.__webReader = api;

  window.__webReaderExtract = function (extra) {
    var options = readOptions();
    Object.keys(extra || {}).forEach(function (key) {
      options[key] = extra[key];
    });
    return extract(options);
  };

  // The result is also published on a global so that tools which evaluate the
  // bundle inside a function body (Playwright / OpenCode Browse / Paseo) can
  // read it in a second call: `window.__webReaderResult`.
  window.__webReaderResult = window.__webReaderExtract();

  // The bundle's last statement is this IIFE, whose completion value is the
  // extraction result: browser tools that return the script completion value
  // (e.g. chrome-devtools evaluate_script with format: "script") hand it back.
  return window.__webReaderResult;
})();
