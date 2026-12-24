/*
 * Browser entry point. Lives inside the generated bundle only: the build
 * concatenates the vendored libraries, the core modules and this file into a
 * single classic script, so the core functions are in scope here.
 */
export function browserExtract(extra) {
  function sameOriginFrames() {
    const frames = [];
    for (const frame of document.querySelectorAll('iframe, frame')) {
      let frameDocument = null;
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
    const candidates = [];
    for (const frame of document.querySelectorAll('iframe[src], frame[src]')) {
      const src = frame.getAttribute('src');
      if (!src || src.charAt(0) === 'about:') {
        continue;
      }
      let url = src;
      try {
        url = new URL(src, document.baseURI).href;
      } catch (error) {
        continue;
      }
      candidates.push({ url, note: 'content may live in this frame' });
      if (candidates.length >= 6) {
        break;
      }
    }
    return candidates;
  }

  function readOptions(extra) {
    const options = defaultOptions();
    const provided = window.__WEB_READER_OPTIONS__ || {};
    for (const key of Object.keys(provided)) {
      options[key] = provided[key];
    }
    for (const key of Object.keys(extra || {})) {
      options[key] = extra[key];
    }
    if (!Array.isArray(options.dropSelectors)) {
      options.dropSelectors = options.dropSelectors
        ? String(options.dropSelectors)
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean)
        : [];
    }
    if (!options.rules) {
      options.rules = WEB_READER_RULES;
    }
    return options;
  }

  function extract(extra) {
    const options = readOptions(extra);
    const sources = [document].concat(sameOriginFrames());
    let best = null;
    const errors = [];

    for (const source of sources) {
      let result;
      try {
        result = extractDocument(cloneDocument(source), Object.assign({}, options, {
          url: source.location ? source.location.href : options.url
        }));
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
        url: location.href,
        extractedAt: new Date().toISOString()
      };
    }
    if (sources.length > 1) {
      best.sourcesInspected = sources.length;
      best.source = best.url === location.href ? 'main' : 'iframe';
    }
    if (best.textLength < options.minChars) {
      best.frameCandidates = frameCandidates();
      best.warnings.push('little text extracted: the article may render inside an iframe');
    }
    if (errors.length) {
      best.warnings = best.warnings.concat(errors);
    }
    return best;
  }

  return extract(extra);
}

export function installBrowserApi() {
  window.__webReader = { version: '1.0.0', extract: browserExtract };
  window.__webReaderExtract = browserExtract;
  window.__webReaderResult = browserExtract();
  return window.__webReaderResult;
}
