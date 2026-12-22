/**
 * BankCore Layout & Shell Builder (Shared Proxy)
 * Re-exports Layout and ROLE_PAGES from shared/layout.js for backward compatibility.
 */

export { Layout, ROLE_PAGES } from './shared/layout.js';
import { Layout, ROLE_PAGES } from './shared/layout.js';

if (typeof window !== 'undefined') {
  window.Layout = Layout;
  window.ROLE_PAGES = ROLE_PAGES;
}
