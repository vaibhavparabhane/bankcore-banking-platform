/**
 * @file customers-view.js
 * @description Shared Customer Management View for Bank Officer & Administrator.
 * Full customer directory, customer onboarding drawer, customer edit drawer,
 * detail drawer with accounts, and search/status filtering with server pagination.
 */

import { CONFIG } from '../../shared/config.js';
import { customersService } from '../../services/customers.js';
import { el, clearNode } from '../../shared/utils/dom.js';
import { escapeHtml } from '../../shared/utils/formatters.js';
import { confirmDialog } from '../../shared/components/dialog.js';
import { showToast } from '../../shared/components/toast.js';
import { createRowActions } from '../../shared/components/action-menu.js';
import { pagination } from '../../shared/components/pagination.js';
import {
  openCustomerFormDrawer,
  openCustomerDetailDrawer,
  formatPhoneNumber,
  formatCity,
  formatOnboardedDate
} from '../../shared/components/customer-drawer.js';

export async function mountCustomersView(container, { user, title = 'Customers', subtitle = 'View customers, add new ones and open accounts.' }) {
  clearNode(container);

  const userRole = (user && user.role) ? user.role.toUpperCase() : 'BANK_OFFICER';
  const isAdmin = userRole === 'ADMIN';

  // Read initial query parameters from URL
  const urlParams = new URLSearchParams(window.location.search);
  let currentSearch = urlParams.get('search') || '';
  let currentStatus = urlParams.get('status') || 'active'; // default Active
  let currentSortBy = urlParams.get('sort_by') || 'created_at';
  let currentSortDir = urlParams.get('sort_dir') || 'desc';
  let currentPage = parseInt(urlParams.get('page') || '1', 10);
  if (isNaN(currentPage) || currentPage < 1) currentPage = 1;

  const pageSize = (CONFIG && CONFIG.CUSTOMERS && CONFIG.CUSTOMERS.PAGE_SIZE) || 20;

  let customers = [];
  let totalCount = 0;
  let isLoading = true;
  let loadError = null;
  let activeAbortController = null;
  let highlightedCustomerId = null;

  // Sync state to URL without reloading page
  function updateUrlState() {
    const params = new URLSearchParams();
    if (currentSearch.trim()) params.set('search', currentSearch.trim());
    if (currentStatus) params.set('status', currentStatus);
    if (currentSortBy && currentSortBy !== 'created_at') params.set('sort_by', currentSortBy);
    if (currentSortDir && currentSortDir !== 'desc') params.set('sort_dir', currentSortDir);
    if (currentPage > 1) params.set('page', String(currentPage));

    const newQuery = params.toString() ? `?${params.toString()}` : window.location.pathname;
    window.history.replaceState({}, '', newQuery);
  }

  // Build Page DOM Structure
  const pageWrapper = el('div', { className: 'customers-page-container' });

  // 1. Page Header (Single page <h1> with title, subtitle, and primary actions)
  const addCustomerBtn = el('button', {
    className: 'btn btn-primary',
    text: '+ Add customer',
    attrs: { type: 'button', 'aria-label': 'Add new customer' },
    on: {
      click: (e) => {
        openCustomerFormDrawer({
          mode: 'create',
          triggerEl: e.currentTarget,
          onSuccess: (newCust) => {
            // Refetch list on page 1, newest first, and highlight for 3 seconds
            currentPage = 1;
            currentSortBy = 'created_at';
            currentSortDir = 'desc';
            highlightedCustomerId = newCust.customer_id;
            loadData();
            setTimeout(() => {
              highlightedCustomerId = null;
              renderTableBody();
            }, 3000);
          }
        });
      }
    }
  });

  const refreshBtn = el('button', {
    className: 'btn btn-secondary',
    text: 'Refresh',
    attrs: { type: 'button', 'aria-label': 'Refresh customer list' },
    on: { click: () => loadData() }
  });

  const headerActions = el('div', {
    className: 'dashboard-actions',
    children: [refreshBtn, addCustomerBtn]
  });

  const headerEl = el('header', {
    className: 'dashboard-header',
    attrs: { style: 'margin-bottom: 1.5rem;' },
    children: [
      el('div', {
        className: 'dashboard-title-group',
        children: [
          el('h1', { className: 'page-heading', text: title }),
          el('p', { text: subtitle, attrs: { style: 'margin: 0.25rem 0 0 0; color: var(--text-muted); font-size: 0.875rem;' } })
        ]
      }),
      headerActions
    ]
  });
  pageWrapper.appendChild(headerEl);

  // 2. Main Content Card: contains ONE-LINE filter bar + table below it
  const mainCard = el('div', { className: 'card customers-card' });

  // Filter Bar Container
  const filterBarContainer = el('div', { className: 'customers-filter-bar' });
  const searchInput = el('input', {
    className: 'form-input filter-search-input',
    attrs: {
      type: 'search',
      placeholder: 'Search by name, email, phone or customer number…',
      value: currentSearch,
      'aria-label': 'Search customers by name, email, phone, or customer number'
    }
  });

  const statusSelect = el('select', {
    className: 'form-input filter-status-select',
    attrs: { 'aria-label': 'Filter by customer status' },
    children: [
      el('option', { value: 'active', text: 'Active' }),
      el('option', { value: 'inactive', text: 'Inactive' }),
      el('option', { value: 'all', text: 'All statuses' })
    ]
  });
  statusSelect.value = currentStatus;

  const clearFiltersBtn = el('button', {
    className: 'btn btn-secondary btn-sm',
    text: 'Clear filters',
    attrs: { type: 'button', 'aria-label': 'Clear current search and status filters' }
  });

  const countBadge = el('span', {
    className: 'customers-count-label',
    attrs: { 'aria-live': 'polite' },
    text: 'Loading…'
  });

  // Assemble One-Line Filter Bar
  filterBarContainer.appendChild(searchInput);
  filterBarContainer.appendChild(statusSelect);
  filterBarContainer.appendChild(clearFiltersBtn);
  filterBarContainer.appendChild(countBadge);
  mainCard.appendChild(filterBarContainer);

  // Search input debouncer
  let searchTimer = null;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      currentSearch = searchInput.value;
      currentPage = 1;
      loadData();
    }, 300);
  });

  statusSelect.addEventListener('change', () => {
    currentStatus = statusSelect.value;
    currentPage = 1;
    loadData();
  });

  clearFiltersBtn.addEventListener('click', () => {
    searchInput.value = '';
    currentSearch = '';
    statusSelect.value = 'active';
    currentStatus = 'active';
    currentSortBy = 'created_at';
    currentSortDir = 'desc';
    currentPage = 1;
    loadData();
  });

  // Table Scroll Container & Semantic Table
  const tableContainer = el('div', { className: 'customers-table-container' });
  const table = el('table', { className: 'table customers-table' });

  // Visually hidden caption for WCAG 2.1 AA
  const caption = el('caption', { className: 'sr-only', text: 'Customers directory table' });
  table.appendChild(caption);

  // Table Head with Sortable Columns
  const thead = el('thead');
  const trHead = el('tr');

  const columns = [
    { key: 'name', label: 'Customer', sortable: true, className: 'col-customer' },
    { key: 'customer_number', label: 'Customer number', sortable: false, className: 'col-customer-number' },
    { key: 'phone', label: 'Phone', sortable: false, className: 'col-phone' },
    { key: 'city', label: 'City', sortable: false, className: 'col-city' },
    { key: 'kyc_status', label: 'KYC', sortable: false, className: 'col-kyc' },
    { key: 'is_active', label: 'Status', sortable: false, className: 'col-status' },
    { key: 'account_count', label: 'Accounts', sortable: false, className: 'col-accounts' },
    { key: 'created_at', label: 'Onboarded', sortable: true, className: 'col-onboarded' },
    { key: 'actions', label: 'Actions', sortable: false, className: 'col-actions' }
  ];

  for (const col of columns) {
    const isSorted = currentSortBy === col.key;
    const arrow = col.sortable ? (isSorted ? (currentSortDir === 'asc' ? ' ↑' : ' ↓') : ' ↕') : '';

    const thAttrs = {
      scope: 'col',
      className: col.className || ''
    };

    if (col.sortable) {
      thAttrs['aria-sort'] = isSorted ? (currentSortDir === 'asc' ? 'ascending' : 'descending') : 'none';
      thAttrs.tabindex = '0';
      thAttrs.role = 'columnheader';
    }

    const th = el('th', {
      attrs: thAttrs,
      text: `${col.label}${arrow}`,
      on: col.sortable ? {
        click: () => toggleSort(col.key),
        keydown: (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggleSort(col.key);
          }
        }
      } : null
    });
    trHead.appendChild(th);
  }
  thead.appendChild(trHead);
  table.appendChild(thead);

  const tbody = el('tbody');
  table.appendChild(tbody);
  tableContainer.appendChild(table);
  mainCard.appendChild(tableContainer);

  // Pagination Mount directly under the table card
  const paginationMount = el('div');
  pageWrapper.appendChild(mainCard);
  pageWrapper.appendChild(paginationMount);
  container.appendChild(pageWrapper);

  function toggleSort(field) {
    if (currentSortBy === field) {
      currentSortDir = currentSortDir === 'asc' ? 'desc' : 'asc';
    } else {
      currentSortBy = field;
      currentSortDir = (field === 'created_at') ? 'desc' : 'asc';
    }
    currentPage = 1;
    loadData();
  }

  // Load Customers Data via API
  async function loadData() {
    updateUrlState();

    if (activeAbortController) {
      activeAbortController.abort();
    }
    activeAbortController = new AbortController();

    isLoading = true;
    loadError = null;
    renderThead();
    renderTableBody();

    try {
      const offset = (currentPage - 1) * pageSize;
      const res = await customersService.getCustomers({
        search: currentSearch,
        status: currentStatus,
        sort_by: currentSortBy,
        sort_dir: currentSortDir,
        limit: pageSize,
        offset: offset
      }, activeAbortController.signal);

      customers = Array.isArray(res) ? res : (res && res.items ? res.items : []);
      totalCount = (res && typeof res.total === 'number') ? res.total : customers.length;
      isLoading = false;
      renderThead();
      renderTableBody();
      renderPagination();
    } catch (err) {
      if (err.name === 'AbortError') return;
      isLoading = false;
      loadError = err.message || 'Unable to retrieve customers.';
      renderTableBody();
    }
  }

  function renderThead() {
    clearNode(trHead);
    for (const col of columns) {
      const isSorted = currentSortBy === col.key;
      const arrow = col.sortable ? (isSorted ? (currentSortDir === 'asc' ? ' ↑' : ' ↓') : ' ↕') : '';

      const thAttrs = {
        scope: 'col',
        className: col.className || ''
      };

      if (col.sortable) {
        thAttrs['aria-sort'] = isSorted ? (currentSortDir === 'asc' ? 'ascending' : 'descending') : 'none';
        thAttrs.tabindex = '0';
      }

      const th = el('th', {
        attrs: thAttrs,
        text: `${col.label}${arrow}`,
        on: col.sortable ? {
          click: () => toggleSort(col.key),
          keydown: (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleSort(col.key);
            }
          }
        } : null
      });
      trHead.appendChild(th);
    }
  }

  function renderTableBody() {
    clearNode(tbody);

    if (isLoading) {
      countBadge.textContent = 'Loading…';
      for (let i = 0; i < 5; i++) {
        const tr = el('tr', { className: 'skeleton-row' });
        for (let j = 0; j < columns.length; j++) {
          const td = el('td', {
            className: columns[j].className || '',
            children: [el('div', { className: 'skeleton', attrs: { style: 'height: 18px; width: 80%;' } })]
          });
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      return;
    }

    if (loadError) {
      countBadge.textContent = 'Error';
      const tr = el('tr', {
        children: [
          el('td', {
            attrs: { colspan: columns.length, style: 'text-align: center; padding: 3rem 1rem;' },
            children: [
              el('p', { text: loadError, attrs: { style: 'color: var(--danger-text); font-weight: 600; margin-bottom: 0.75rem;' } }),
              el('button', {
                className: 'btn btn-secondary btn-sm',
                text: 'Retry',
                attrs: { type: 'button' },
                on: { click: () => loadData() }
              })
            ]
          })
        ]
      });
      tbody.appendChild(tr);
      return;
    }

    countBadge.textContent = `${totalCount} ${totalCount === 1 ? 'customer' : 'customers'} found`;

    // Empty state (zero customers matching or zero total)
    if (!customers || customers.length === 0) {
      const isFiltered = currentSearch.trim() || currentStatus !== 'active';
      const emptyRow = el('tr', {
        children: [
          el('td', {
            attrs: { colspan: columns.length, style: 'text-align: center; padding: 3.5rem 1rem;' },
            children: isFiltered ? [
              el('div', { text: '🔍', attrs: { style: 'font-size: 2rem; margin-bottom: 0.5rem;' } }),
              el('p', { text: 'No results match these filters', attrs: { style: 'font-weight: 600; margin-bottom: 0.75rem; color: var(--text-main);' } }),
              el('button', {
                className: 'btn btn-secondary btn-sm',
                text: 'Clear filters',
                attrs: { type: 'button' },
                on: {
                  click: () => {
                    searchInput.value = '';
                    currentSearch = '';
                    statusSelect.value = 'active';
                    currentStatus = 'active';
                    currentPage = 1;
                    loadData();
                  }
                }
              })
            ] : [
              el('div', { text: '👥', attrs: { style: 'font-size: 2rem; margin-bottom: 0.5rem;' } }),
              el('p', { text: 'No customers yet. Add your first customer.', attrs: { style: 'font-weight: 600; margin-bottom: 0.75rem; color: var(--text-main);' } }),
              el('button', {
                className: 'btn btn-primary btn-sm',
                text: '+ Add customer',
                attrs: { type: 'button' },
                on: {
                  click: (e) => {
                    openCustomerFormDrawer({
                      mode: 'create',
                      triggerEl: e.currentTarget,
                      onSuccess: (newCust) => {
                        currentPage = 1;
                        highlightedCustomerId = newCust.customer_id;
                        loadData();
                        setTimeout(() => {
                          highlightedCustomerId = null;
                          renderTableBody();
                        }, 3000);
                      }
                    });
                  }
                }
              })
            ]
          })
        ]
      });
      tbody.appendChild(emptyRow);
      return;
    }

    // Render Data Rows
    for (const c of customers) {
      const isInactive = !c.is_active;
      const isHighlighted = highlightedCustomerId === c.customer_id;
      const rowClasses = ['customer-table-row'];
      if (isInactive) rowClasses.push('row-inactive');
      if (isHighlighted) rowClasses.push('row-highlight');

      const tr = el('tr', { className: rowClasses.join(' ') });

      // 1. Customer: Name in bold with email below, ellipsis plus tooltip
      const nameEl = el('strong', {
        className: 'customer-name-text',
        text: c.name,
        attrs: { title: c.name }
      });
      const emailEl = el('div', {
        className: 'customer-email-text',
        text: c.email,
        attrs: { title: c.email }
      });
      tr.appendChild(el('td', { className: 'col-customer', children: [nameEl, emailEl] }));

      // 2. Customer number: monospace, exactly as API returns it, "—" when missing
      const custNum = c.customer_number || '—';
      tr.appendChild(el('td', {
        className: 'col-customer-number',
        children: [
          el('span', {
            className: 'monospace-number',
            text: custNum
          })
        ]
      }));

      // 3. Phone: formatted +91 98765 43210
      tr.appendChild(el('td', {
        className: 'col-phone',
        text: formatPhoneNumber(c.phone)
      }));

      // 4. City: neat capitalisation, "—" when empty
      tr.appendChild(el('td', {
        className: 'col-city',
        text: formatCity(c.city)
      }));

      // 5. KYC Status Chip: Verified or Pending
      const kycVal = String(c.kyc_status || 'VERIFIED').toUpperCase();
      const kycLabel = kycVal === 'VERIFIED' ? 'Verified' : 'Pending';
      const kycChip = el('span', {
        className: `badge ${kycVal === 'VERIFIED' ? 'badge-success' : 'badge-warning'}`,
        text: kycLabel
      });
      tr.appendChild(el('td', { className: 'col-kyc', children: [kycChip] }));

      // 6. Status Chip: Active or Inactive
      const statusLabel = c.is_active ? 'Active' : 'Inactive';
      const statusChipEl = el('span', {
        className: `badge ${c.is_active ? 'badge-success' : 'badge-danger'}`,
        text: statusLabel
      });
      tr.appendChild(el('td', { className: 'col-status', children: [statusChipEl] }));

      // 7. Accounts: tabular numbers
      tr.appendChild(el('td', {
        className: 'col-accounts tabular-number',
        text: String(c.account_count || 0)
      }));

      // 8. Onboarded: 24 Nov 2026
      tr.appendChild(el('td', {
        className: 'col-onboarded',
        text: formatOnboardedDate(c.created_at)
      }));

      // 9. Standardized Actions Cell (View + More actions menu)
      const rolePrefix = userRole === 'ADMIN' ? 'admin' : 'officer';
      const menuItems = [
        {
          label: 'Edit',
          onClick: () => {
            openCustomerFormDrawer({
              mode: 'edit',
              customer: c,
              onSuccess: () => loadData()
            });
          }
        },
        {
          label: 'Open account',
          disabled: !c.is_active,
          tooltip: !c.is_active ? 'Reactivate customer before opening an account' : '',
          onClick: () => {
            window.location.href = `/${rolePrefix}/accounts.html?customer=${encodeURIComponent(c.customer_number || c.customer_id)}`;
          }
        },
        { divider: true },
        c.is_active ? {
          label: 'Deactivate',
          danger: true,
          onClick: async () => {
            const confirmed = await confirmDialog({
              title: 'Deactivate customer',
              content: 'Deactivating this customer profile will prevent any new transactions or accounts. Deactivation is only allowed when every account is closed.',
              confirmText: 'Deactivate customer',
              cancelText: 'Cancel',
              isDanger: true
            });
            if (confirmed) {
              try {
                await customersService.deactivateCustomer(c.customer_id);
                showToast('Customer deactivated', 'success');
                loadData();
              } catch (err) {
                const detail = err.message || (err.data && err.data.detail) || 'Unable to deactivate customer.';
                showToast(detail, 'error');
              }
            }
          }
        } : {
          label: 'Reactivate',
          onClick: async () => {
            const confirmed = await confirmDialog({
              title: 'Reactivate customer',
              content: `Are you sure you want to reactivate ${c.name}? Their profile and sign-in will be restored.`,
              confirmText: 'Reactivate customer',
              cancelText: 'Cancel'
            });
            if (confirmed) {
              try {
                await customersService.reactivateCustomer(c.customer_id);
                showToast('Customer reactivated', 'success');
                loadData();
              } catch (err) {
                const detail = err.message || (err.data && err.data.detail) || 'Unable to reactivate customer.';
                showToast(detail, 'error');
              }
            }
          }
        }
      ];

      const actionsEl = createRowActions({
        itemLabel: c.name,
        onView: () => {
          openCustomerDetailDrawer(c, {
            userRole,
            onEdit: (cust) => {
              openCustomerFormDrawer({
                mode: 'edit',
                customer: cust,
                onSuccess: () => loadData()
              });
            }
          });
        },
        menuItems
      });

      tr.appendChild(el('td', { className: 'col-actions', children: [actionsEl] }));
      tbody.appendChild(tr);
    }
  }

  // Render Table Pagination Controls using shared pagination component
  function renderPagination() {
    clearNode(paginationMount);
    if (totalCount === 0) return;

    const totalPages = Math.ceil(totalCount / pageSize) || 1;
    paginationMount.appendChild(pagination({
      page: currentPage,
      totalPages,
      totalItems: totalCount,
      limit: pageSize,
      onPageChange: (newPage) => {
        currentPage = newPage;
        loadData();
      }
    }));
  }

  // Initial load
  await loadData();
  if (urlParams.get("action")==="create") addCustomerBtn.click();
}
