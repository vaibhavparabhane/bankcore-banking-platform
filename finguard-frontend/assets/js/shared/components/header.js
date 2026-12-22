/**
 * @file header.js
 * @description Page Header component returning DOM element.
 */

import { el } from '../utils/dom.js';

/**
 * Create an accessible page header.
 * @param {Object} options
 * @param {string} options.title
 * @param {string} [options.description]
 * @param {HTMLElement|HTMLElement[]} [options.actions]
 * @returns {HTMLElement}
 */
export function pageHeader({ title, description = '', actions = null }) {
  const titleGroup = el('div', {
    className: 'dashboard-title-group',
    children: [
      el('h1', { className: 'page-heading', text: title }),
      description ? el('p', { text: description }) : null
    ].filter(Boolean)
  });

  const actionsContainer = el('div', { className: 'dashboard-actions' });
  if (actions) {
    if (Array.isArray(actions)) {
      actions.forEach(a => { if (a) actionsContainer.appendChild(a); });
    } else {
      actionsContainer.appendChild(actions);
    }
  }

  return el('header', {
    className: 'dashboard-header',
    children: [titleGroup, actionsContainer]
  });
}
