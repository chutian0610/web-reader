const GENERATED_ID = /^(article|post|entry|content|node)-[0-9a-f]{6,}$/i;

export function selectorFor(node) {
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
