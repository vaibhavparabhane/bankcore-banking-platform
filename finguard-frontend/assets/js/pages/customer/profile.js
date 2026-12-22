/**
 * @file profile.js (Customer)
 * @description Premier Customer Profile & Security Center Page Module.
 * Displays personal credentials, verified KYC level, branch assignment,
 * and security governance status with copyable attributes and instant render.
 */

import { usersService } from '../../services/users.js';
import { dashboardService } from '../../services/dashboard.js';
import { Auth } from '../../shared/auth.js';
import { el, clearNode } from '../../shared/utils/dom.js';
import { formatShortDate, formatCurrentTime } from '../../shared/utils/formatters.js';
import {
  pageHeader,
  statusChip,
  roleChip,
  errorState,
  showToast,
  confirmDialog
} from '../../shared/components/index.js';

export async function mount(container, { user }) {
  let profileData = null;
  let summaryData = null;
  let isLoading = true;
  let loadError = null;
  let lastUpdatedTime = null;

  const headerMount = el('div');
  const heroMount = el('div');
  const securityBannerMount = el('div', { attrs: { style: 'margin: 1rem 0 1.5rem 0;' } });
  const cardsGridMount = el('div', { className: 'profile-grid', attrs: { style: 'margin-bottom: 2rem;' } });

  container.appendChild(headerMount);
  container.appendChild(heroMount);
  container.appendChild(securityBannerMount);
  container.appendChild(cardsGridMount);

  // 1. Render Accessible Page Header
  function renderHeader() {
    clearNode(headerMount);
    const lastUpdatedSpan = el('span', {
      className: 'last-updated-text',
      text: lastUpdatedTime ? `Last updated: ${lastUpdatedTime}` : 'Last updated: —'
    });

    const refreshBtn = el('button', {
      className: 'btn btn-secondary btn-sm',
      text: '🔄 Refresh',
      attrs: { type: 'button', 'aria-label': 'Refresh profile data' },
      on: { click: () => loadProfile() }
    });

    const header = pageHeader({
      title: 'Customer Profile & Security Center',
      description: 'Verified personal banking credentials, identity verification, and core security governance.',
      actions: [lastUpdatedSpan, refreshBtn]
    });
    headerMount.appendChild(header);
  }

  // 2. Render Hero Banner (Immediate render from user, enriched when API responds)
  function renderHero() {
    clearNode(heroMount);

    const p = profileData || user || {};
    const d = summaryData || {};
    const customerName = p.name || d.name || user.name || 'Valued Customer';
    const customerNumber = d.customer_number || p.customer_number || '—';
    const city = p.city || d.city || '—';
    const kycStatus = d.kyc_status || 'UNKNOWN';
    const memberSince = p.created_at ? formatShortDate(p.created_at) : (d.member_since ? formatShortDate(d.member_since) : '—');

    const nameParts = customerName.trim().split(/\s+/);
    const initials = nameParts.length >= 2
      ? (nameParts[0][0] + nameParts[nameParts.length - 1][0]).toUpperCase()
      : customerName.slice(0, 2).toUpperCase();

    const avatarEl = el('div', { className: 'customer-avatar', text: initials });

    const infoLeft = el('div', {
      className: 'customer-hero-info',
      children: [
        el('h2', { text: customerName, attrs: { style: 'font-size: 1.5rem; font-weight: 700; margin-bottom: 0.35rem;' } }),
        el('div', {
          className: 'customer-hero-meta',
          children: [
            el('span', {
              className: 'meta-pill meta-pill-copy',
              text: `🆔 ${customerNumber} 📋`,
              attrs: { title: 'Click to copy Customer ID' },
              on: {
                click: () => {
                  navigator.clipboard.writeText(customerNumber).then(() => {
                    showToast(`Customer ID ${customerNumber} copied.`, 'info');
                  });
                }
              }
            }),
            el('span', { className: 'meta-pill', text: `✉️ ${p.email || user.email || ''}` }),
            el('span', { className: 'meta-pill', text: `🛡️ ${kycStatus} KYC` }),
            el('span', { className: 'meta-pill', text: `📍 ${city}` }),
            el('span', { className: 'meta-pill', text: `📅 Member since ${memberSince}` })
          ]
        })
      ]
    });

    const leftCol = el('div', {
      className: 'customer-hero-left',
      children: [avatarEl, infoLeft]
    });

    const hero = el('section', {
      className: 'customer-hero',
      children: [leftCol]
    });
    heroMount.appendChild(hero);
  }

  // 3. Render Security Shield Trust Banner
  function renderSecurityBanner() {
    clearNode(securityBannerMount);

    const banner = el('div', {
      attrs: {
        style: 'display: flex; align-items: center; justify-content: space-between; padding: 0.875rem 1.25rem; background: var(--success-bg); border: 1px solid var(--success-border); border-radius: var(--radius-md); color: var(--success-text); flex-wrap: wrap; gap: 0.75rem; font-size: 13px;'
      },
      children: [
        el('div', {
          attrs: { style: 'display: flex; align-items: center; gap: 0.625rem;' },
          children: [
            el('span', { text: '🛡️', attrs: { style: 'font-size: 1.25rem;' } }),
            el('div', {
              children: [
                el('strong', { text: 'Session active: ' }),
                el('span', { text: 'You are signed in. Sign out when using a shared device.' })
              ]
            })
          ]
        }),
        el('span', {
          className: 'badge badge-success',
          text: 'Signed in',
          attrs: { style: 'font-size: 11px; padding: 4px 8px;' }
        })
      ]
    });

    securityBannerMount.appendChild(banner);
  }

  // 4. Render Organized Profile & Governance Cards
  function renderCards() {
    clearNode(cardsGridMount);

    if (loadError && !profileData && !summaryData) {
      cardsGridMount.appendChild(errorState({
        title: 'Unable to load personal profile',
        message: loadError,
        onRetry: loadProfile
      }));
      return;
    }

    const p = profileData || user || {};
    const d = summaryData || {};
    const kycStatus = d.kyc_status || 'UNKNOWN';
    const customerNumber = d.customer_number || p.customer_number || '—';
    const memberSince = p.created_at ? formatShortDate(p.created_at) : (d.member_since ? formatShortDate(d.member_since) : '—');

    // Card 1: Personal & Contact Credentials
    const personalCard = el('div', {
      className: 'profile-card',
      children: [
        el('h3', { className: 'profile-card-title', text: '👤 Personal & Contact Info' }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Full Legal Name' }), el('strong', { text: p.name || user.name || '—' })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Primary Email' }), el('span', { className: 'profile-field-value', text: p.email || user.email || '—' })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Registered Mobile' }), el('span', { className: 'profile-field-value', text: p.phone || '—' })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'City' }), el('span', { className: 'profile-field-value', text: p.city || d.city || '—' })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Residential Address' }), el('span', { className: 'profile-field-value', text: p.address || '—' })] })
      ]
    });

    // Card 2: Identity Verification & KYC Certificate
    const identityCard = el('div', {
      className: 'profile-card',
      children: [
        el('h3', { className: 'profile-card-title', text: 'Identity & KYC' }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'KYC Status' }), statusChip(kycStatus)] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Customer ID' }), el('strong', { text: customerNumber, attrs: { style: 'font-family: var(--font-mono); color: var(--primary);' } })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Account Tier' }), el('span', { className: 'badge badge-role', text: 'Retail customer' })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Account Standing' }), el('span', { className: 'badge badge-success', text: 'Signed-in account' })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Member Since' }), el('span', { className: 'profile-field-value', text: memberSince })] })
      ]
    });

    // Card 3: Security & Session Management
    const securityCard = el('div', {
      className: 'profile-card',
      children: [
        el('h3', { className: 'profile-card-title', text: 'Security & session' }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Ledger Architecture' }), el('span', { className: 'profile-field-value', text: 'ACID PostgreSQL Core' })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Connection Encryption' }), el('span', { className: 'profile-field-value', text: location.protocol === 'https:' ? 'HTTPS' : 'Local HTTP (not encrypted)' })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Session Status' }), el('span', { className: 'badge badge-success', text: 'Active JWT Authenticated' })] }),
        el('div', { className: 'profile-field-row', children: [el('span', { className: 'profile-field-label', text: 'Active Role' }), roleChip(p.role || user.role || 'CUSTOMER')] }),
        el('div', {
          attrs: { style: 'margin-top: 1.25rem; padding-top: 1rem; border-top: 1px solid var(--border-subtle); display: flex; justify-content: flex-end;' },
          children: [
            el('button', {
              className: 'btn btn-secondary btn-sm',
              text: 'Sign out',
              attrs: { type: 'button', style: 'color: var(--danger-text); border-color: rgba(220, 38, 38, 0.3);' },
              on: {
                click: async () => {
                  const confirmed = await confirmDialog({
                    title: 'Sign Out Confirmation',
                    content: el('div', {
                      attrs: { style: 'display: flex; gap: 0.85rem; align-items: flex-start;' },
                      children: [
                        el('div', { text: '🔒', attrs: { style: 'font-size: 1.5rem; line-height: 1; flex-shrink: 0;' } }),
                        el('div', {
                          children: [
                            el('p', { text: 'Are you sure you want to end your session?', attrs: { style: 'margin: 0 0 0.35rem 0; font-weight: 600; color: var(--text-main); font-size: 0.875rem;' } }),
                            el('p', { text: 'You will be signed out of your customer account and redirected to the login portal.', attrs: { style: 'margin: 0; color: var(--text-muted); font-size: 0.8125rem; line-height: 1.45;' } })
                          ]
                        })
                      ]
                    }),
                    confirmText: 'Log Out',
                    cancelText: 'Stay Signed In',
                    isDanger: true
                  });
                  if (confirmed) {
                    Auth.logout();
                  }
                }
              }
            })
          ]
        })
      ]
    });

    personalCard.appendChild(el('a',{className:'btn btn-primary btn-sm',text:'Request contact details update',attrs:{href:'/customer/requests.html?new=contact'}}));
    cardsGridMount.appendChild(personalCard);
    cardsGridMount.appendChild(identityCard);
    cardsGridMount.appendChild(securityCard);
  }

  function renderAll() {
    renderHeader();
    renderHero();
    renderSecurityBanner();
    renderCards();
  }

  // 5. Initial Instant Render, then parallel data fetch
  renderAll();

  async function loadProfile() {
    isLoading = true;
    loadError = null;

    try {
      const [userRes, sumRes] = await Promise.allSettled([
        usersService.getMe(),
        dashboardService.getSummary()
      ]);

      if (userRes.status === 'fulfilled') profileData = userRes.value;
      if (sumRes.status === 'fulfilled') summaryData = sumRes.value;

      lastUpdatedTime = formatCurrentTime(new Date());
      isLoading = false;
    } catch (err) {
      isLoading = false;
      loadError = err.message || 'Error loading profile.';
      showToast(loadError, 'error');
    } finally {
      renderAll();
    }
  }

  await loadProfile();
}
