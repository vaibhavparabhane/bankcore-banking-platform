/**
 * @file chips.js
 * @description Status Chips, Role Chips, and Money Text DOM Components.
 */

import { el } from '../utils/dom.js';
import { formatINR } from '../utils/formatters.js';

/**
 * Status chip DOM node.
 * @param {string} status - ACTIVE, FROZEN, CLOSED, VERIFIED, PENDING, LOCKED, etc.
 * @returns {HTMLElement}
 */
export function statusChip(status) {
  const s = String(status || '').toUpperCase();
  let className = 'badge badge-default';

  if (['ACTIVE','VERIFIED','RESOLVED','COMPLETED'].includes(s)) {
    className = 'badge badge-success';
  } else if (['FROZEN','PENDING','SUBMITTED','IN_REVIEW'].includes(s)) {
    className = 'badge badge-warning';
  } else if (['CLOSED','LOCKED','INACTIVE','REJECTED'].includes(s)) {
    className = 'badge badge-danger';
  }

  const label = s
    ? s.replace(/_/g, ' ').toLowerCase().replace(/^\w/, c => c.toUpperCase())
    : 'Unknown';

  return el('span', {
    className,
    text: label,
    attrs: { 'aria-label': `Status: ${label}` }
  });
}

/**
 * Role badge DOM node.
 * @param {string} role - ADMIN, BANK_OFFICER, CUSTOMER
 * @returns {HTMLElement}
 */
export function roleChip(role) {
  const r = String(role || '').toUpperCase();
  const roleMap = {
    ADMIN: 'Bank Admin',
    BANK_OFFICER: 'Bank Officer',
    CUSTOMER: 'Customer'
  };
  const label = roleMap[r] || (r ? r.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase()) : 'Unknown');
  return el('span', {
    className: 'badge badge-role',
    text: label,
    attrs: { 'aria-label': `Role: ${label}` }
  });
}

/**
 * Money text DOM node formatted in Indian Rupee format.
 * @param {string|number} amount
 * @param {string} [className='']
 * @returns {HTMLElement}
 */
export function moneyText(amount, className = 'account-balance-amount') {
  return el('span', {
    className,
    text: formatINR(amount),
    attrs: { 'aria-label': `Amount: ${formatINR(amount)}` }
  });
}
