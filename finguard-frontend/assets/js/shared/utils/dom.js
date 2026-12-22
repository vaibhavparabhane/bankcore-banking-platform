/**
 * @file dom.js
 * @description Safe DOM Node Creation and Manipulation Utilities.
 * Avoids raw string interpolation vulnerabilities by producing real DOM nodes.
 */

/**
 * Create a DOM element with attributes, event listeners, classes, and children.
 * @param {string} tag - HTML tag name
 * @param {Object} [options={}] - Config object
 * @param {string|string[]} [options.className]
 * @param {Object} [options.attrs] - Key-value HTML attributes
 * @param {Object} [options.dataset] - Data attributes
 * @param {Object} [options.on] - Event listeners (e.g. { click: fn })
 * @param {string} [options.text] - Safe plain textContent
 * @param {string} [options.html] - HTML content (use only with sanitized/static markup)
 * @param {(Node|string)[]} [options.children]
 * @returns {HTMLElement}
 */
export function el(tag, options = {}) {
  const node = document.createElement(tag);

  if (options.className) {
    if (Array.isArray(options.className)) {
      node.classList.add(...options.className.filter(Boolean));
    } else if (typeof options.className === 'string') {
      node.className = options.className;
    }
  }

  if (options.attrs) {
    for (const [k, v] of Object.entries(options.attrs)) {
      if (v !== null && v !== undefined && v !== false) {
        node.setAttribute(k, v === true ? '' : String(v));
      }
    }
  }

  if (options.dataset) {
    for (const [k, v] of Object.entries(options.dataset)) {
      if (v !== null && v !== undefined) {
        node.dataset[k] = String(v);
      }
    }
  }

  if (options.on) {
    for (const [evt, handler] of Object.entries(options.on)) {
      if (typeof handler === 'function') {
        node.addEventListener(evt, handler);
      }
    }
  }

  if (options.text !== undefined && options.text !== null) {
    node.textContent = String(options.text);
  } else if (options.html) {
    node.innerHTML = options.html;
  }

  if (options.children && Array.isArray(options.children)) {
    for (const child of options.children) {
      if (child instanceof Node) {
        node.appendChild(child);
      } else if (child !== null && child !== undefined && child !== false) {
        node.appendChild(document.createTextNode(String(child)));
      }
    }
  }

  return node;
}

/**
 * Remove all child nodes from a container.
 * @param {HTMLElement} parent
 */
export function clearNode(parent) {
  if (!parent) return;
  while (parent.firstChild) {
    parent.removeChild(parent.firstChild);
  }
}

/**
 * Replace all children of a parent with new nodes.
 * @param {HTMLElement} parent
 * @param {...(Node|string)} children
 */
export function replaceContent(parent, ...children) {
  if (!parent) return;
  clearNode(parent);
  for (const child of children) {
    if (child instanceof Node) {
      parent.appendChild(child);
    } else if (child !== null && child !== undefined) {
      parent.appendChild(document.createTextNode(String(child)));
    }
  }
}
