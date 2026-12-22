import {actionTile,sectionTitle} from '../../shared/components/bank-ui.js';
/**
 * @file dashboard.js (Bank Officer)
 * @description Bank Officer Operational Dashboard Page Module.
 * Loads branch operational metrics from GET /dashboard/summary.
 */

import { dashboardService } from '../../services/dashboard.js';
import { el, clearNode } from '../../shared/utils/dom.js';
import { formatDate, formatRelativeTime, formatCurrentTime } from '../../shared/utils/formatters.js';
import {
  pageHeader,
  kpiCard,
  renderHorizontalBars,
  statusChip,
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
  const barsMount = el('div', { className: 'dashboard-grid' });
  const bottomGridMount = el('div', { className: 'dashboard-grid' });

  container.appendChild(headerMount);
  container.appendChild(el('section',{className:'card bank-panel operations-shortcuts',children:[
    sectionTitle('Quick operations'),
    el('div',{className:'operations-grid',children:[actionTile('Onboard customer','Create a customer profile','/officer/customers.html?action=create','user'),
actionTile('Open account','Set up a savings or current account','/officer/accounts.html?action=create','account'),
actionTile('Cash counter','Record deposits and withdrawals','/officer/cash.html','cash'),
actionTile('Service queue','Review customer requests','/officer/requests.html','support')]})
  ]}));
  container.appendChild(kpiMount);
  container.appendChild(barsMount);
  container.appendChild(bottomGridMount);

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
      title: 'Branch overview',
      description: 'Customer onboarding, account operations and service activity.',
      actions: [lastUpdatedSpan, refreshBtn]
    });
    headerMount.appendChild(header);
  }

  function renderKpis() {
    clearNode(kpiMount);
    const d = summaryData || {};

    kpiMount.appendChild(kpiCard({
      title: 'Customers I Added',
      value: d.customers_created_by_me ?? 0,
      subtext: 'Created by my account',
      loading: isLoading,
      error: loadError,
      onRetry: loadDashboard
    }));

    kpiMount.appendChild(kpiCard({
      title: 'Accounts I Opened',
      value: d.accounts_opened_by_me ?? 0,
      subtext: 'Branch ledger openings',
      loading: isLoading,
      error: loadError,
      onRetry: loadDashboard
    }));

    kpiMount.appendChild(kpiCard({
      title: 'Total Customers',
      value: d.customers_total ?? 0,
      subtext: 'Active branch directory',
      loading: isLoading,
      error: loadError,
      onRetry: loadDashboard
    }));

    const frozenCount = d.frozen_accounts ? (d.frozen_accounts.count ?? 0) : 0;
    kpiMount.appendChild(kpiCard({
      title: 'Frozen Accounts',
      value: frozenCount,
      subtext: frozenCount > 0 ? 'Requires attention' : 'No frozen accounts',
      loading: isLoading,
      error: loadError,
      onRetry: loadDashboard
    }));
  }

  function renderBars() {
    clearNode(barsMount);
    const d = summaryData || {};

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

  function renderBottomGrid() {
    clearNode(bottomGridMount);

    if (loadError && !summaryData) {
      bottomGridMount.appendChild(errorState({
        title: 'Unable to load branch operations',
        message: loadError,
        onRetry: loadDashboard
      }));
      return;
    }

    const d = summaryData || {};
    const noAccItems = d.customers_without_accounts ? (d.customers_without_accounts.items || []) : [];
    const frozenItems = d.frozen_accounts ? (d.frozen_accounts.items || []) : [];
    const recentCustomers = d.recent_customers || [];

    // Card 1: Needs Attention
    const attentionCard = el('div', {
      className: 'card',
      children: [
        el('div', {
          className: 'card-header',
          children: [
            el('div', {
              children: [
                el('h3', { className: 'card-title', text: 'Needs Attention' }),
                el('div', { text: 'Accounts and customer profiles requiring operational review', attrs: { style: 'font-size: var(--text-xs); color: var(--text-muted); margin-top: 2px;' } })
              ]
            })
          ]
        }),
        el('div', {
          className: 'card-body',
          children: [
            // Customers with no accounts
            el('div', {
              attrs: { style: 'margin-bottom: 1.25rem;' },
              children: [
                el('h4', { text: `Customers without accounts (${d.customers_without_accounts ? d.customers_without_accounts.count : 0})`, attrs: { style: 'font-size: 13px; font-weight: 600; margin-bottom: 0.5rem;' } }),
                noAccItems.length === 0
                  ? el('p', { text: 'All customers currently have opened accounts.', attrs: { style: 'font-size: 12px; color: var(--text-muted);' } })
                  : el('ul', {
                      attrs: { style: 'list-style: none; padding: 0; margin: 0;' },
                      children: noAccItems.slice(0, 5).map(c => el('li', {
                        attrs: { style: 'display: flex; justify-content: space-between; align-items: center; padding: 6px 0; border-bottom: 1px solid var(--border-subtle); font-size: 13px;' },
                        children: [
                          el('div', {
                            children: [
                              el('strong', { text: c.name }),
                              el('span', { text: ` (${c.customer_number || 'CUST-—'})`, attrs: { style: 'color: var(--text-muted); font-size: 12px;' } })
                            ]
                          }),
                          el('a', { className: 'btn btn-secondary btn-sm', text: 'Open account', attrs: { href: '/officer/accounts.html', style: 'font-size: 11px;' } })
                        ]
                      }))
                    })
              ]
            }),
            // Frozen accounts review
            el('div', {
              children: [
                el('h4', { text: `Frozen accounts requiring review (${d.frozen_accounts ? d.frozen_accounts.count : 0})`, attrs: { style: 'font-size: 13px; font-weight: 600; margin-bottom: 0.5rem;' } }),
                frozenItems.length === 0
                  ? el('p', { text: 'No accounts are currently frozen.', attrs: { style: 'font-size: 12px; color: var(--text-muted);' } })
                  : el('ul', {
                      attrs: { style: 'list-style: none; padding: 0; margin: 0;' },
                      children: frozenItems.slice(0, 5).map(fa => el('li', {
                        attrs: { style: 'display: flex; justify-content: space-between; align-items: center; padding: 6px 0; border-bottom: 1px solid var(--border-subtle); font-size: 13px;' },
                        children: [
                          el('div', {
                            children: [
                              el('strong', { text: fa.customer_name }),
                              el('span', { text: ` • ${fa.masked_account_number}`, attrs: { style: 'color: var(--text-muted);' } }),
                              el('div', { text: `Reason: ${fa.reason}`, attrs: { style: 'font-size: 11px; color: var(--danger-text);' } })
                            ]
                          }),
                          el('a', { className: 'btn btn-secondary btn-sm', text: 'Review', attrs: { href: '/officer/accounts.html', style: 'font-size: 11px;' } })
                        ]
                      }))
                    })
              ]
            })
          ]
        })
      ]
    });

    // Card 2: Recently Added Customers
    const recentCard = el('div', {
      className: 'card',
      children: [
        el('div', {
          className: 'card-header',
          attrs: { style: 'display: flex; justify-content: space-between; align-items: center;' },
          children: [
            el('h3', { className: 'card-title', text: 'Recently Added Customers' }),
            el('a', { className: 'btn btn-primary btn-sm', text: '+ Add customer', attrs: { href: '/officer/customers.html' } })
          ]
        }),
        el('div', {
          className: 'card-body',
          children: [
            recentCustomers.length === 0
              ? el('div', { className: 'card-empty', text: 'No recent customers found.' })
              : el('ul', {
                  attrs: { style: 'list-style: none; padding: 0; margin: 0;' },
                  children: recentCustomers.slice(0, 5).map(rc => el('li', {
                    attrs: { style: 'display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--border-subtle); font-size: 13px;' },
                    children: [
                      el('div', {
                        children: [
                          el('strong', { text: rc.name }),
                          el('div', { text: `${rc.customer_number || 'CUST-—'} • ${rc.email}`, attrs: { style: 'font-size: 11px; color: var(--text-muted);' } })
                        ]
                      }),
                      el('div', {
                        attrs: { style: 'text-align: right;' },
                        children: [
                          statusChip(rc.kyc_status),
                          el('div', { text: formatRelativeTime(rc.created_at), attrs: { style: 'font-size: 11px; color: var(--text-muted); margin-top: 2px;' } })
                        ]
                      })
                    ]
                  }))
                })
          ]
        })
      ]
    });

    bottomGridMount.appendChild(attentionCard);
    bottomGridMount.appendChild(recentCard);
  }

  function renderAll() {
    renderHeader();
    renderKpis();
    renderBars();
    renderBottomGrid();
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
