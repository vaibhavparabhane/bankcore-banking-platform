/**
 * BankCore Common Utility Functions (Shared Proxy)
 * Re-exports common utilities from shared/common.js for backward compatibility.
 */

export * from './shared/common.js';
import * as Common from './shared/common.js';

if (typeof window !== 'undefined') {
  Object.assign(window, Common);
}
