/**
 * @file layout.js
 * @description BankCore Responsive Layout Shell Builder.
 * Injects navy sidebar with dedicated Log out navigation, sticky topbar with user chip & signout,
 * and session inactivity watchdog.
 */

import { escapeHtml } from './common.js';
import { Auth } from './auth.js';
import { el } from './utils/dom.js';
import { confirmDialog } from './components/dialog.js';

export const ROLE_LABELS = {
  ADMIN: 'Bank Admin',
  BANK_OFFICER: 'Bank Officer',
  CUSTOMER: 'Customer'
};

export const ROLE_PAGES = {
  ADMIN: [
    { label: 'Dashboard', path: '/admin/dashboard.html', icon: 'dashboard' },
    { label: 'Users', path: '/admin/users.html', icon: 'users' },
    { label: 'Customers', path: '/admin/customers.html', icon: 'customers' },
    { label: 'Accounts', path: '/admin/accounts.html', icon: 'accounts' }
  ],
  BANK_OFFICER: [
    { label: 'Dashboard', path: '/officer/dashboard.html', icon: 'dashboard' },
    { label: 'Customers', path: '/officer/customers.html', icon: 'customers' },
    { label: 'Accounts', path: '/officer/accounts.html', icon: 'accounts' }
  ],
  CUSTOMER: [
    { label: 'Dashboard', path: '/customer/dashboard.html', icon: 'dashboard' },
    { label: 'Accounts', path: '/customer/accounts.html', icon: 'accounts' },
    { label: 'Profile', path: '/customer/profile.html', icon: 'profile' }
  ]
};

export const Layout = {
  roleMenus: ROLE_PAGES,

  getSvgIcon(name) {
    switch (name) {
      case 'dashboard':
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>';
      case 'accounts':
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>';
      case 'users':
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/></svg>';
      case 'customers':
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>';
      case 'profile':
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
      default:
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/></svg>';
    }
  },

  init(pageTitle = 'Dashboard') {
    const user = (typeof Auth !== 'undefined' && Auth.getUser) ? Auth.getUser() : null;
    const userRole = (user && user.role) ? user.role.toUpperCase() : 'CUSTOMER';
    const currentPath = window.location.pathname;

    const layoutContainer = document.getElementById('app-layout');
    if (!layoutContainer) return;

    // Get menu items for current role
    const menuItems = this.roleMenus[userRole] || this.roleMenus.CUSTOMER;

    // Build sidebar navigation links
    const navLinksHtml = menuItems
      .map(item => {
        const isActive = currentPath.endsWith(item.path) || (currentPath === '/' && item.path.includes('dashboard'));
        return `
          <a href="${item.path}" class="nav-link ${isActive ? 'active' : ''}" ${isActive ? 'aria-current="page"' : ''}>
            ${this.getSvgIcon(item.icon)}
            <span>${escapeHtml(item.label)}</span>
          </a>
        `;
      })
      .join('');

    const sidebarHtml = `
      <aside class="sidebar" aria-label="Main Navigation">
        <div class="sidebar-header">
          <div class="brand-logo" aria-hidden="true">FG</div>
          <span class="brand-title">BankCore</span>
        </div>
        <nav class="sidebar-nav">
          <div class="nav-links-group">
            ${navLinksHtml}
          </div>
        </nav>
      </aside>
    `;

    // Build top bar HTML
    const currentTheme = localStorage.getItem('finguard_theme') || 'light';
    const rawName = (user && typeof user.name === 'string') ? user.name.trim() : '';
    const emailPrefix = (user && typeof user.email === 'string' && user.email.includes('@'))
      ? user.email.split('@')[0].trim()
      : '';
    const displayName = rawName || emailPrefix || 'Account';
    const topBarHtml = `
      <header class="top-bar">
        <div class="top-bar-left"></div>
        <div class="top-bar-right">
          <div class="user-chip" title="${escapeHtml(displayName)}">
            <span class="user-name">${escapeHtml(displayName)}</span>
          </div>
          <button id="btn-theme-toggle" class="btn btn-secondary btn-sm btn-icon" aria-label="Toggle theme" title="Toggle theme">
            ${currentTheme === 'dark' ? '☀️' : '🌙'}
          </button>
          <button id="btn-signout" class="btn btn-secondary btn-sm btn-topbar-signout" title="Sign out of BankCore" aria-label="Sign out">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
              <polyline points="16 17 21 12 16 7"></polyline>
              <line x1="21" y1="12" x2="9" y2="12"></line>
            </svg>
            <span>Sign out</span>
          </button>
        </div>
      </header>
    `;

    // Wrap page content inside semantic landmark
    const originalContent = layoutContainer.innerHTML;
    layoutContainer.innerHTML = `
      <div id="inactivity-banner" class="inactivity-warning-banner" style="display: none;" role="alert">
        <span>⚠️ Your session will expire in 1 minute due to inactivity.</span>
        <button id="btn-keep-session" class="btn btn-primary btn-sm">Stay signed in</button>
      </div>
      <div class="app-shell">
        ${sidebarHtml}
        <div class="main-wrapper">
          ${topBarHtml}
          <main class="page-content" id="main-content" tabindex="-1">
            ${originalContent}
          </main>
        </div>
      </div>
      <div id="toast-container" class="toast-container" aria-live="polite" aria-atomic="true"></div>
    `;

    // Theme toggle listener
    const themeBtn = document.getElementById('btn-theme-toggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const active = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', active);
        localStorage.setItem('finguard_theme', active);
        themeBtn.textContent = active === 'dark' ? '☀️ Light' : '🌙 Dark';
      });
    }

    // Shared Sign out handler with confirmation dialog
    const handleLogout = async (e) => {
      if (e) e.preventDefault();
      const confirmed = await confirmDialog({
        title: 'Sign Out Confirmation',
        content: el('div', {
          attrs: { style: 'display: flex; gap: 0.85rem; align-items: flex-start;' },
          children: [
            el('div', { text: '🔒', attrs: { style: 'font-size: 1.5rem; line-height: 1; flex-shrink: 0;' } }),
            el('div', {
              children: [
                el('p', { text: 'Are you sure you want to log out of BankCore?', attrs: { style: 'margin: 0 0 0.35rem 0; font-weight: 600; color: var(--text-main); font-size: 0.875rem;' } }),
                el('p', { text: 'Your session will be closed and all access tokens terminated.', attrs: { style: 'margin: 0; color: var(--text-muted); font-size: 0.8125rem; line-height: 1.45;' } })
              ]
            })
          ]
        }),
        confirmText: 'Log Out',
        cancelText: 'Stay Signed In',
        isDanger: true
      });

      if (confirmed) {
        if (typeof Auth !== 'undefined' && Auth.logout) {
          Auth.logout();
        } else {
          localStorage.clear();
          sessionStorage.clear();
          window.location.href = '/login.html?logout=true';
        }
      }
    };

    // Attach to topbar signout, sidebar nav logout, and sidebar footer signout
    const signoutBtn = document.getElementById('btn-signout');
    if (signoutBtn) signoutBtn.addEventListener('click', handleLogout);

    const sidebarNavLogout = document.getElementById('sidebar-nav-logout');
    if (sidebarNavLogout) sidebarNavLogout.addEventListener('click', handleLogout);

    const sidebarSignoutBtn = document.getElementById('btn-sidebar-signout');
    if (sidebarSignoutBtn) sidebarSignoutBtn.addEventListener('click', handleLogout);
  }
};

if (typeof window !== 'undefined') {
  window.ROLE_PAGES = ROLE_PAGES;
  window.Layout = Layout;
}
