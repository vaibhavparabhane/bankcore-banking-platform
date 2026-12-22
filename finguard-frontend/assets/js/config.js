/**
 * BankCore Client Configuration (Shared Proxy)
 * Re-exports CONFIG from shared/config.js for backward compatibility.
 */

export { CONFIG } from './shared/config.js';
import { CONFIG } from './shared/config.js';

if (typeof window !== 'undefined') {
  window.CONFIG = CONFIG;
}
