export function hostnameOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch (error) {
    return '';
  }
}

function matchesDomain(hostname, domain) {
  const pattern = domain.trim().toLowerCase();
  if (!pattern) {
    return false;
  }
  if (pattern.charAt(0) === '*') {
    const suffix = pattern.slice(1).replace(/^\./, '').toLowerCase();
    return hostname.endsWith('.' + suffix);
  }
  return hostname === pattern;
}

export function matchRule(rules, url) {
  const hostname = hostnameOf(url);
  if (!hostname || !rules || !rules.rules) {
    return null;
  }
  for (const rule of rules.rules) {
    for (const domain of rule.domains || []) {
      if (matchesDomain(hostname, domain)) {
        return rule;
      }
    }
  }
  return null;
}

function removeSubtrees(root, selectors) {
  for (const selector of selectors || []) {
    let nodes;
    try {
      nodes = root.querySelectorAll(selector);
    } catch (error) {
      continue;
    }
    for (const node of nodes) {
      if (node.parentNode) {
        node.parentNode.removeChild(node);
      }
    }
  }
}

export function ruleContent(doc, rule) {
  let nodes;
  try {
    nodes = doc.querySelectorAll(rule.selector);
  } catch (error) {
    return null;
  }
  if (!nodes || !nodes.length) {
    return null;
  }

  const parts = [];
  const textParts = [];
  let images = 0;
  for (const node of nodes) {
    removeSubtrees(node, rule.exclude);
    parts.push(node.innerHTML);
    textParts.push(node.textContent || '');
    images += node.querySelectorAll('img').length;
  }

  let title = doc.title || '';
  if (rule.titleSelector) {
    const picked = doc.querySelector(rule.titleSelector);
    if (picked && (picked.textContent || '').trim()) {
      title = picked.textContent.trim();
    }
  }

  return {
    title,
    content: parts.join('\n'),
    textContent: textParts.join('\n'),
    images,
    byline: '',
    excerpt: '',
    publishedTime: ''
  };
}
