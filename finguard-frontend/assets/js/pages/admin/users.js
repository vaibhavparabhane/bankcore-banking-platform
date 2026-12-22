/**
 * @file users.js (Admin)
 * @description Administrator User Management Controller.
 * Refactored into a single clean, standard ES module using reusable DOM components
 * (dataTable, filterBar, pagination, drawer, dialog, password meter).
 */

import { usersService } from '../../services/users.js';
import { accountsService } from '../../services/accounts.js';
import { el, clearNode } from '../../shared/utils/dom.js';
import { formatDate, formatShortDate, formatINR, formatCurrentTime } from '../../shared/utils/formatters.js';
import { checkPasswordStrength, validateEmail, PASSWORD_RULES } from '../../shared/utils/validators.js';
import {
  pageHeader,
  statusChip,
  roleChip,
  dataTable,
  pagination,
  createDialog,
  confirmDialog,
  createDrawer,
  createRowActions,
  scrollFirstInvalidIntoView,
  showToast,
  FilterBar
} from '../../shared/components/index.js';

export async function mount(container, { user }) {
  let usersList = [];
  let totalUsers = 0;
  let isLoading = true;
  let loadError = null;
  let lastUpdatedTime = null;

  let currentPage = 1;
  const pageSize = 20;
  let currentSearch = '';
  let currentRole = '';
  let currentStatus = 'ACTIVE';
  let sortBy = 'created_at';
  let sortDir = 'desc';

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
      text: '+ Add user',
      attrs: { type: 'button' },
      on: { click: (e) => openAddUserDialog(e.currentTarget) }
    });

    const refreshBtn = el('button', {
      className: 'btn btn-secondary',
      text: 'Refresh',
      attrs: { type: 'button' },
      on: { click: () => loadUsers() }
    });

    const header = pageHeader({
      title: 'Users',
      description: 'Add, edit and manage staff and customer logins.',
      actions: [lastUpdatedSpan, refreshBtn, addBtn]
    });
    headerMount.appendChild(header);
  }

  function renderTableAndPagination() {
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
        onRetry: loadUsers
      }));
      return;
    }

    const totalPages = Math.ceil(totalUsers / pageSize) || 1;

    tableMount.appendChild(dataTable({
      columns: getColumns(),
      data: usersList,
      sortField: sortBy,
      sortDir,
      rowClassName: (u) => (!u.is_active ? 'row-inactive' : ''),
      onSort: (field) => {
        if (sortBy === field) {
          sortDir = sortDir === 'asc' ? 'desc' : 'asc';
        } else {
          sortBy = field;
          sortDir = 'asc';
        }
        currentPage = 1;
        loadUsers();
      },
      onRowClick: (row) => openUserDrawer(row),
      emptyMessage: 'No users found matching the selected filters.'
    }));

    paginationMount.appendChild(pagination({
      page: currentPage,
      totalPages,
      totalItems: totalUsers,
      limit: pageSize,
      onPageChange: (newPage) => {
        currentPage = newPage;
        loadUsers();
      }
    }));
  }

  function getColumns() {
    return [
      {
        key: 'name',
        label: 'User & Credentials',
        sortable: true,
        render: (u) => el('div', {
          children: [
            el('strong', { text: u.name || 'Unnamed User' }),
            el('div', { text: u.email, attrs: { style: 'font-size: 12px; color: var(--text-muted);' } }),
            u.customer_number ? el('span', { text: u.customer_number, attrs: { style: 'font-family: var(--font-mono); font-size: 11px; color: var(--primary);' } }) : null
          ].filter(Boolean)
        })
      },
      {
        key: 'role',
        label: 'Role',
        sortable: true,
        render: (u) => roleChip(u.role)
      },
      {
        key: 'is_active',
        label: 'Status',
        sortable: true,
        render: (u) => statusChip(u.is_active ? 'ACTIVE' : 'INACTIVE')
      },
      {
        key: 'city',
        label: 'City',
        lowPriority: true,
        render: (u) => u.city || '—'
      },
      {
        key: 'created_at',
        label: 'Created',
        sortable: true,
        lowPriority: true,
        render: (u) => formatShortDate(u.created_at)
      },
      {
        key: 'actions',
        label: 'Actions',
        isActions: true,
        align: 'right',
        render: (u) => {
          const isSelf = user && u.user_id === user.user_id;
          const isRoleLocked = u.role === 'CUSTOMER' || u.role === 'ADMIN';
          return createRowActions({
            itemLabel: u.name || u.email,
            onView: () => openUserDrawer(u),
            menuItems: [
              {
                label: 'Edit',
                onClick: () => openEditUserDialog(u)
              },
              {
                label: 'Assign role',
                disabled: isRoleLocked,
                tooltip: isRoleLocked ? `The role of ${u.role === 'ADMIN' ? 'Bank Admin' : 'Customer'} accounts cannot be changed` : '',
                onClick: () => openEditUserDialog(u, { focusRole: true })
              },
              {
                label: 'Reset password',
                onClick: () => openResetPasswordDialog(u)
              },
              { divider: true },
              u.is_active ? {
                label: 'Deactivate',
                danger: true,
                disabled: isSelf,
                tooltip: isSelf ? 'You cannot deactivate your own account' : '',
                onClick: async () => {
                  const ok = await confirmDialog({
                    title: 'Deactivate user',
                    content: `Deactivate ${u.name || u.email}? The user will be unable to log in.`,
                    confirmText: 'Deactivate',
                    isDanger: true
                  });
                  if (ok) {
                    try {
                      await usersService.deactivateUser(u.user_id);
                      showToast(`User ${u.email} deactivated.`, 'warning');
                      await loadUsers();
                    } catch (err) {
                      showToast(err.message || 'Failed to deactivate user.', 'error');
                    }
                  }
                }
              } : {
                label: 'Reactivate',
                onClick: async () => {
                  const ok = await confirmDialog({
                    title: 'Reactivate user',
                    content: `Reactivate ${u.name || u.email}? The user will regain system access.`,
                    confirmText: 'Reactivate'
                  });
                  if (ok) {
                    try {
                      await usersService.reactivateUser(u.user_id);
                      showToast(`User ${u.email} reactivated.`, 'success');
                      await loadUsers();
                    } catch (err) {
                      showToast(err.message || 'Failed to reactivate user.', 'error');
                    }
                  }
                }
              }
            ]
          });
        }
      }
    ];
  }

  async function loadUsers() {
    isLoading = true;
    loadError = null;
    renderTableAndPagination();

    try {
      const offset = (currentPage - 1) * pageSize;
      const data = await usersService.getUsers({
        search: currentSearch,
        role: currentRole,
        status: currentStatus,
        sort_by: sortBy,
        sort_dir: sortDir,
        limit: pageSize,
        offset
      });

      usersList = data.items || [];
      totalUsers = data.total ?? usersList.length;
      if (filterBar) filterBar.updateCount(totalUsers);

      lastUpdatedTime = formatCurrentTime(new Date());
      isLoading = false;
    } catch (err) {
      isLoading = false;
      loadError = err.message || 'Unable to load user directory.';
      showToast(loadError, 'error');
    } finally {
      renderHeader();
      renderTableAndPagination();
    }
  }

  // Slide-out Drawer for User Details
  async function openUserDrawer(u) {
    const content = el('div', { attrs: { style: 'display: flex; flex-direction: column; gap: 1.25rem;' } });

    content.appendChild(el('div', {
      className: 'profile-card',
      children: [
        el('h3', { className: 'profile-card-title', text: 'Identity & Access' }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'User ID' }), el('strong', { text: String(u.user_id) })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Full Name' }), el('span', { className: 'profile-field-value', text: u.name || '—' })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Email' }), el('span', { className: 'profile-field-value', text: u.email })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Role' }), roleChip(u.role)] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Status' }), statusChip(u.is_active ? 'ACTIVE' : 'INACTIVE')] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Phone' }), el('span', { className: 'profile-field-value', text: u.phone || '—' })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'City' }), el('span', { className: 'profile-field-value', text: u.city || '—' })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Address' }), el('span', { className: 'profile-field-value', text: u.address || '—' })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Created At' }), el('span', { className: 'profile-field-value', text: formatDate(u.created_at) })] })
      ]
    }));

    // If Customer role, load linked accounts
    const accountsContainer = el('div', { className: 'profile-card' });
    content.appendChild(accountsContainer);

    if (u.role === 'CUSTOMER') {
      accountsContainer.appendChild(el('h3', { className: 'profile-card-title', text: 'Linked Bank Accounts' }));
      accountsContainer.appendChild(el('div', { className: 'skeleton', attrs: { style: 'height: 60px;' } }));

      accountsService.getAccounts({ search: u.customer_number || u.email }).then(accList => {
        clearNode(accountsContainer);
        accountsContainer.appendChild(el('h3', { className: 'profile-card-title', text: `Linked Bank Accounts (${accList.length})` }));
        if (accList.length === 0) {
          accountsContainer.appendChild(el('p', { text: 'No bank accounts linked to this customer.', attrs: { style: 'font-size: 13px; color: var(--text-muted);' } }));
        } else {
          const table = el('table', {
            className: 'users-table',
            attrs: { style: 'font-size: 12px;' },
            children: [
              el('thead', { children: [el('tr', { children: [el('th', { text: 'Account' }), el('th', { text: 'Type' }), el('th', { text: 'Balance' }), el('th', { text: 'Status' })] })] }),
              el('tbody', {
                children: accList.map(a => el('tr', {
                  children: [
                    el('td', { text: a.account_number }),
                    el('td', { text: a.account_type }),
                    el('td', { text: formatINR(a.balance), attrs: { style: 'font-weight: 600;' } }),
                    el('td', { children: [statusChip(a.status)] })
                  ]
                }))
              })
            ]
          });
          accountsContainer.appendChild(table);
        }
      }).catch(() => {
        clearNode(accountsContainer);
        accountsContainer.appendChild(el('p', { text: 'Unable to load accounts.', attrs: { style: 'font-size: 12px; color: var(--danger-text);' } }));
      });
    } else {
      accountsContainer.style.display = 'none';
    }

    const drawerActions = [
      el('button', {
        className: 'btn btn-secondary btn-sm',
        text: 'Edit profile',
        attrs: { type: 'button' },
        on: { click: () => { drawer.forceClose(); openEditUserDialog(u); } }
      }),
      el('button', {
        className: 'btn btn-secondary btn-sm',
        text: 'Reset password',
        attrs: { type: 'button' },
        on: { click: () => { drawer.forceClose(); openResetPasswordDialog(u); } }
      }),
      el('button', {
        className: `btn btn-sm ${u.is_active ? 'btn-danger' : 'btn-primary'}`,
        text: u.is_active ? 'Deactivate' : 'Reactivate',
        attrs: { type: 'button' },
        on: {
          click: async () => {
            drawer.forceClose();
            if (u.is_active) {
              const ok = await confirmDialog({
                title: 'Deactivate User',
                message: `Deactivate ${u.name || u.email}? The user will be unable to log in.`,
                confirmText: 'Deactivate',
                isDanger: true
              });
              if (ok) {
                await usersService.deactivateUser(u.user_id);
                showToast(`User ${u.email} deactivated.`, 'warning');
                loadUsers();
              }
            } else {
              const ok = await confirmDialog({
                title: 'Reactivate User',
                message: `Reactivate ${u.name || u.email}? The user will regain system access.`,
                confirmText: 'Reactivate'
              });
              if (ok) {
                await usersService.reactivateUser(u.user_id);
                showToast(`User ${u.email} reactivated.`, 'success');
                loadUsers();
              }
            }
          }
        }
      })
    ];

    const drawer = createDrawer({
      title: u.name || u.email,
      content,
      actions: drawerActions
    });
  }

  // Create Password Input with Strength Meter and Toggle
  function createPasswordInputWithMeter() {
    const wrapper = el('div', { attrs: { style: 'display: flex; flex-direction: column; gap: 4px;' } });
    const pwInput = el('input', {
      className: 'form-input',
      attrs: { type: 'password', required: true, autocomplete: 'new-password', placeholder: '••••••••' }
    });

    const toggleBtn = el('button', {
      className: 'btn-toggle-password',
      text: 'Show',
      attrs: { type: 'button' },
      on: {
        click: () => {
          const isPw = pwInput.type === 'password';
          pwInput.type = isPw ? 'text' : 'password';
          toggleBtn.textContent = isPw ? 'Hide' : 'Show';
        }
      }
    });

    const inputRow = el('div', {
      className: 'input-password-wrapper',
      children: [pwInput, toggleBtn]
    });
    wrapper.appendChild(inputRow);

    // 5 Meter Bars
    const meterBars = [1, 2, 3, 4, 5].map(() => el('div', { className: 'meter-bar' }));
    const meterTrack = el('div', { className: 'password-meter-track', children: meterBars });
    wrapper.appendChild(meterTrack);

    // 5 Rules List
    const ruleItems = {};
    const rulesList = el('ul', {
      className: 'password-rules-list',
      children: PASSWORD_RULES.map(r => {
        const li = el('li', {
          className: 'invalid',
          children: [
            el('span', { text: '✕', attrs: { 'aria-hidden': 'true', style: 'font-weight: 700;' } }),
            el('span', { text: r.label })
          ]
        });
        ruleItems[r.id] = li;
        return li;
      })
    });
    wrapper.appendChild(rulesList);

    pwInput.addEventListener('input', () => {
      const { score, ruleResults } = checkPasswordStrength(pwInput.value);
      meterBars.forEach((bar, idx) => {
        bar.className = 'meter-bar';
        if (idx < score) {
          bar.classList.add(`active-${score}`);
        }
      });

      PASSWORD_RULES.forEach(r => {
        const li = ruleItems[r.id];
        const passed = ruleResults[r.id];
        li.className = passed ? 'valid' : 'invalid';
        li.firstChild.textContent = passed ? '✓' : '✕';
      });
    });

    return { wrapper, pwInput };
  }

  // Add User Dialog
  function bindFormLabels(form) {
    form.querySelectorAll(".form-group").forEach((g,i)=>{const label=g.querySelector("label"),control=g.querySelector("input,textarea,select");if(label&&control){control.id=control.id||"user-field-"+i;label.htmlFor=control.id;}});
  }

  function openAddUserDialog() {
    const form = el('form', { attrs: { novalidate: true, style: 'display: flex; flex-direction: column; gap: 1rem;' } });
    const errBox = el('div', { className: 'alert alert-error', attrs: { style: 'display: none;' } });

    const roleSelect = el('select', {
      className: 'form-input',
      children: [
        el('option', { text: 'Customer', attrs: { value: 'CUSTOMER' } }),
        el('option', { text: 'Bank Officer', attrs: { value: 'BANK_OFFICER' } }),
        el('option', { text: 'Administrator', attrs: { value: 'ADMIN' } })
      ]
    });

    const nameInput = el('input', { className: 'form-input', attrs: { type: 'text', placeholder: 'Jane Smith', required: true } });
    const emailInput = el('input', { className: 'form-input', attrs: { type: 'email', placeholder: 'user@finguard.test', required: true } });
    const phoneInput = el('input', { className: 'form-input', attrs: { type: 'tel', placeholder: '+91 98765 43210' } });
    const cityInput = el('input', { className: 'form-input', attrs: { type: 'text', placeholder: 'Mumbai' } });
    const addressInput = el('textarea', { className: 'form-input', attrs: { rows: '2', placeholder: 'Residential address' } });
    const { wrapper: pwWrapper, pwInput } = createPasswordInputWithMeter();

    form.appendChild(errBox);
    form.appendChild(el('div', { className: 'form-group', children: [el('label', { className: 'form-label', text: 'System Role *' }), roleSelect] }));
    form.appendChild(el('div', { className: 'form-group', children: [el('label', { className: 'form-label', text: 'Full Name *' }), nameInput] }));
    form.appendChild(el('div', { className: 'form-group', children: [el('label', { className: 'form-label', text: 'Email Address *' }), emailInput] }));
    form.appendChild(el('div', { className: 'form-group', children: [el('label', { className: 'form-label', text: 'Phone Number' }), phoneInput] }));
    form.appendChild(el('div', { className: 'form-group', children: [el('label', { className: 'form-label', text: 'City' }), cityInput] }));
    form.appendChild(el('div', { className: 'form-group', children: [el('label', { className: 'form-label', text: 'Residential Address' }), addressInput] }));
    form.appendChild(el('div', { className: 'form-group', children: [el('label', { className: 'form-label', text: 'Initial Password *' }), pwWrapper] }));

    bindFormLabels(form);
    createDialog({
      title: 'Create system user',
      presentation: 'page',
      content: form,
      confirmText: 'Create User',
      onConfirm: async () => {
        const role = roleSelect.value;
        const name = nameInput.value.trim();
        const email = emailInput.value.trim();
        const password = pwInput.value;

        if (!name) {
          errBox.textContent = 'Please enter user name.';
          errBox.style.display = 'block';
          nameInput.focus();
          return false;
        }

        if (!email || !validateEmail(email)) {
          errBox.textContent = 'Please enter a valid email address.';
          errBox.style.display = 'block';
          emailInput.focus();
          return false;
        }

        const { valid } = checkPasswordStrength(password);
        if (!valid) {
          errBox.textContent = 'Password does not satisfy all 5 complexity requirements.';
          errBox.style.display = 'block';
          pwInput.focus();
          return false;
        }

        try {
          await usersService.createUser({
            role,
            name,
            email,
            password,
            phone: phoneInput.value.trim() || undefined,
            city: cityInput.value.trim() || undefined,
            address: addressInput.value.trim() || undefined
          });
          showToast(`User ${email} created successfully.`, 'success');
          await loadUsers();
          return true;
        } catch (err) {
          errBox.textContent = err.message || 'Failed to create user.';
          errBox.style.display = 'block';
          return false;
        }
      }
    });
  }

  // Edit User Dialog
  function openEditUserDialog(u, { focusRole = false } = {}) {
    const form = el('form', { attrs: { novalidate: true, style: 'display: flex; flex-direction: column; gap: 1rem;' } });
    const errBox = el('div', { className: 'alert alert-error', attrs: { style: 'display: none;' } });

    const roleSelect = el('select', {
      className: 'form-input',
      children: [
        el('option', { text: 'Bank Officer', attrs: { value: 'BANK_OFFICER', selected: u.role === 'BANK_OFFICER' ? '' : undefined } }),
        el('option', { text: 'Customer', attrs: { value: 'CUSTOMER', selected: u.role === 'CUSTOMER' ? '' : undefined } }),
        el('option', { text: 'Administrator', attrs: { value: 'ADMIN', selected: u.role === 'ADMIN' ? '' : undefined } })
      ]
    });
    if (u.role === 'CUSTOMER' || u.role === 'ADMIN') {
      roleSelect.disabled = true;
      roleSelect.title = `The role of ${u.role} accounts cannot be modified.`;
    }

    const nameInput = el('input', { className: 'form-input', attrs: { type: 'text', value: u.name || '', required: true } });
    const emailInput = el('input', { className: 'form-input', attrs: { type: 'email', value: u.email, required: true } });
    const phoneInput = el('input', { className: 'form-input', attrs: { type: 'tel', value: u.phone || '' } });
    const cityInput = el('input', { className: 'form-input', attrs: { type: 'text', value: u.city || '' } });
    const addressInput = el('textarea', { className: 'form-input', attrs: { rows: '2' }, text: u.address || '' });

    form.appendChild(errBox);
    form.appendChild(el('div', { className: 'form-group', children: [el('label', { className: 'form-label', text: 'Assign Role' }), roleSelect] }));
    form.appendChild(el('div', { className: 'form-group', children: [el('label', { className: 'form-label', text: 'Full Name *' }), nameInput] }));
    form.appendChild(el('div', { className: 'form-group', children: [el('label', { className: 'form-label', text: 'Email Address *' }), emailInput] }));
    form.appendChild(el('div', { className: 'form-group', children: [el('label', { className: 'form-label', text: 'Phone Number' }), phoneInput] }));
    form.appendChild(el('div', { className: 'form-group', children: [el('label', { className: 'form-label', text: 'City' }), cityInput] }));
    form.appendChild(el('div', { className: 'form-group', children: [el('label', { className: 'form-label', text: 'Address' }), addressInput] }));

    bindFormLabels(form);
    createDialog({
      title: `Edit user: ${u.email}`,
      presentation: 'page',
      content: form,
      confirmText: 'Save Changes',
      onConfirm: async () => {
        const name = nameInput.value.trim();
        const email = emailInput.value.trim();
        nameInput.classList.remove('is-invalid');
        emailInput.classList.remove('is-invalid');

        if (!name) {
          errBox.textContent = 'Please enter a valid name.';
          errBox.style.display = 'block';
          nameInput.classList.add('is-invalid');
          scrollFirstInvalidIntoView(form, nameInput);
          return false;
        }
        if (!email || !validateEmail(email)) {
          errBox.textContent = 'Please enter a valid email.';
          errBox.style.display = 'block';
          emailInput.classList.add('is-invalid');
          scrollFirstInvalidIntoView(form, emailInput);
          return false;
        }

        const updatePayload = {
          name,
          email,
          phone: phoneInput.value.trim() || undefined,
          city: cityInput.value.trim() || undefined,
          address: addressInput.value.trim() || undefined
        };
        if (!roleSelect.disabled && roleSelect.value !== u.role) {
          updatePayload.role = roleSelect.value;
        }

        try {
          await usersService.updateUser(u.user_id, updatePayload);
          showToast(`User ${email} updated.`, 'success');
          await loadUsers();
          return true;
        } catch (err) {
          errBox.textContent = err.message || 'Failed to update user.';
          errBox.style.display = 'block';
          return false;
        }
      }
    });

    if (focusRole && !roleSelect.disabled) {
      roleSelect.focus();
    }
  }

  // Reset Password Dialog
  function openResetPasswordDialog(u) {
    const form = el('form', { attrs: { novalidate: true, style: 'display: flex; flex-direction: column; gap: 1rem;' } });
    const errBox = el('div', { className: 'alert alert-error', attrs: { style: 'display: none;' } });
    const { wrapper: pwWrapper, pwInput } = createPasswordInputWithMeter();

    form.appendChild(errBox);
    form.appendChild(el('p', { text: `Set a new password for ${u.name || u.email}.`, attrs: { style: 'font-size: 13px; color: var(--text-muted);' } }));
    form.appendChild(el('div', { className: 'form-group', children: [el('label', { className: 'form-label', text: 'New Password *' }), pwWrapper] }));

    createDialog({
      title: 'Reset User Password',
      content: form,
      confirmText: 'Update Password',
      onConfirm: async () => {
        const password = pwInput.value;
        const { valid } = checkPasswordStrength(password);
        if (!valid) {
          errBox.textContent = 'Password does not meet all 5 requirements.';
          errBox.style.display = 'block';
          pwInput.focus();
          return false;
        }

        try {
          await usersService.resetPassword(u.user_id, password);
          showToast(`Password updated for ${u.email}.`, 'success');
          return true;
        } catch (err) {
          errBox.textContent = err.message || 'Failed to reset password.';
          errBox.style.display = 'block';
          return false;
        }
      }
    });
  }

  renderHeader();

  const filterBar = new FilterBar({
    container: filterMount,
    searchPlaceholder: 'Search name, email, phone, customer number...',
    searchAriaLabel: 'Search users directory',
    noun: { singular: 'user', plural: 'users' },
    filters: [
      {
        param: 'role',
        label: 'Role',
        options: [
          { value: 'ADMIN', label: 'Admin' },
          { value: 'BANK_OFFICER', label: 'Bank Officer' },
          { value: 'CUSTOMER', label: 'Customer' }
        ],
        default: '',
        allLabel: 'All roles'
      },
      {
        param: 'status',
        label: 'Status',
        options: [
          { value: 'ACTIVE', label: 'Active' },
          { value: 'INACTIVE', label: 'Inactive' }
        ],
        default: 'ACTIVE',
        allLabel: 'All statuses'
      }
    ],
    onFilterChange: ({ filters, search }) => {
      currentSearch = search || '';
      currentRole = filters.role || '';
      currentStatus = filters.status || '';
      currentPage = 1;
      loadUsers();
    }
  });

  await loadUsers();
}
