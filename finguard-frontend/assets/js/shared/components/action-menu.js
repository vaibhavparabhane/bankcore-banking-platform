/**
 * @file action-menu.js
 * @description Standardized row actions: visible secondary "View" button + floating accessible "More actions" menu.
 * Menu is rendered at document.body with fixed positioning so it is never clipped by table scroll containers.
 */

import { el } from '../utils/dom.js';

let activeMenuCleanup = null;

/**
 * Close any currently open floating action menu.
 */
export function closeActiveActionMenu() {
  if (typeof activeMenuCleanup === 'function') {
    activeMenuCleanup();
    activeMenuCleanup = null;
  }
}

/**
 * Create a standardized row actions cell content: [View] [⋮]
 * @param {Object} options
 * @param {string} options.itemLabel - Accessible label subject (e.g., user/customer/account name)
 * @param {Function} options.onView - Handler for View button
 * @param {Array<{ label?: string, onClick?: Function, disabled?: boolean, tooltip?: string, danger?: boolean, divider?: boolean }>} [options.menuItems=[]]
 * @returns {HTMLElement}
 */
export function createRowActions({ itemLabel = 'item', onView, menuItems = [] }) {
  const group = el('div', { className: 'row-actions-group' });

  const viewBtn = el('button', {
    className: 'btn btn-secondary btn-sm',
    text: 'View',
    attrs: { type: 'button', 'aria-label': `View ${itemLabel}` },
    on: {
      click: (e) => {
        e.stopPropagation();
        closeActiveActionMenu();
        if (onView) onView(e);
      }
    }
  });
  group.appendChild(viewBtn);

  if (!menuItems || menuItems.length === 0) {
    return group;
  }

  const moreBtn = el('button', {
    className: 'action-menu-trigger',
    attrs: {
      type: 'button',
      'aria-label': `More actions for ${itemLabel}`,
      'aria-haspopup': 'menu',
      'aria-expanded': 'false'
    },
    html: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>'
  });

  const openMenu = (focusLast = false) => {
    const wasOpen = moreBtn.getAttribute('aria-expanded') === 'true';
    closeActiveActionMenu();
    if (wasOpen) return;

    const menu = el('div', {
      className: 'action-menu-floating',
      attrs: { role: 'menu', 'aria-label': `Actions for ${itemLabel}` }
    });

    const enabledItems = [];

    for (const item of menuItems) {
      if (!item) continue;
      if (item.divider) {
        menu.appendChild(el('div', { className: 'action-menu-divider', attrs: { role: 'separator' } }));
        continue;
      }

      const btnAttrs = {
        type: 'button',
        role: 'menuitem',
        tabindex: '-1'
      };
      if (item.disabled) {
        btnAttrs.disabled = true;
        if (item.tooltip) btnAttrs.title = item.tooltip;
      }

      const menuBtn = el('button', {
        className: `action-menu-item${item.danger ? ' action-item-danger' : ''}`,
        text: item.label,
        attrs: btnAttrs,
        on: {
          click: (e) => {
            e.stopPropagation();
            if (item.disabled) return;
            closeActiveActionMenu();
            if (item.onClick) item.onClick(e);
          }
        }
      });

      menu.appendChild(menuBtn);
      if (!item.disabled) {
        enabledItems.push(menuBtn);
      }
    }

    document.body.appendChild(menu);
    moreBtn.setAttribute('aria-expanded', 'true');

    // Position menu with fixed coordinates & upward flip if near bottom
    const rect = moreBtn.getBoundingClientRect();
    const menuWidth = menu.offsetWidth || 196;
    const menuHeight = menu.offsetHeight || 180;

    let left = rect.right - menuWidth;
    if (left < 8) left = 8;
    if (left + menuWidth > window.innerWidth - 8) {
      left = window.innerWidth - menuWidth - 8;
    }

    let top = rect.bottom + 4;
    if (top + menuHeight > window.innerHeight - 8 && rect.top - menuHeight - 4 >= 8) {
      top = rect.top - menuHeight - 4;
    }

    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;

    if (enabledItems.length > 0) {
      const target = focusLast ? enabledItems[enabledItems.length - 1] : enabledItems[0];
      target.focus();
    }

    const cleanup = (returnFocus = false) => {
      menu.remove();
      moreBtn.setAttribute('aria-expanded', 'false');
      document.removeEventListener('click', onDocClick, true);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
      menu.removeEventListener('keydown', onMenuKeydown);
      activeMenuCleanup = null;
      if (returnFocus && document.body.contains(moreBtn)) {
        moreBtn.focus();
      }
    };

    const onDocClick = (e) => {
      if (!menu.contains(e.target) && !moreBtn.contains(e.target)) {
        cleanup(false);
      }
    };

    const onScrollOrResize = () => {
      cleanup(false);
    };

    const onMenuKeydown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cleanup(true);
        return;
      }
      if (e.key === 'Tab') {
        cleanup(false);
        return;
      }
      if (enabledItems.length === 0) return;

      const idx = enabledItems.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = idx < 0 ? 0 : (idx + 1) % enabledItems.length;
        enabledItems[next].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = idx <= 0 ? enabledItems.length - 1 : idx - 1;
        enabledItems[prev].focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        enabledItems[0].focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        enabledItems[enabledItems.length - 1].focus();
      }
    };

    activeMenuCleanup = () => cleanup(false);

    setTimeout(() => {
      document.addEventListener('click', onDocClick, true);
    }, 0);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    menu.addEventListener('keydown', onMenuKeydown);
  };

  moreBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openMenu(false);
  });

  moreBtn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      openMenu(false);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      openMenu(true);
    }
  });

  group.appendChild(moreBtn);
  return group;
}
