/**
 * @file toast.js
 * @description Accessible Toast Notification Component using WCAG 2.1 AA aria-live region.
 */

import { el } from '../utils/dom.js';

let toastContainer = null;

function ensureToastContainer() {
  if (!toastContainer || !document.body.contains(toastContainer)) {
    toastContainer = document.getElementById('toast-container');
    if (!toastContainer) {
      toastContainer = el('div', {
        className: 'toast-container',
        attrs: {
          id: 'toast-container',
          'aria-live': 'polite',
          'aria-atomic': 'true'
        }
      });
      document.body.appendChild(toastContainer);
    }
  }
  return toastContainer;
}

/**
 * Display a toast notification.
 * @param {string} message
 * @param {'success'|'error'|'warning'|'info'} [type='info']
 * @param {number} [duration=4000]
 */
export function showToast(message, type = 'info', duration = 4000) {
  const container = ensureToastContainer();

  const icons = {
    success: '✓',
    error: '✕',
    warning: '⚠️',
    info: 'ℹ'
  };

  const toast = el('div', {
    className: `toast toast-${type}`,
    attrs: { role: type === 'error' ? 'alert' : 'status' },
    children: [
      el('span', { text: icons[type] || 'ℹ', attrs: { 'aria-hidden': 'true', style: 'font-weight: 700; margin-right: 6px;' } }),
      el('span', { text: message, attrs: { style: 'flex: 1;' } })
    ]
  });

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.2s ease';
    setTimeout(() => toast.remove(), 200);
  }, duration);
}
