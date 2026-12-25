const SVG = 'http://www.w3.org/2000/svg'

function assign(node, props, children) {
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else if (key.startsWith('--')) node.style.setProperty(key, value)
    else if (value !== false && value !== undefined) node.setAttribute(key, value)
  }
  node.append(...children)
  return node
}

/** Text children are always added as text, never parsed as HTML. */
export const el = (tag, props = {}, ...children) => assign(document.createElement(tag), props, children)
export const svg = (tag, props = {}, ...children) => assign(document.createElementNS(SVG, tag), props, children)
