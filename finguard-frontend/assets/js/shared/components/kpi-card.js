/**
 * @file kpi-card.js
 * @description KPI Card component returning DOM node.
 * Features loading skeleton, error retry, and tabular figures.
 */

import { el } from '../utils/dom.js';

/**
 * Create a KPI Metric Card.
 * @param {Object} options
 * @param {string} options.title
 * @param {string|number} options.value
 * @param {string} [options.subtext]
 * @param {boolean} [options.loading=false]
 * @param {string} [options.error=null]
 * @param {Function} [options.onRetry=null]
 * @returns {HTMLElement}
 */
export function kpiCard({ title, value, subtext = '', loading = false, error = null, onRetry = null }) {
  const card = el('div', { className: 'kpi-card', attrs: { role: 'region', 'aria-label': title } });

  const titleEl = el('span', { className: 'kpi-title', text: title });
  card.appendChild(titleEl);

  if (loading) {
    card.appendChild(el('div', { className: 'skeleton', attrs: { style: 'height: 32px; width: 60%; margin: 8px 0;' } }));
    card.appendChild(el('div', { className: 'skeleton', attrs: { style: 'height: 14px; width: 80%;' } }));
    return card;
  }

  if (error) {
    const errorContainer = el('div', {
      className: 'kpi-error-state',
      attrs: { style: 'margin-top: 8px;' },
      children: [
        el('span', { text: 'Failed to load', attrs: { style: 'color: var(--danger-text); font-size: 12px; display: block;' } }),
        onRetry ? el('button', {
          className: 'btn btn-secondary btn-sm',
          text: 'Retry',
          attrs: { type: 'button', style: 'margin-top: 4px; padding: 2px 8px; font-size: 11px;' },
          on: { click: onRetry }
        }) : null
      ].filter(Boolean)
    });
    card.appendChild(errorContainer);
    return card;
  }

  const valueEl = el('span', { className: 'kpi-value', text: String(value ?? 0) });
  card.appendChild(valueEl);

  if (subtext) {
    const subtextEl = el('span', { className: 'kpi-subtext', text: subtext });
    card.appendChild(subtextEl);
  }

  return card;
}
