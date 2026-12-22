/**
 * @file common.js
 * @description Shared BankCore formatting and UI utility functions.
 * Re-exports clean pure formatters from ./utils/formatters.js and UI helpers.
 */

export * from './utils/formatters.js';
export { showToast } from './components/toast.js';
export { confirmDialog } from './components/dialog.js';
