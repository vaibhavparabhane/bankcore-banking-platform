/**
 * @file guard.js
 * @description BankCore Client-Side Page Guard.
 * Enforces strict role area separation and redirects invalid or unauthorized access.
 * (Note: Core security and authorization are strictly enforced by the backend).
 */

import { Auth } from './auth.js';

export function runPageGuard() {
  // 1. If not authenticated, redirect to sign-in page
  if (!Auth.isAuthenticated()) {
    const returnUrl = encodeURIComponent(window.location.pathname + window.location.search);
    window.location.href = `/login.html?returnUrl=${returnUrl}`;
    return false;
  }

  // 2. Validate user role
  const userRole = Auth.getUserRole();
  const allowedSystemRoles = ['ADMIN', 'BANK_OFFICER', 'CUSTOMER'];

  if (!userRole || !allowedSystemRoles.includes(userRole)) {
    // Unknown or retired role: sign out immediately with a clear message
    Auth.clearSession();
    window.location.href = '/login.html?error=unknown_role';
    return false;
  }

  // 3. Check area-based path restrictions
  const currentPath = window.location.pathname.toLowerCase();

  // Explicit script attribute override if provided (e.g. data-role="BANK_OFFICER")
  const currentScript = document.currentScript || document.querySelector('script[src*="guard.js"]');
  const scriptRoleAttr = currentScript ? currentScript.getAttribute('data-role') : null;

  if (scriptRoleAttr) {
    const allowed = scriptRoleAttr.split(',').map(r => r.trim().toUpperCase());
    if (!allowed.includes(userRole)) {
      window.location.href = '/unauthorized.html';
      return false;
    }
  }

  // Area separation rules: each role has its own dedicated folder
  if (currentPath.startsWith('/admin/') && userRole !== 'ADMIN') {
    window.location.href = '/unauthorized.html';
    return false;
  }
  if (currentPath.startsWith('/officer/') && userRole !== 'BANK_OFFICER') {
    window.location.href = '/unauthorized.html';
    return false;
  }
  if (currentPath.startsWith('/customer/') && userRole !== 'CUSTOMER') {
    window.location.href = '/unauthorized.html';
    return false;
  }

  return true;
}

// Auto-execute if loaded via script tag
if (typeof window !== 'undefined') {
  window.runPageGuard = runPageGuard;
  runPageGuard();
}
