import assert from 'node:assert/strict';
import test from 'node:test';
import { Window } from 'happy-dom';
import { extractHtml, loadVendors } from '../src/node/adapter.js';
import { matchRule, ruleContent } from '../src/core/rules.js';
import {
  absolutize,
  normaliseImages,
  stripAnchorLinks,
  stripNoise
} from '../src/core/prepare.js';
import { toMarkdown } from '../src/core/markdown.js';

function createDocument(html, url = 'https://example.com/post') {
  const window = new Window({ url });
  window.document.write(html);
  return window.document;
}

test('rules match the apex exactly and subdomains only through wildcards', () => {
  const rules = {
    version: 1,
    rules: [
      { domains: ['example.com'], selector: '.apex' },
      { domains: ['*.docs.example.com'], selector: '.wildcard' },
      { domains: ['api.example.com'], selector: '.api' }
    ]
  };

  assert.equal(matchRule(rules, 'https://www.example.com/post'), rules.rules[0]);
  assert.equal(matchRule(rules, 'https://team.docs.example.com/post'), rules.rules[1]);
  assert.equal(matchRule(rules, 'https://api.example.com/post'), rules.rules[2]);
  assert.equal(matchRule(rules, 'https://sub.example.com/post'), null);
  assert.equal(matchRule(rules, 'https://example.com.docs.example.net/post'), null);
  assert.equal(matchRule(rules, 'not a url'), null);
});

test('rule extraction joins matches, excludes noise and uses the title selector', () => {
  const document = createDocument(
    '<html><head><title>Page title</title></head><body>' +
      '<h1 class="custom-title">Custom title</h1>' +
      '<article><h1>First</h1><div class="comments">ignored comments</div>' +
      '<img src="/first.png"><img src="/broken.png"></article>' +
      '<article><h1>Second</h1></article>' +
      '</body></html>'
  );
  const content = ruleContent(document, {
    selector: 'article',
    exclude: ['.comments'],
    titleSelector: '.custom-title'
  });

  assert.equal(content.title, 'Custom title');
  assert.equal(content.images, 2);
  assert.match(content.textContent, /First/);
  assert.match(content.textContent, /Second/);
  assert.doesNotMatch(content.textContent, /ignored comments/);
  assert.equal(ruleContent(document, { selector: 'article:[' }), null);
});

test('DOM preparation resolves media, cleans anchors and removes page noise', () => {
  const document = createDocument(
    '<html><body class="ad">' +
      '<a href="/resolved">article link</a>' +
      '<a href="#kept">kept anchor</a>' +
      '<a href="#empty"></a>' +
      '<a class="headerlink" href="#automatic">¶</a>' +
      '<img src="/fallback.png" data-original="/lazy.png" srcset="a.png 1x" loading="lazy">' +
      '<div class="cookie-consent"><button>Accept</button></div>' +
      '<div class="advert"><p>buy things</p></div>' +
      '<main><p>' + 'surviving article body. '.repeat(12) + '</p></main>' +
      '</body></html>'
  );

  normaliseImages(document);
  absolutize(document, 'https://example.com/post');
  stripNoise(document, ['.custom-remove']);
  stripAnchorLinks(document);

  const link = document.querySelector('a[href="https://example.com/resolved"]');
  assert.equal(link.getAttribute('href'), 'https://example.com/resolved');
  assert.ok(document.querySelector('a[href="#kept"]'));
  assert.ok(!document.querySelector('a[href$="#empty"]'));
  assert.ok(!document.querySelector('a.headerlink'));

  const image = document.querySelector('img');
  assert.equal(image.getAttribute('src'), 'https://example.com/lazy.png');
  assert.equal(image.hasAttribute('srcset'), false);
  assert.equal(image.hasAttribute('loading'), false);

  assert.ok(document.querySelector('main'));
  assert.ok(!document.querySelector('.cookie-consent'));
  assert.ok(!document.querySelector('.advert'));
});

test('Markdown conversion preserves code language and escapes table pipes', () => {
  loadVendors();

  const window = new Window({ url: 'https://example.com/post' });
  const previousDocument = globalThis.document;
  globalThis.document = window.document;
  try {
    assert.match(
      toMarkdown('<pre><code class="lang-python">print(1)</code></pre>'),
      /```python\nprint\(1\)\n```/
    );
    assert.match(
      toMarkdown('<table><tr><th>a|b</th><th>c</th></tr><tr><td>1</td><td>2</td></tr></table>'),
      /\| a\\\|b \| c \|\n\| --- \| --- \|\n\| 1 \| 2 \|/
    );
  } finally {
    globalThis.document = previousDocument;
  }
});

test('forced containers respect text inclusion and character limits', () => {
  const html =
    '<html><head><title>Forced container</title></head><body>' +
    '<nav>navigation</nav>' +
    '<div class="article"><p>' + 'repeat this sentence. '.repeat(30) + '</p></div>' +
    '</body></html>';
  const result = extractHtml(html, {
    url: 'https://forced.example/post',
    container: '.article',
    includeText: true,
    maxChars: 80
  });

  assert.equal(result.mode, 'selector');
  assert.ok(result.markdown.length <= 80);
  assert.equal(result.truncated, true);
  assert.equal(result.markdownLength > 80, true);
  assert.equal(result.text.length, 80);
  assert.ok(result.textLength > 80);
  assert.ok(!result.markdown.includes('navigation'));
});

test('figures become portable Markdown media and decorative icons are removed', () => {
  const html =
    '<html><body><div class="article">' +
    '<a href="/docs"><img src="/icons/external-link.svg"></a>' +
    '<img src="/icons/heading-link.svg" width="16" height="16">' +
    '<figure>' +
    '<img src="/architecture.png" alt="Architecture">' +
    '<figcaption>Diagram of the architecture.</figcaption>' +
    '</figure>' +
    '<figure>' +
    '<video controls><source src="/clip.mp4" type="video/mp4"></video>' +
    '<figcaption>Gameplay recording.</figcaption>' +
    '</figure>' +
    '<figure>' +
    '<audio controls><source src="/sound.mp3" type="audio/mpeg"></audio>' +
    '<figcaption>Sound sample.</figcaption>' +
    '</figure>' +
    '<figure><img src="/photo.png"><figcaption>Photo caption.</figcaption></figure>' +
    '</div></body></html>';
  const result = extractHtml(html, {
    url: 'https://media.example/post',
    container: '.article'
  });

  assert.match(result.markdown, /!\[Architecture\]\(https:\/\/media\.example\/architecture\.png\)/);
  assert.match(result.markdown, /\*Diagram of the architecture\.\*/);
  assert.match(result.markdown, /\[Video\]\(https:\/\/media\.example\/clip\.mp4\)/);
  assert.match(result.markdown, /\*Gameplay recording\.\*/);
  assert.match(result.markdown, /\[Audio\]\(https:\/\/media\.example\/sound\.mp3\)/);
  assert.match(result.markdown, /!\[Photo caption\.\]\(https:\/\/media\.example\/photo\.png\)/);
  assert.doesNotMatch(result.markdown, /<figure|<video|<audio|<figcaption/);
  assert.doesNotMatch(result.markdown, /external-link\.svg|heading-link\.svg|\[\]\(https:\/\/media\.example\/docs\)/);
  assert.equal(result.imageCount, 2);
  assert.equal(result.videoCount, 1);
  assert.equal(result.audioCount, 1);
});
