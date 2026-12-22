/**
 * @file app.js
 * @description Single Universal Application Bootstrap for BankCore Core Banking.
 * Enforces session verification, strict RBAC guard, layout injection, and page module mounting.
 * Eliminates all flashes of wrong content and ensures unified behavior across all roles.
 */

import { Auth } from './shared/auth.js';
import { PAGE_REGISTRY, ROLE_MENUS } from './pages/registry.js';
import { escapeHtml } from './shared/utils/formatters.js';
import { el } from './shared/utils/dom.js';
import { installQuickNavigation } from './shared/components/quick-navigation.js';
import { confirmDialog } from './shared/components/dialog.js';

export const ROLE_LABELS = {
  ADMIN: 'Bank Admin',
  BANK_OFFICER: 'Bank Officer',
  CUSTOMER: 'Customer'
};

function getSvgIcon(name) {
  switch (name) {
    case 'dashboard':
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>';
    case 'transfer':
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7h17l-4-4M21 17H4l4 4M20 7l-4 4M4 17l4-4"/></svg>';
    case 'statement':
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 3h11l3 3v15H5zM8 9h8m-8 4h8m-8 4h5"/></svg>';
    case 'support':
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 13a9 9 0 1 1 18 0v5h-4v-6h4M3 12h4v6H3zM17 18v3h-5"/></svg>';
    case 'cash':
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M5 12h1m12 0h1"/></svg>';
    case 'shield':
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM8 12l3 3 5-6"/></svg>';
    case 'accounts':
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>';
    case 'users':
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/></svg>';
    case 'customers':
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>';
    case 'profile':
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
    default:
      return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/></svg>';
  }
}

