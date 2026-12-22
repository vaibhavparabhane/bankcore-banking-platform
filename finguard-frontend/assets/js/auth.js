/**
 * BankCore Authentication Management (Shared Proxy)
 * Re-exports Auth from shared/auth.js for full backward compatibility across all modules.
 */

import { Auth, ALLOWED_ROLES } from './shared/auth.js';

export { Auth, ALLOWED_ROLES };

if (typeof window !== 'undefined') {
  window.Auth = Auth;
  window.ALLOWED_ROLES = ALLOWED_ROLES;
}

