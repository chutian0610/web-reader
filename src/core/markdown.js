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
      const alt = node.getAttribute('alt') || '';
      const src = node.getAttribute('src') || '';
      const title = node.getAttribute('title') || '';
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

export function toMarkdown(html) {
  if (!html) {
    return '';
  }
  return createTurndown()
    .turndown(html)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