async function bootstrap() {
  const shellContainer = document.getElementById('app-shell');
  if (!shellContainer) return;

  // Keep page hidden while session and role are being validated
  shellContainer.innerHTML = '<div class="app-boot" role="status"><strong>BankCore</strong><p>Verifying your session…</p></div>';
  shellContainer.style.opacity = '1';
  shellContainer.style.transition = 'opacity 0.15s ease';

  // 1. Identify Target Page from data-page attribute
  const scriptTag = document.currentScript || document.querySelector('script[data-page]');
  const pageId = scriptTag ? scriptTag.getAttribute('data-page') : null;

  if (!pageId || !PAGE_REGISTRY[pageId]) {
    console.error(`BankCore Bootstrap: Page "${pageId}" is not registered in PAGE_REGISTRY.`);
    window.location.href = '/not-found.html';
    return;
  }

  const pageConfig = PAGE_REGISTRY[pageId];

  // 2. Verify Session with Backend
  const user = await Auth.verifySession();
  if (!user) {
    const returnUrl = encodeURIComponent(window.location.pathname + window.location.search);
    window.location.href = `/login.html?returnUrl=${returnUrl}`;
    return;
  }

  // 3. Strict Role-Based Access Control (RBAC)
  const userRole = (user.role || '').toUpperCase();
  if (!pageConfig.roles.includes(userRole)) {
    window.location.href = '/unauthorized.html';
    return;
  }

  // 4. Build Responsive Navigation Shell
  document.title = `${pageConfig.title} — BankCore`;
  const currentPath = window.location.pathname;
  const menuItems = ROLE_MENUS[userRole] || ROLE_MENUS.CUSTOMER;

  const navLinksHtml = menuItems
    .map(item => {
      const isActive = item.pageId === pageId || currentPath.endsWith(item.path);
      const separator = item.icon==='support' ? '<div class="nav-section-title second">Service & support</div>' : item.icon==='cash' ? '<div class="nav-section-title second">Branch transactions</div>' : '';
      return `
        ${separator}<a href="${item.path}" class="nav-link ${isActive ? 'active' : ''}" ${isActive ? 'aria-current="page"' : ''}>
          ${getSvgIcon(item.icon)}
          <span>${escapeHtml(item.label)}</span>
        </a>
      `;
    })
    .join('');

  const currentTheme = localStorage.getItem('finguard_theme') || 'light';
  document.documentElement.setAttribute('data-theme', currentTheme);

  const sidebarHtml = `
    <aside class="sidebar" aria-label="Main Navigation">
      <div class="sidebar-header">
        <div class="brand-group">
          <div class="brand-logo" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m8 12 3 3 5-6"/></svg></div>
          <div><span class="brand-title">BankCore</span><div class="brand-subtitle">Digital banking</div></div>
        </div>
        <button id="btn-sidebar-collapse" class="btn-sidebar-toggle-inner" title="Collapse sidebar" aria-label="Collapse sidebar">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="15 18 9 12 15 6"></polyline>
          </svg>
        </button>
      </div>
      <nav class="sidebar-nav">
        <div class="nav-section-title">${userRole==="CUSTOMER"?"Personal banking":userRole==="BANK_OFFICER"?"Branch workspace":"Bank administration"}</div>
        <div class="nav-links-group">
          ${navLinksHtml}
        </div>
      </nav>
      <div class="sidebar-footer"><span class="workspace-dot"></span><div><strong>${escapeHtml(ROLE_LABELS[userRole])}</strong><div>Banking workspace</div></div></div>
    </aside>
  `;

  const rawName = (user && typeof user.name === 'string') ? user.name.trim() : '';
  const emailPrefix = (user && typeof user.email === 'string' && user.email.includes('@'))
    ? user.email.split('@')[0].trim()
    : '';
  const displayName = rawName || emailPrefix || 'Account';
  const userChipHtml = `
    <div class="user-chip" title="${escapeHtml(displayName)}">
      <span class="user-avatar">${escapeHtml(displayName.slice(0, 1).toUpperCase())}</span>
      <span class="user-chip-details"><span class="user-name">${escapeHtml(displayName)}</span><span class="user-role">${escapeHtml(ROLE_LABELS[userRole])}</span></span>
    </div>
  `;
  const themeToggleHtml = `
    <button id="btn-theme-toggle" class="btn btn-secondary btn-sm btn-icon" aria-label="Toggle theme" title="Toggle theme">
      ${currentTheme === 'dark' ? '☀' : '☾'}
    </button>
  `;

  const topBarHtml = `
    <header class="top-bar">
      <div class="top-bar-left">
        <button id="btn-sidebar-toggle" class="btn btn-secondary btn-sm btn-icon topbar-menu" type="button" aria-label="Toggle navigation" aria-expanded="false">☰</button>
        <span class="topbar-mini-brand">BankCore</span><span class="topbar-workspace">${escapeHtml(ROLE_LABELS[userRole])}</span><span class="topbar-slash" aria-hidden="true">/</span>
        <span class="topbar-page">${escapeHtml(pageConfig.title)}</span>
      </div>
      <div class="top-bar-right">
        <button type="button" id="btn-page-finder" class="btn btn-secondary btn-sm page-finder-trigger" aria-label="Find a page (Control K)" title="Find a page (Ctrl+K)"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><span>Find a page</span><kbd>Ctrl K</kbd></button>
        ${userChipHtml}
        ${themeToggleHtml}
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

  shellContainer.innerHTML = `
    <div class="app-layout" data-role="${escapeHtml(userRole)}">
      <div class="sidebar-overlay" id="sidebar-overlay" aria-hidden="true"></div>
      <button id="sidebar-reopen-tab" class="sidebar-reopen-tab" title="Open sidebar" aria-label="Open sidebar">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="9 18 15 12 9 6"></polyline>
        </svg>
      </button>
      ${sidebarHtml}
      <div class="main-wrapper">
        ${topBarHtml}
        <main class="page-content" id="main-content" tabindex="-1"></main>
      </div>
    </div>
    <div id="toast-container" class="toast-container" aria-live="polite" aria-atomic="true"></div>
  `;

  installQuickNavigation(document.getElementById('btn-page-finder'), menuItems);

  // Attach Sidebar Collapse & Overlay Drawer listeners
  const sidebar = document.querySelector('.sidebar');
  const sidebarOverlay = document.getElementById('sidebar-overlay');
  const sidebarToggleBtn = document.getElementById('btn-sidebar-toggle');

  const toggleSidebar = () => {
    const isMobile = window.innerWidth <= 820;
    if (isMobile) {
      if (sidebar && sidebar.classList.contains('is-open')) {
        sidebar.classList.remove('is-open');
        if (sidebarOverlay) sidebarOverlay.classList.remove('is-active');
        sidebarToggleBtn?.setAttribute('aria-expanded','false');
      } else {
        if (sidebar) sidebar.classList.add('is-open');
        if (sidebarOverlay) sidebarOverlay.classList.add('is-active');
        sidebarToggleBtn?.setAttribute('aria-expanded','true');
      }
    } else {
      // Desktop: collapse / expand sidebar, expanding main content
      const isCollapsed = document.body.classList.toggle('sidebar-collapsed');
      localStorage.setItem('finguard_sidebar_collapsed', isCollapsed ? 'true' : 'false');
    }
  };

  // Restore saved desktop collapse preference
  if (window.innerWidth > 820 && localStorage.getItem('finguard_sidebar_collapsed') === 'true') {
    document.body.classList.add('sidebar-collapsed');
  }

  sidebarToggleBtn?.addEventListener('click', toggleSidebar);
  const reopenTab = document.getElementById('sidebar-reopen-tab');
  if (reopenTab) {
    reopenTab.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleSidebar();
    });
  }

  const innerCollapseBtn = document.getElementById('btn-sidebar-collapse');
  if (innerCollapseBtn) {
    innerCollapseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleSidebar();
    });
  }

  if (sidebarOverlay) {
    sidebarOverlay.addEventListener('click', () => {
      if (sidebar) sidebar.classList.remove('is-open');
      sidebarOverlay.classList.remove('is-active');
      sidebarToggleBtn?.setAttribute('aria-expanded','false');
      sidebarToggleBtn?.focus();
    });
  }

  document.querySelectorAll('.sidebar .nav-link').forEach(link => {
    link.addEventListener('click', () => {
      if (window.innerWidth <= 820) {
        if (sidebar) sidebar.classList.remove('is-open');
        if (sidebarOverlay) sidebarOverlay.classList.remove('is-active');
      }
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (sidebar && sidebar.classList.contains('is-open')) {
        sidebar.classList.remove('is-open');
        if (sidebarOverlay) sidebarOverlay.classList.remove('is-active');
      }
    }
    // Ctrl+B shortcut to toggle sidebar
    if ((e.ctrlKey || e.metaKey) && (e.key === 'b' || e.key === 'B')) {
      e.preventDefault();
      toggleSidebar();
    }
  });

  // Attach Log out and theme listeners with confirmation dialog
  const doLogout = async (e) => {
    if (e) e.preventDefault();
    const confirmed = await confirmDialog({
      title: 'Sign Out Confirmation',
      content: el('div', {
        attrs: { style: 'display: flex; gap: 0.85rem; align-items: flex-start;' },
        children: [
          el('div', { text: '🔒', attrs: { style: 'font-size: 1.5rem; line-height: 1; flex-shrink: 0;' } }),
          el('div', {
            children: [
              el('p', { text: 'Are you sure you want to sign out of BankCore?', attrs: { style: 'margin: 0 0 0.35rem 0; font-weight: 600; color: var(--text-main); font-size: 0.875rem;' } }),
              el('p', { text: 'Your session will be securely terminated and you will need to sign in again to access your account.', attrs: { style: 'margin: 0; color: var(--text-muted); font-size: 0.8125rem; line-height: 1.45;' } })
            ]
          })
        ]
      }),
      confirmText: 'Sign Out',
      cancelText: 'Stay Signed In',
      isDanger: true
    });

    if (confirmed) {
      Auth.logout();
    }
  };

  const topbarLogout = document.getElementById('btn-signout');
  if (topbarLogout) topbarLogout.addEventListener('click', doLogout);

  const themeBtn = document.getElementById('btn-theme-toggle');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const active = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', active);
      localStorage.setItem('finguard_theme', active);
      themeBtn.textContent = active === 'dark' ? '☀' : '☾';
      themeBtn.setAttribute('aria-label', active === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    });
  }

  // Local inactivity protection; the server still validates every API request.
  let inactivityTimer;
  const resetInactivity = () => {
    clearTimeout(inactivityTimer);
    inactivityTimer = setTimeout(() => Auth.logout(true), 15 * 60 * 1000);
  };
  ['pointerdown', 'keydown', 'touchstart'].forEach(type =>
    document.addEventListener(type, resetInactivity, { passive: true }));
  resetInactivity();

  // 5. Mount the Target Page Module
  const mainContentEl = document.getElementById('main-content');
  try {
    const pageModule = await pageConfig.load();
    if (pageModule && typeof pageModule.mount === 'function') {
      await pageModule.mount(mainContentEl, { user, pageConfig });
    } else {
      console.error(`BankCore Bootstrap: Page module for "${pageId}" has no mount() function.`);
    }
  } catch (err) {
    console.error(`BankCore Bootstrap: Failed to load page module for "${pageId}":`, err);
    mainContentEl.innerHTML = `
      <div class="card" style="padding: 2.25rem 2rem; margin: 2rem auto; max-width: 600px; text-align: center;">
        <div style="font-size: 2.5rem; margin-bottom: 0.75rem;">⚠️</div>
        <h2 style="color: var(--danger-text); margin-bottom: 0.5rem;">Page Loading Error</h2>
        <p style="color: var(--text-muted); margin-bottom: 1rem;">Unable to initialize the requested page component.</p>
        <div style="background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.25); border-radius: 8px; padding: 0.75rem 1rem; margin-bottom: 1.5rem; font-family: monospace; font-size: 12px; color: #fca5a5; text-align: left; overflow-x: auto; max-height: 120px;">
          Check your connection and try again.
        </div>
        <div style="display: flex; gap: 0.75rem; justify-content: center;">
          <button class="btn btn-primary btn-sm" onclick="window.location.reload()">Reload page</button>
          <a class="btn btn-secondary btn-sm" href="${Auth.getRoleDashboardPath(userRole)}">Return to Dashboard</a>
        </div>
      </div>
    `;
  }

  // Reveal shell smoothly without layout shift
  shellContainer.style.opacity = '1';
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
