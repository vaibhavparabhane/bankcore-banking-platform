import {actionTile,sectionTitle} from '../../shared/components/bank-ui.js';
/**
 * @file dashboard.js (Admin)
 * @description Administrator Dashboard Page Module.
 * Loads enterprise metrics from GET /dashboard/summary.
 */

import { dashboardService } from '../../services/dashboard.js';
import { el, clearNode } from '../../shared/utils/dom.js';
import { formatRelativeTime, formatCurrentTime } from '../../shared/utils/formatters.js';
import {
  pageHeader,
  kpiCard,
  renderHorizontalBars,
  render7DayBarChart,
  roleChip,
  errorState,
  showToast
} from '../../shared/components/index.js';

export async function mount(container, { user }) {
  let summaryData = null;
  let isLoading = true;
  let loadError = null;
  let lastUpdatedTime = null;

  const headerMount = el('div');
  const kpiMount = el('div', { className: 'kpi-grid' });
  const velocityMount = el('div', { className: 'dashboard-grid', attrs: { style: 'margin-bottom: 1.5rem;' } });
  const barsMount = el('div', { className: 'dashboard-grid', attrs: { style: 'margin-bottom: 1.5rem;' } });
  const listsMount = el('div', { className: 'dashboard-grid' });

  container.appendChild(headerMount);
  container.appendChild(el('section',{className:'card bank-panel operations-shortcuts',children:[
    sectionTitle('Quick administration'),
    el('div',{className:'operations-grid',children:[actionTile('Manage users','Review access and roles','/admin/users.html','user'),
actionTile('Customer directory','Manage customer records','/admin/customers.html','account'),
actionTile('Service requests','Review branch service status','/admin/requests.html','support'),
actionTile('Audit activity','Review recorded system events','/admin/audit.html','shield')]})
  ]}));
  container.appendChild(kpiMount);
  container.appendChild(velocityMount);
  container.appendChild(barsMount);
  container.appendChild(listsMount);

  function renderHeader() {
    clearNode(headerMount);
    const lastUpdatedSpan = el('span', {
      className: 'last-updated-text',
      text: lastUpdatedTime ? `Last updated: ${lastUpdatedTime}` : 'Last updated: —'
    });

    const refreshBtn = el('button', {
      className: 'btn btn-secondary btn-sm',
      text: 'Refresh',
      attrs: { type: 'button', 'aria-label': 'Refresh dashboard data' },
      on: { click: () => loadDashboard() }
    });

    const header = pageHeader({
      title: 'Bank overview',
      description: 'Monitor users, customers, accounts and recent activity.',
      actions: [lastUpdatedSpan, refreshBtn]
    });
    headerMount.appendChild(header);
  }

  function renderKpis() {
    clearNode(kpiMount);
    const d = summaryData || {};

    const usersByRole = d.users_by_role || {};
    const totalUsers = Object.values(usersByRole).reduce((a, b) => a + Number(b), 0);

    const accountsByStatus = d.accounts_by_status || {};
    const totalAccounts = Object.values(accountsByStatus).reduce((a, b) => a + Number(b), 0);

    kpiMount.appendChild(kpiCard({
      title: 'Total Users',
      value: totalUsers,
      subtext: 'System credentials',
      loading: isLoading,
      error: loadError,
      onRetry: loadDashboard
    }));

    kpiMount.appendChild(kpiCard({
      title: 'Active Users',
      value: d.users_active ?? 0,
      subtext: 'Enabled system access',
      loading: isLoading,
      error: loadError,
      onRetry: loadDashboard
    }));

    kpiMount.appendChild(kpiCard({
      title: 'Inactive Users',
      value: d.users_inactive ?? 0,
      subtext: 'Deactivated accounts',
      loading: isLoading,
      error: loadError,
      onRetry: loadDashboard
    }));

    kpiMount.appendChild(kpiCard({
      title: 'Locked users',
      value: d.locked_users ?? 0,
      subtext: d.locked_users > 0 ? 'Exceeded failed logins' : 'Zero locked accounts',
      loading: isLoading,
      error: loadError,
      onRetry: loadDashboard
    }));

    kpiMount.appendChild(kpiCard({
      title: 'Total Customers',
      value: d.customers_total ?? 0,
      subtext: `${d.customers_active ?? 0} active customers`,
      loading: isLoading,
      error: loadError,
      onRetry: loadDashboard
    }));

    kpiMount.appendChild(kpiCard({
      title: 'Total Accounts',
      value: totalAccounts,
      subtext: 'Bank accounts',
      loading: isLoading,
      error: loadError,
      onRetry: loadDashboard
    }));
  }

  function renderCharts() {
    clearNode(velocityMount);
    clearNode(barsMount);
    const d = summaryData || {};

    // 7-day velocity chart
    velocityMount.appendChild(render7DayBarChart({
      title: 'Accounts opened in the last 7 days',
      data: d.accounts_opened_last_7_days || [],
      loading: isLoading
    }));

    // Horizontal bars
    barsMount.appendChild(renderHorizontalBars({
      title: 'Accounts by status',
      data: d.accounts_by_status || { ACTIVE: 0, FROZEN: 0, CLOSED: 0 },
      colors: { ACTIVE: '#16a34a', FROZEN: '#d97706', CLOSED: '#64748b' },
      loading: isLoading
    }));

    barsMount.appendChild(renderHorizontalBars({
      title: 'Accounts by type',
      data: d.accounts_by_type || { SAVINGS: 0, CURRENT: 0 },
      colors: { SAVINGS: '#2563eb', CURRENT: '#8b5cf6' },
      loading: isLoading
    }));
  }

  function renderLists() {
    clearNode(listsMount);

    if (loadError && !summaryData) {
      listsMount.appendChild(errorState({
        title: 'Unable to load administrative summary',
        message: loadError,
        onRetry: loadDashboard
      }));
      return;
    }

    const d = summaryData || {};
    const recentUsers = d.recent_users || [];
    const recentActivity = d.recent_activity || [];

    // Card 1: Recently Added Users
    const usersCard = el('div', {
      className: 'card',
      children: [
        el('div', {
          className: 'card-header',
          attrs: { style: 'display: flex; justify-content: space-between; align-items: center;' },
          children: [
            el('h3', { className: 'card-title', text: 'Recently Added Users' }),
            el('a', { className: 'btn btn-secondary btn-sm', text: 'View all users ›', attrs: { href: '/admin/users.html' } })
          ]
        }),
        el('div', {
          className: 'card-body',
          children: [
            recentUsers.length === 0
              ? el('div', { className: 'card-empty', text: 'No users registered yet.' })
              : el('ul', {
                  attrs: { style: 'list-style: none; padding: 0; margin: 0;' },
                  children: recentUsers.slice(0, 5).map(u => el('li', {
                    attrs: { style: 'display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--border-subtle); font-size: 13px;' },
                    children: [
                      el('div', {
                        children: [
                          el('strong', { text: u.name || 'Unnamed User' }),
                          el('div', { text: `Added by ${u.created_by_name || 'System'}`, attrs: { style: 'font-size: 11px; color: var(--text-muted);' } })
                        ]
                      }),
                      el('div', {
                        attrs: { style: 'text-align: right;' },
                        children: [
                          roleChip(u.role),
                          el('div', { text: formatRelativeTime(u.created_at), attrs: { style: 'font-size: 11px; color: var(--text-muted); margin-top: 2px;' } })
                        ]
                      })
                    ]
                  }))
                })
          ]
        })
      ]
    });

    // Card 2: Recent Activity (Immutable Audit Trail)
    const auditCard = el('div', {
      className: 'card',
      children: [
        el('div', {
          className: 'card-header',
          children: [
            el('h3', { className: 'card-title', text: 'Recent Activity' })
          ]
        }),
        el('div', {
          className: 'card-body',
          children: [
            recentActivity.length === 0
              ? el('div', { className: 'card-empty', text: 'No activity recorded yet.' })
              : el('ul', {
                  attrs: { style: 'list-style: none; padding: 0; margin: 0;' },
                  children: recentActivity.slice(0, 5).map(act => el('li', {
                    attrs: { style: 'display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--border-subtle); font-size: 13px;' },
                    children: [
                      el('div', {
                        children: [
                          el('span', { text: act.action.replace(/_/g, ' '), attrs: { style: 'font-weight: 600;' } }),
                          el('div', { text: `${act.actor_name} → ${act.target}`, attrs: { style: 'font-size: 11px; color: var(--text-muted);' } })
                        ]
                      }),
                      el('span', { text: formatRelativeTime(act.time), attrs: { style: 'font-size: 11px; color: var(--text-muted);' } })
                    ]
                  }))
                })
          ]
        })
      ]
    });

    listsMount.appendChild(usersCard);
    listsMount.appendChild(auditCard);
  }

  function renderAll() {
    renderHeader();
    renderKpis();
    renderCharts();
    renderLists();
  }

  async function loadDashboard() {
    isLoading = true;
    loadError = null;
    renderAll();

    try {
      summaryData = await dashboardService.getSummary();
      lastUpdatedTime = formatCurrentTime(new Date());
      isLoading = false;
    } catch (err) {
      isLoading = false;
      loadError = err.message || 'Unable to connect to dashboard service.';
      showToast(loadError, 'error');
    } finally {
      renderAll();
    }
  }

  await loadDashboard();
}
