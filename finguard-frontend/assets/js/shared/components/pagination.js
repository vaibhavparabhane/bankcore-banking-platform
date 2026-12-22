/**
 * @file pagination.js
 * @description Accessible Table Pagination Component returning DOM node.
 * Renders two centered lines: summary on top, centered Previous / Page X of Y / Next controls below.
 */

import { el } from '../utils/dom.js';

/**
 * Render pagination controls.
 * @param {Object} options
 * @param {number} options.page - Current 1-based page index
 * @param {number} options.totalPages - Total calculated pages
 * @param {number} options.totalItems - Total item count
 * @param {number} options.limit - Items per page
 * @param {Function} options.onPageChange - Invoked with new page number
 * @returns {HTMLElement|DocumentFragment}
 */
export function pagination({ page, totalPages, totalItems, limit, onPageChange }) {
  if (!totalItems || totalItems <= 0) {
    return document.createDocumentFragment();
  }

  const safeTotalPages = Math.max(totalPages || 1, 1);
  const safePage = Math.max(1, Math.min(page || 1, safeTotalPages));
  const startItem = (safePage - 1) * limit + 1;
  const endItem = Math.min(safePage * limit, totalItems);

  const nav = el('nav', {
    className: 'table-pagination',
    attrs: { 'aria-label': 'Pagination' }
  });

  const info = el('div', {
    className: 'pagination-info',
    text: `Showing ${startItem} to ${endItem} of ${totalItems}`
  });
  nav.appendChild(info);

  const controls = el('div', { className: 'pagination-controls' });

  const isFirst = safePage <= 1;
  const isLast = safePage >= safeTotalPages;

  const prevBtn = el('button', {
    className: 'btn btn-secondary pagination-btn',
    text: 'Previous',
    attrs: {
      type: 'button',
      ...(isFirst ? { disabled: true, 'aria-disabled': 'true' } : { 'aria-disabled': 'false' }),
      'aria-label': 'Previous page'
    },
    on: {
      click: () => {
        if (!isFirst && onPageChange) onPageChange(safePage - 1);
      }
    }
  });

  const pageIndicator = el('span', {
    className: 'pagination-indicator',
    attrs: { 'aria-live': 'polite' },
    text: `Page ${safePage} of ${safeTotalPages}`
  });

  const nextBtn = el('button', {
    className: 'btn btn-secondary pagination-btn',
    text: 'Next',
    attrs: {
      type: 'button',
      ...(isLast ? { disabled: true, 'aria-disabled': 'true' } : { 'aria-disabled': 'false' }),
      'aria-label': 'Next page'
    },
    on: {
      click: () => {
        if (!isLast && onPageChange) onPageChange(safePage + 1);
      }
    }
  });

  controls.appendChild(prevBtn);
  controls.appendChild(pageIndicator);
  controls.appendChild(nextBtn);
  nav.appendChild(controls);

  return nav;
}
