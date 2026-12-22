/**
 * @file states.js
 * @description Accessible Empty State and Error State DOM Components.
 */

import { el } from '../utils/dom.js';

/**
 * Empty state DOM component.
 * @param {Object} options
 * @param {string} [options.icon='🏦']
 * @param {string} options.title
 * @param {string} [options.description]
 * @param {string} [options.actionText]
 * @param {Function} [options.onAction]
 * @returns {HTMLElement}
 */
export function emptyState({ icon = '🏦', title, description = '', actionText = '', onAction = null }) {
  return el('div', {
    className: 'card-empty',
    attrs: { role: 'status', style: 'padding: 2.5rem 1rem; text-align: center;' },
    children: [
      el('div', { className: 'card-empty-icon', text: icon, attrs: { 'aria-hidden': 'true', style: 'font-size: 2.5rem; margin-bottom: 0.75rem;' } }),
      el('p', { className: 'card-empty-text', text: title, attrs: { style: 'font-size: var(--text-base); font-weight: 600; color: var(--text-main); margin-bottom: 0.35rem;' } }),
      description ? el('p', { text: description, attrs: { style: 'font-size: var(--text-sm); color: var(--text-muted); margin: 0 0 1rem 0; max-width: 480px; margin-inline: auto;' } }) : null,
      (actionText && onAction) ? el('button', {
        className: 'btn btn-primary btn-sm',
        text: actionText,
        attrs: { type: 'button' },
        on: { click: onAction }
      }) : null
    ].filter(Boolean)
  });
}

/**
 * Error state DOM component with retry button.
 * @param {Object} options
 * @param {string} [options.title='Unable to load content']
 * @param {string} options.message
 * @param {Function} [options.onRetry]
 * @returns {HTMLElement}
 */
export function errorState({ title = 'Unable to load content', message, onRetry = null }) {
  return el('div', {
    className: 'card',
    attrs: { role: 'alert', style: 'padding: 2rem 1.5rem; text-align: center; border-color: var(--danger-border); background-color: var(--danger-bg); margin: 1rem 0;' },
    children: [
      el('p', { text: title, attrs: { style: 'color: var(--danger-text); font-weight: 700; margin-bottom: 0.35rem;' } }),
      el('p', { text: message || 'An unexpected error occurred.', attrs: { style: 'color: var(--text-muted); font-size: var(--text-sm); margin-bottom: 1rem;' } }),
      onRetry ? el('button', {
        className: 'btn btn-secondary btn-sm',
        text: 'Try again',
        attrs: { type: 'button' },
        on: { click: onRetry }
      }) : null
    ].filter(Boolean)
  });
}
