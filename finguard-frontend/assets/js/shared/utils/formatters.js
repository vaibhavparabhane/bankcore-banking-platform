/**
 * @file formatters.js
 * @description Pure data formatting functions for BankCore Core Banking.
 * Includes Indian numbering grouping (INR), masked account numbers, and accessible date strings.
 */

/**
 * Format monetary amount into Indian Rupee (₹) format with 2 decimals.
 * Follows Lakhs and Crores grouping (e.g., ₹12,34,567.89).
 * Never performs float math; treats money string values with strict decimal precision.
 * @param {string|number} amount
 * @returns {string}
 */
export function formatINR(amount) {
  if (amount === null || amount === undefined || amount === '') return '₹0.00';

  const str = String(amount).trim();
  if (/^[•*]+$/.test(str)) return "₹••••••";
  if (!/^-?\d+(\.\d+)?$/.test(str)) return "—";
  const isNegative = str.startsWith('-');
  const cleanStr = isNegative ? str.slice(1) : str;

  const parts = cleanStr.split('.');
  let integerPart = parts[0] || '0';
  let decimalPart = parts[1] || '00';

  // Ensure exactly 2 decimals
  if (decimalPart.length === 1) {
    decimalPart += '0';
  } else if (decimalPart.length > 2) {
    decimalPart = decimalPart.substring(0, 2);
  }

  // Indian number grouping: right-most 3 digits, then groups of 2 digits
  let lastThree = integerPart.slice(-3);
  const otherNumbers = integerPart.slice(0, -3);

  if (otherNumbers !== '') {
    lastThree = ',' + lastThree;
  }
  const formattedInteger = otherNumbers.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + lastThree;

  return `${isNegative ? '-' : ''}₹${formattedInteger}.${decimalPart}`;
}

/**
 * Mask an account number showing only the last 4 digits (e.g., •••• 4589).
 * @param {string} accountNumber
 * @returns {string}
 */
export function maskAccountNumber(accountNumber) {
  if (!accountNumber) return '••••';
  const str = String(accountNumber).trim();
  if (str.length <= 4) return str;
  const last4 = str.slice(-4);
  return `•••• ${last4}`;
}

/**
 * Format ISO datetime into standard readable date (e.g., 26 Nov 2026, 14:30).
 * @param {string|Date} dateStr
 * @returns {string}
 */
export function formatDate(dateStr) {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return String(dateStr);
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(d);
  } catch {
    return String(dateStr);
  }
}

/**
 * Format date into concise short format (e.g., 26 Nov 2026).
 * @param {string|Date} dateStr
 * @returns {string}
 */
export function formatShortDate(dateStr) {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return String(dateStr);
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    }).format(d);
  } catch {
    return String(dateStr);
  }
}

/**
 * Format current timestamp for "Last updated" indicators.
 * @param {Date} [d=new Date()]
 * @returns {string}
 */
export function formatCurrentTime(d = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).format(d);
  } catch {
    return d.toLocaleTimeString();
  }
}

/**
 * Format relative elapsed time (e.g., "5m ago", "2h ago").
 * @param {string|Date} dateVal
 * @returns {string}
 */
export function formatRelativeTime(dateVal) {
  if (!dateVal) return '—';
  try {
    const d = new Date(dateVal);
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - d.getTime()) / 1000);

    if (diffSec < 60) return 'just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDays = Math.floor(diffHr / 24);
    return `${diffDays}d ago`;
  } catch {
    return '—';
  }
}

/**
 * Basic HTML escaping for safe injection.
 * @param {any} val
 * @returns {string}
 */
export function escapeHtml(val) {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Convert a server decimal string to exact paise. No binary floating point. */
export function moneyPaise(value) {
  const str=String(value??'').trim();
  if(!/^-?\d+(\.\d{1,2})?$/.test(str)) throw new Error('Invalid decimal amount');
  const sign=str.startsWith('-')?-1n:1n;
  const [whole,fraction='']=str.replace(/^-/,'').split('.');
  return sign*(BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0')));
}
