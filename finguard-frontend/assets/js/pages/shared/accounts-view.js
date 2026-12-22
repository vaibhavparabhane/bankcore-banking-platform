/**
 * @file accounts-view.js
 * @description Shared Accounts Management View for Bank Officer & Administrator.
 * Accounts directory, right-side Open Account drawer (?customer= support), details drawer,
 * and standardized row actions (Edit nickname, Freeze, Unfreeze, Reopen, Close account).
 */

import { accountsService } from '../../services/accounts.js';
import { customersService } from '../../services/customers.js';
import { el, clearNode } from '../../shared/utils/dom.js';
import { formatINR, formatShortDate, formatCurrentTime, moneyPaise } from '../../shared/utils/formatters.js';
import {
  pageHeader,
  statusChip,
  dataTable,
  pagination,
  createDialog,
  confirmDialog,
  createDrawer,
  openStatementDrawer,
  createRowActions,
  scrollFirstInvalidIntoView,
  showToast,
  FilterBar
} from '../../shared/components/index.js';

export async function mountAccountsView(container, {
  user,
  title = 'Accounts',
  subtitle = 'Open accounts and manage their status.'
}) {
  const userRole = (user && user.role) ? user.role.toUpperCase() : 'BANK_OFFICER';
  const rolePrefix = userRole === 'ADMIN' ? 'admin' : 'officer';

  let allAccounts = [];
  let filteredAccounts = [];
  let isLoading = true;
  let loadError = null;
  let lastUpdatedTime = null;

  const urlParams = new URLSearchParams(window.location.search);
  const initialCustomerParam = urlParams.get('customer') || '';
  const initialSearchParam = urlParams.get('search') || '';

  let currentPage = 1;
  const pageSize = 20;
  let currentSearch = initialSearchParam;
  let currentType = '';
  let currentStatus = '';

  const headerMount = el('div');
  const filterMount = el('div');
  const tableMount = el('div', { className: 'table-card', attrs: { style: 'margin-top: 1.5rem;' } });
  const paginationMount = el('div');

  container.appendChild(headerMount);
  container.appendChild(filterMount);
  container.appendChild(tableMount);
  container.appendChild(paginationMount);

  function renderHeader() {
    clearNode(headerMount);
    const lastUpdatedSpan = el('span', {
      className: 'last-updated-text',
      text: lastUpdatedTime ? `Last updated: ${lastUpdatedTime}` : 'Last updated: —'
    });

    const addBtn = el('button', {
      className: 'btn btn-primary',
      text: '+ Open account',
      attrs: { type: 'button' },
      on: { click: (e) => openAddAccountDrawer(null, e.currentTarget) }
    });

    const refreshBtn = el('button', {
      className: 'btn btn-secondary',
      text: 'Refresh',
      attrs: { type: 'button' },
      on: { click: () => loadAccounts() }
    });

    const header = pageHeader({
      title,
      description: subtitle,
      actions: [lastUpdatedSpan, refreshBtn, addBtn]
    });
    headerMount.appendChild(header);
  }

  function applyFiltersAndRender() {
    clearNode(tableMount);
    clearNode(paginationMount);

    if (isLoading) {
      tableMount.appendChild(dataTable({
        columns: getColumns(),
        loading: true
      }));
      return;
    }

    if (loadError) {
      tableMount.appendChild(dataTable({
        columns: getColumns(),
        errorMessage: loadError,
        onRetry: loadAccounts
      }));
      return;
    }

    filteredAccounts = allAccounts.filter(acc => {
      if (currentSearch) {
        const q = currentSearch.toLowerCase();
        const accNumMatch = (acc.account_number || '').toLowerCase().includes(q);
        const nickMatch = (acc.nickname || '').toLowerCase().includes(q);
        const custNameMatch = (acc.customer_name || '').toLowerCase().includes(q);
        const custNumMatch = (acc.customer_number || '').toLowerCase().includes(q);
        if (!accNumMatch && !nickMatch && !custNameMatch && !custNumMatch) return false;
      }
      if (currentType && acc.account_type !== currentType) return false;
      if (currentStatus && acc.status !== currentStatus) return false;
      return true;
    });

    if (filterBar) {
      filterBar.updateCount(filteredAccounts.length);
    }

    const totalPages = Math.ceil(filteredAccounts.length / pageSize) || 1;
    if (currentPage > totalPages) currentPage = totalPages;

    const startIdx = (currentPage - 1) * pageSize;
    const pagedData = filteredAccounts.slice(startIdx, startIdx + pageSize);

    tableMount.appendChild(dataTable({
      columns: getColumns(),
      data: pagedData,
      rowClassName: (acc) => (acc.status === 'CLOSED' ? 'row-inactive' : ''),
      onRowClick: (row) => openAccountDrawer(row),
      emptyMessage: 'No accounts match the current search filters.'
    }));

    paginationMount.appendChild(pagination({
      page: currentPage,
      totalPages,
      totalItems: filteredAccounts.length,
      limit: pageSize,
      onPageChange: (newPage) => {
        currentPage = newPage;
        applyFiltersAndRender();
      }
    }));
  }

  function getColumns() {
    return [
      {
        key: 'account_number',
        label: 'Account number',
        width: '180px',
        render: (acc) => el('div', {
          children: [
            el('span', { text: acc.account_number, attrs: { style: 'font-family: var(--font-mono); font-weight: 600;' } }),
            acc.nickname ? el('div', { text: acc.nickname, attrs: { style: 'font-size: 12px; color: var(--text-muted);' } }) : null
          ].filter(Boolean)
        })
      },
      {
        key: 'customer',
        label: 'Linked customer',
        render: (acc) => {
          const custLabel = acc.customer_name || `Customer #${acc.customer_id}`;
          const custSub = acc.customer_number || `ID: ${acc.customer_id}`;
          const searchTarget = acc.customer_number || acc.customer_name || String(acc.customer_id);
          const link = el('a', {
            text: custLabel,
            attrs: {
              href: `/${rolePrefix}/customers.html?search=${encodeURIComponent(searchTarget)}`,
              style: 'font-weight: 600; color: var(--primary); text-decoration: none;'
            },
            on: {
              click: (e) => {
                e.stopPropagation();
              }
            }
          });
          return el('div', {
            children: [
              link,
              el('div', { text: custSub, attrs: { style: 'font-size: 12px; color: var(--text-muted); font-family: var(--font-mono);' } })
            ]
          });
        }
      },
      {
        key: 'account_type',
        label: 'Type',
        lowPriority: true,
        width: '110px',
        render: (acc) => {
          const t = String(acc.account_type || '');
          const label = t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : '—';
          return el('span', { className: 'account-type-badge', text: label });
        }
      },
      {
        key: 'balance',
        label: 'Balance',
        numeric: true,
        align: 'right',
        width: '140px',
        render: (acc) => el('span', {
          text: formatINR(acc.balance),
          attrs: { style: 'font-variant-numeric: tabular-nums; font-weight: 600;' }
        })
      },
      {
        key: 'status',
        label: 'Status',
        width: '110px',
        render: (acc) => statusChip(acc.status)
      },
      {
        key: 'created_at',
        label: 'Opened',
        lowPriority: true,
        width: '120px',
        render: (acc) => formatShortDate(acc.created_at)
      },
      {
        key: 'actions',
        label: 'Actions',
        isActions: true,
        align: 'right',
        render: (acc) => {
          const isClosed = acc.status === 'CLOSED';
          const isFrozen = acc.status === 'FROZEN';
          const hasBalance = moneyPaise(acc.balance || '0.00') > 0n;

          const menuItems = [
            {
              label: 'Edit nickname',
              disabled: isClosed,
              tooltip: isClosed ? 'Closed accounts cannot be edited' : '',
              onClick: () => promptEditNickname(acc)
            },
            isFrozen ? {
              label: 'Unfreeze',
              onClick: () => promptUnfreezeAccount(acc)
            } : {
              label: 'Freeze',
              disabled: isClosed,
              tooltip: isClosed ? 'Closed accounts cannot be frozen' : '',
              onClick: () => promptFreezeAccount(acc)
            }
          ];

          if (isClosed) {
            menuItems.push({
              label: 'Reopen',
              onClick: () => promptReopenAccount(acc)
            });
          }

          menuItems.push({ divider: true });
          menuItems.push({
            label: 'Close account',
            danger: true,
            disabled: isClosed || hasBalance,
            tooltip: isClosed
              ? 'Account is already closed'
              : (hasBalance ? `Balance must be ₹0.00 to close (current: ${formatINR(acc.balance)})` : ''),
            onClick: () => promptCloseAccount(acc)
          });

          return createRowActions({
            itemLabel: acc.account_number,
            onView: () => openAccountDrawer(acc),
            menuItems
          });
        }
      }
    ];
  }

  async function loadAccounts() {
    isLoading = true;
    loadError = null;
    applyFiltersAndRender();

    try {
      allAccounts = await accountsService.getAllAccounts();
      lastUpdatedTime = formatCurrentTime(new Date());
      isLoading = false;
    } catch (err) {
      isLoading = false;
      loadError = err.message || 'Unable to retrieve accounts.';
      showToast(loadError, 'error');
    } finally {
      renderHeader();
      applyFiltersAndRender();
    }
  }

  // Freeze action modal
  function promptFreezeAccount(account) {
    const form = el('form', { attrs: { novalidate: true, style: 'display: flex; flex-direction: column; gap: 1rem;' } });
    const reasonInput = el('textarea', { className: 'form-input', attrs: { rows: '3', placeholder: 'Enter minimum 5 characters reason for freeze...' } });
    const errBox = el('div', { className: 'alert alert-error', attrs: { style: 'display: none;' } });

    form.appendChild(errBox);
    form.appendChild(el('div', {
      children: [
        el('p', { text: `Are you sure you want to freeze account ${account.account_number}?`, attrs: { style: 'font-weight: 600; margin-bottom: 0.5rem;' } }),
        el('label', { className: 'form-label', text: 'Reason for freeze (required, min 5 characters)' }),
        reasonInput
      ]
    }));

    createDialog({
      title: 'Freeze account',
      content: form,
      confirmText: 'Freeze account',
      isDanger: true,
      onConfirm: async () => {
        const reason = reasonInput.value.trim();
        if (reason.length < 5) {
          errBox.textContent = 'Please enter at least 5 characters explaining the freeze reason.';
          errBox.style.display = 'block';
          reasonInput.classList.add('is-invalid');
          scrollFirstInvalidIntoView(form, reasonInput);
          return false;
        }

        try {
          await accountsService.freezeAccount(account.account_id, reason);
          showToast(`Account ${account.account_number} frozen successfully.`, 'warning');
          await loadAccounts();
          return true;
        } catch (err) {
          errBox.textContent = err.message || 'Failed to freeze account.';
          errBox.style.display = 'block';
          return false;
        }
      }
    });
  }

  // Unfreeze action modal
  async function promptUnfreezeAccount(account) {
    const confirmed = await confirmDialog({
      title: 'Unfreeze account',
      content: `Restore active transactional operations for account ${account.account_number}?`,
      confirmText: 'Unfreeze account'
    });
    if (confirmed) {
      try {
        await accountsService.unfreezeAccount(account.account_id);
        showToast(`Account ${account.account_number} is now active.`, 'success');
        await loadAccounts();
      } catch (err) {
        showToast(err.message || 'Failed to unfreeze account.', 'error');
      }
    }
  }

  // Close action modal
  async function promptCloseAccount(account) {
    const confirmed = await confirmDialog({
      title: 'Close account',
      content: `Close account ${account.account_number}? Balance must be ₹0.00. Closed accounts cannot be edited or frozen.`,
      confirmText: 'Close account',
      isDanger: true
    });
    if (confirmed) {
      try {
        await accountsService.closeAccount(account.account_id);
        showToast(`Account ${account.account_number} closed successfully.`, 'info');
        await loadAccounts();
      } catch (err) {
        showToast(err.message || 'Failed to close account.', 'error');
      }
    }
  }

  // Edit Nickname modal
  function promptEditNickname(account) {
    const form = el('form', { attrs: { novalidate: true, style: 'display: flex; flex-direction: column; gap: 1rem;' } });
    const nickInput = el('input', {
      className: 'form-input',
      attrs: { type: 'text', placeholder: 'e.g. Primary Payroll', value: account.nickname || '' }
    });
    const errBox = el('div', { className: 'alert alert-error', attrs: { style: 'display: none;' } });

    form.appendChild(errBox);
    form.appendChild(el('div', {
      children: [
        el('label', { className: 'form-label', text: 'Account nickname' }),
        nickInput
      ]
    }));

    createDialog({
      title: `Edit nickname: ${account.account_number}`,
      content: form,
      confirmText: 'Save nickname',
      onConfirm: async () => {
        const nickname = nickInput.value.trim();
        try {
          await accountsService.updateAccount(account.account_id, { nickname });
          showToast('Account nickname updated.', 'success');
          await loadAccounts();
          return true;
        } catch (err) {
          errBox.textContent = err.message || 'Failed to update nickname.';
          errBox.style.display = 'block';
          return false;
        }
      }
    });
  }

  // Reopen Account modal
  function promptReopenAccount(account) {
    const form = el('form', { attrs: { novalidate: true, style: 'display: flex; flex-direction: column; gap: 1rem;' } });
    const reasonInput = el('textarea', {
      className: 'form-input',
      attrs: { rows: '3', placeholder: 'Enter auditable reason for reopening account (min 5 characters)...' }
    });
    const errBox = el('div', { className: 'alert alert-error', attrs: { style: 'display: none;' } });

    form.appendChild(errBox);
    form.appendChild(el('div', {
      children: [
        el('p', { text: `Reopen account ${account.account_number}?`, attrs: { style: 'font-weight: 600; margin-bottom: 0.5rem;' } }),
        el('label', { className: 'form-label', text: 'Reopen reason (required, min 5 characters)' }),
        reasonInput
      ]
    }));

    createDialog({
      title: 'Reopen account',
      content: form,
      confirmText: 'Reopen account',
      onConfirm: async () => {
        const reason = reasonInput.value.trim();
        if (reason.length < 5) {
          errBox.textContent = 'Please enter at least 5 characters explaining the reason for reopening.';
          errBox.style.display = 'block';
          reasonInput.classList.add('is-invalid');
          scrollFirstInvalidIntoView(form, reasonInput);
          return false;
        }

        try {
          await accountsService.reopenAccount(account.account_id, reason);
          showToast(`Account ${account.account_number} reopened successfully.`, 'success');
          await loadAccounts();
          return true;
        } catch (err) {
          errBox.textContent = err.message || 'Failed to reopen account.';
          errBox.style.display = 'block';
          return false;
        }
      }
    });
  }

  // View Details Drawer for Account
  function openAccountDrawer(account) {
    const content = el('div', { attrs: { style: 'display: flex; flex-direction: column; gap: 1.25rem;' } });

    content.appendChild(el('div', {
      className: 'profile-card',
      children: [
        el('h3', { className: 'profile-card-title', text: 'Account information' }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Account number' }), el('strong', { text: account.account_number, attrs: { style: 'font-family: var(--font-mono);' } })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Account ID' }), el('span', { className: 'profile-field-value', text: String(account.account_id) })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Nickname' }), el('span', { className: 'profile-field-value', text: account.nickname || '—' })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Account type' }), el('span', { className: 'account-type-badge', text: account.account_type })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Status' }), statusChip(account.status)] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Current balance' }), el('strong', { text: formatINR(account.balance), attrs: { style: 'font-variant-numeric: tabular-nums; font-size: 1.1rem;' } })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Opened date' }), el('span', { className: 'profile-field-value', text: formatShortDate(account.created_at) })] }),
        account.freeze_reason ? el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Freeze reason' }), el('span', { className: 'profile-field-value', text: account.freeze_reason })] }) : null,
        account.closed_at ? el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Closed date' }), el('span', { className: 'profile-field-value', text: formatShortDate(account.closed_at) })] }) : null
      ].filter(Boolean)
    }));

    content.appendChild(el('div', {
      className: 'profile-card',
      children: [
        el('h3', { className: 'profile-card-title', text: 'Customer ownership' }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Customer ID' }), el('span', { className: 'profile-field-value', text: String(account.customer_id) })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Customer name' }), el('strong', { text: account.customer_name || `Customer #${account.customer_id}` })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Customer number' }), el('span', { className: 'profile-field-value', text: account.customer_number || '—', attrs: { style: 'font-family: var(--font-mono);' } })] })
      ]
    }));

    const drawerActions = [el('button', {
      className: 'btn btn-primary btn-sm', text: 'View statement',
      attrs: { type: 'button' },
      on: { click: () => { window.location.href = `/${rolePrefix}/statements.html?account=${account.account_id}`; } }
    })];
    if (account.status !== 'CLOSED') {
      drawerActions.push(el('button', {
        className: 'btn btn-secondary btn-sm',
        text: 'Edit nickname',
        attrs: { type: 'button' },
        on: { click: () => { drawer.forceClose(); promptEditNickname(account); } }
      }));
      if (account.status === 'ACTIVE') {
        drawerActions.push(el('button', {
          className: 'btn btn-secondary btn-sm',
          text: 'Freeze',
          attrs: { type: 'button', style: 'color: var(--warning-text);' },
          on: { click: () => { drawer.forceClose(); promptFreezeAccount(account); } }
        }));
      } else if (account.status === 'FROZEN') {
        drawerActions.push(el('button', {
          className: 'btn btn-secondary btn-sm',
          text: 'Unfreeze',
          attrs: { type: 'button', style: 'color: var(--success-text);' },
          on: { click: () => { drawer.forceClose(); promptUnfreezeAccount(account); } }
        }));
      }
      drawerActions.push(el('button', {
        className: 'btn btn-danger btn-sm',
        text: 'Close account',
        attrs: { type: 'button' },
        on: { click: () => { drawer.forceClose(); promptCloseAccount(account); } }
      }));
    } else {
      drawerActions.push(el('button', {
        className: 'btn btn-primary btn-sm',
        text: 'Reopen account',
        attrs: { type: 'button' },
        on: { click: () => { drawer.forceClose(); promptReopenAccount(account); } }
      }));
    }

    const drawer = createDrawer({
      title: `Account ${account.account_number}`,
      subtitle: account.customer_name || '',
      content,
      actions: drawerActions
    });
  }

  // Open Account Right-Side Drawer (Full chain: options + customer search -> POST /accounts -> refresh -> toast)
  async function openAddAccountDrawer(preselectedCustomerParam = null, triggerEl = null) {
    let hasUnsavedChanges = false;
    let isSubmitting = false;

    const bodyContainer = el('div', { attrs: { style: 'display: flex; flex-direction: column; gap: 1rem;' } });
    const loadingEl = el('div', {
      children: [
        el('div', { className: 'skeleton', attrs: { style: 'height: 40px; margin-bottom: 12px;' } }),
        el('div', { className: 'skeleton', attrs: { style: 'height: 40px; margin-bottom: 12px;' } }),
        el('div', { className: 'skeleton', attrs: { style: 'height: 40px;' } })
      ]
    });
    bodyContainer.appendChild(loadingEl);

    const cancelBtn = el('button', {
      className: 'btn btn-secondary',
      text: 'Cancel',
      attrs: { type: 'button' },
      on: { click: () => drawer.close() }
    });

    const submitBtn = el('button', {
      className: 'btn btn-primary',
      text: 'Open account',
      attrs: { type: 'button', disabled: true }
    });

    const drawer = createDrawer({
      title: 'Open account',
      subtitle: 'Create a new Savings or Current account for an active customer.',
      content: bodyContainer,
      actions: [cancelBtn, submitBtn],
      triggerEl,
      confirmClose: () => hasUnsavedChanges,
      canClose: () => !isSubmitting
    });

    let customerList = [];
    let accountTypes = ['SAVINGS', 'CURRENT'];

    async function loadFormDependencies() {
      clearNode(bodyContainer);
      bodyContainer.appendChild(loadingEl);
      submitBtn.disabled = true;

      try {
        const [optionsRes, customersRes] = await Promise.all([
          accountsService.getOptions(userRole),
          customersService.getAllCustomers({ status: 'active' })
        ]);

        if (optionsRes && Array.isArray(optionsRes.account_types) && optionsRes.account_types.length > 0) {
          accountTypes = optionsRes.account_types;
        }

        if (Array.isArray(customersRes)) {
          customerList = customersRes;
        } else if (customersRes && Array.isArray(customersRes.items)) {
          customerList = customersRes.items;
        } else if (customersRes && Array.isArray(customersRes.customers)) {
          customerList = customersRes.customers;
        } else {
          customerList = [];
        }

        renderForm();
      } catch (err) {
        clearNode(bodyContainer);
        bodyContainer.appendChild(el('div', {
          className: 'alert alert-error',
          children: [
            el('p', { text: err.message || 'Unable to load account options or customer list.', attrs: { style: 'margin: 0 0 0.75rem 0;' } }),
            el('button', {
              className: 'btn btn-secondary btn-sm',
              text: 'Retry',
              attrs: { type: 'button' },
              on: { click: () => loadFormDependencies() }
            })
          ]
        }));
      }
    }

    function renderForm() {
      clearNode(bodyContainer);
      submitBtn.disabled = false;

      const form = el('form', { attrs: { novalidate: true, style: 'display: flex; flex-direction: column; gap: 1rem;' } });
      const errBox = el('div', { className: 'alert alert-error', attrs: { style: 'display: none;' } });

      const custFilterInput = el('input', {
        className: 'form-input',
        attrs: { type: 'search', placeholder: 'Filter customers by name or CUST- number...', 'aria-label': 'Filter customers' }
      });

      const custSelect = el('select', {
        className: 'form-input',
        attrs: { id: 'open-acc-customer', required: true }
      });

      function populateCustomerOptions(filterText = '') {
        const q = filterText.trim().toLowerCase();
        const prevVal = custSelect.value;
        clearNode(custSelect);
        custSelect.appendChild(el('option', { text: '— Select a customer —', attrs: { value: '' } }));

        const matches = customerList.filter(c => {
          if (!q) return true;
          return (c.name || '').toLowerCase().includes(q)
            || (c.customer_number || '').toLowerCase().includes(q)
            || (c.email || '').toLowerCase().includes(q);
        });

        for (const c of matches) {
          const opt = el('option', {
            text: `${c.name} (${c.customer_number || `ID: ${c.customer_id}`})${c.city ? ` — ${c.city}` : ''}`,
            attrs: { value: String(c.customer_id) }
          });
          custSelect.appendChild(opt);
        }

        if (prevVal && matches.some(m => String(m.customer_id) === prevVal)) {
          custSelect.value = prevVal;
        }
      }

      populateCustomerOptions();

      // Pre-select customer from ?customer=CUST-xxxxxx or ?customer=<id>
      if (preselectedCustomerParam) {
        const target = String(preselectedCustomerParam).trim().toLowerCase();
        const matched = customerList.find(c =>
          (c.customer_number || '').toLowerCase() === target
          || String(c.customer_id) === target
        );
        if (matched) {
          custSelect.value = String(matched.customer_id);
        }
      }

      custFilterInput.addEventListener('input', () => {
        populateCustomerOptions(custFilterInput.value);
      });

      const typeSelect = el('select', {
        className: 'form-input',
        attrs: { id: 'open-acc-type', required: true },
        children: accountTypes.map(t => {
          const label = t === 'SAVINGS' ? 'Savings Account' : (t === 'CURRENT' ? 'Current Account' : t);
          return el('option', { text: label, attrs: { value: t } });
        })
      });

      const nickInput = el('input', {
        className: 'form-input',
        attrs: { id: 'open-acc-nickname', type: 'text', maxlength: '100', placeholder: 'e.g. Primary Payroll' }
      });

      const markDirty = () => { hasUnsavedChanges = true; };
      custSelect.addEventListener('change', () => {
        markDirty();
        custSelect.classList.remove('is-invalid');
      });
      typeSelect.addEventListener('change', markDirty);
      nickInput.addEventListener('input', markDirty);

      form.appendChild(errBox);
      form.appendChild(el('div', {
        className: 'form-group',
        children: [
          el('label', { className: 'form-label', attrs: { for: 'open-acc-customer' }, text: 'Customer *' }),
          custFilterInput,
          el('div', { attrs: { style: 'margin-top: 0.5rem;' }, children: [custSelect] })
        ]
      }));
      form.appendChild(el('div', {
        className: 'form-group',
        children: [
          el('label', { className: 'form-label', attrs: { for: 'open-acc-type' }, text: 'Account type *' }),
          typeSelect
        ]
      }));
      form.appendChild(el('div', {
        className: 'form-group',
        children: [
          el('label', { className: 'form-label', attrs: { for: 'open-acc-nickname' }, text: 'Nickname (optional)' }),
          nickInput
        ]
      }));

      bodyContainer.appendChild(form);

      const handleSubmit = async () => {
        if (isSubmitting) return;
        errBox.style.display = 'none';
        custSelect.classList.remove('is-invalid');

        const customerId = custSelect.value;
        const accountType = typeSelect.value;
        const nickname = nickInput.value.trim() || undefined;

        if (!customerId) {
          errBox.textContent = 'Please select a customer for this account.';
          errBox.style.display = 'block';
          custSelect.classList.add('is-invalid');
          scrollFirstInvalidIntoView(form, custSelect);
          return;
        }

        isSubmitting = true;
        submitBtn.disabled = true;
        submitBtn.classList.add('is-loading');

        try {
          const res = await accountsService.createAccount({
            customer_id: Number(customerId),
            account_type: accountType,
            nickname
          });
          hasUnsavedChanges = false;
          showToast(`Account ${res.account_number || ''} opened successfully.`, 'success');
          drawer.forceClose();
          await loadAccounts();
        } catch (err) {
          errBox.textContent = err.message || 'Failed to open account.';
          errBox.style.display = 'block';
          scrollFirstInvalidIntoView(form, errBox);
        } finally {
          isSubmitting = false;
          if (document.body.contains(submitBtn)) {
            submitBtn.disabled = false;
            submitBtn.classList.remove('is-loading');
          }
        }
      };

      submitBtn.onclick = handleSubmit;
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        handleSubmit();
      });
    }

    await loadFormDependencies();
  }

  renderHeader();

  const filterBar = new FilterBar({
    container: filterMount,
    searchPlaceholder: 'Search account number, customer name, customer number, nickname...',
    searchAriaLabel: 'Search accounts',
    noun: { singular: 'account', plural: 'accounts' },
    initialSearch: initialSearchParam,
    filters: [
      {
        param: 'account_type',
        label: 'Account type',
        options: [
          { value: 'SAVINGS', label: 'Savings' },
          { value: 'CURRENT', label: 'Current' }
        ],
        default: '',
        allLabel: 'All types'
      },
      {
        param: 'status',
        label: 'Status',
        options: [
          { value: 'ACTIVE', label: 'Active' },
          { value: 'FROZEN', label: 'Frozen' },
          { value: 'CLOSED', label: 'Closed' }
        ],
        default: '',
        allLabel: 'All statuses'
      }
    ],
    onFilterChange: ({ filters, search }) => {
      currentSearch = search || '';
      currentType = filters.account_type || '';
      currentStatus = filters.status || '';
      currentPage = 1;
      applyFiltersAndRender();
    }
  });

  await loadAccounts();

  if (initialCustomerParam || urlParams.get('action')==='create') {
    await openAddAccountDrawer(initialCustomerParam || null);
  }
}
