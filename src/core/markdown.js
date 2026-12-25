import { isDecorativeImage } from './prepare.js';

export function createTurndown() {
  const service = new TurndownService({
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
      return node.nodeName === 'PRE' && node.firstChild && node.firstChild.nodeName === 'CODE';
    },
    replacement: function (content, node) {
      const code = node.firstChild;
      const className = (code.className || '') + ' ' + (node.className || '');
      const match = className.match(/(?:language|lang|highlight-source|brush:?)[-_:\s]([A-Za-z0-9+#.-]+)/i);
      const language = match ? match[1] : '';
      const text = (code.textContent || '').replace(/\n+$/, '');
      return '\n\n```' + language + '\n' + text + '\n```\n\n';
    }
  });

  service.addRule('webReaderTable', {
    filter: function (node) {
      return node.nodeName === 'TABLE';
    },
    replacement: function (content, node) {
      const rows = [];
      for (const row of node.querySelectorAll('tr')) {
        const cells = row.querySelectorAll('th, td');
        if (!cells.length) {
          continue;
        }
        const values = [];
        for (const cell of cells) {
          values.push(
            (cell.textContent || '')
              .replace(/\s+/g, ' ')
              .trim()
              .replace(/\|/g, '\\|')
          );
        }
        rows.push(values);
      }
      if (!rows.length) {
        return content;
      }
      const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
      const lines = [];
      rows.forEach((row, index) => {
        while (row.length < width) {
          row.push('');
        }
        lines.push('| ' + row.join(' | ') + ' |');
        if (index === 0) {
          lines.push('| ' + new Array(width).fill('---').join(' | ') + ' |');
        }
      });
      return '\n\n' + lines.join('\n') + '\n\n';
    }
  });

  service.addRule('webReaderImage', {
    filter: 'img',
    replacement: function (content, node) {
      const image = imageMarkdown(node);
      return image ? '\n\n' + image + '\n\n' : '';
    }
  });

  service.addRule('webReaderFigure', {
    filter: function (node) {
      return node.nodeName === 'FIGURE';
    },
    replacement: function (content, node) {
      const blocks = figureMarkdown(node);
      return blocks.length ? '\n\n' + blocks.join('\n\n') + '\n\n' : content;
    }
  });

  service.addRule('webReaderVideo', {
    filter: function (node) {
      return node.nodeName === 'VIDEO';
    },
    replacement: function (content, node) {
      const src = mediaSource(node);
      return src ? '\n\n[Video](' + markdownUrl(src) + ')\n\n' : '';
    }
  });

  service.addRule('webReaderAudio', {
    filter: function (node) {
      return node.nodeName === 'AUDIO';
    },
    replacement: function (content, node) {
      const src = mediaSource(node);
      return src ? '\n\n[Audio](' + markdownUrl(src) + ')\n\n' : '';
    }
  });

  service.addRule('webReaderFigcaption', {
    filter: function (node) {
      return node.nodeName === 'FIGCAPTION' && !node.closest('figure');
    },
    replacement: function (content, node) {
      const caption = normaliseText(node.textContent || '');
      return caption ? '\n\n*' + escapeMarkdownText(caption) + '*\n\n' : '';
    }
  });

  return service;
}

function normaliseText(value) {
  return (value || '').replace(/\s+/g, ' ').trim();
}

function escapeMarkdownText(value) {
  return (value || '').replace(/([\\`*_{}[\]()#+<>|-])/g, '\\$1');
}

function markdownUrl(value) {
  return (value || '')
    .replace(/ /g, '%20')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29');
}

function mediaSource(node) {
  if (!node) {
    return '';
  }
  const direct = node.getAttribute('src') || '';
  if (direct) {
    return direct;
  }
  if (node.nodeName === 'PICTURE') {
    const source = node.querySelector('source[srcset]');
    const candidate = (source?.getAttribute('srcset') || '').split(',')[0] || '';
    return candidate.trim().split(/\s+/)[0] || '';
  }
  const source = node.querySelector('source[src]');
  return source?.getAttribute('src') || '';
}

function imageMarkdown(node) {
  const src = node.getAttribute('src') || mediaSource(node.parentElement);
  if (!src || isDecorativeImage(node)) {
    return '';
  }
  const alt = normaliseText(node.getAttribute('alt') || '');
  const title = node.getAttribute('title') || '';
  const titleSuffix = title ? ' "' + title.replace(/"/g, '\\"') + '"' : '';
  return '![' + escapeMarkdownText(alt) + '](' + markdownUrl(src) + titleSuffix + ')';
}

function figureMarkdown(node) {
  const caption = normaliseText(node.querySelector('figcaption')?.textContent || '');
  const media = Array.from(node.querySelectorAll('img, video, audio'));
  const blocks = [];
  const described = [];

  for (const item of media) {
    if (item.nodeName === 'IMG') {
      const image = imageMarkdown(item);
      if (!image) {
        continue;
      }
      const alt = normaliseText(item.getAttribute('alt') || '');
      blocks.push(image);
      described.push({ type: 'image', label: alt });
      continue;
    }

    const src = mediaSource(item);
    if (!src) {
      continue;
    }
    const label = item.nodeName === 'VIDEO' ? 'Video' : 'Audio';
    blocks.push('[' + label + '](' + markdownUrl(src) + ')');
    described.push({ type: item.nodeName === 'VIDEO' ? 'video' : 'audio', label });
  }

  if (!blocks.length) {
    return [];
  }

  if (caption) {
    const escapedCaption = escapeMarkdownText(caption);
    if (described.length === 1 && described[0].type === 'image' && !described[0].label) {
      blocks[0] = blocks[0].replace(/^!\[\]/, '![' + escapedCaption + ']');
    } else {
      blocks.push('*' + escapedCaption + '*');
    }
  }

  return blocks;
}

export function toMarkdown(html) {
  if (!html) {
    return '';
  }
  return createTurndown()
    .turndown(html)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
