/**
 * @file account-card.js
 * @description Modern Digital Banking Card & Compact Account Card Components.
 * Offers realistic digital banking card styling (EMV chip, contactless waves, gradient skins, copy button),
 * and links to the comprehensive statement drawer.
 */

import { el } from '../utils/dom.js';
import { statusChip } from './chips.js';
import { formatINR } from '../utils/formatters.js';
import { openStatementDrawer } from './statement-drawer.js';
import { showToast } from './toast.js';

/**
 * Create an Account Card. Supports 'digital' (customer retail card) and 'compact' (staff list).
 * @param {Object} options
 * @param {Object} options.account
 * @param {'digital'|'compact'} [options.mode='digital']
 * @param {Object} [options.customerInfo={}]
 * @param {HTMLElement|HTMLElement[]} [options.actions]
 * @returns {HTMLElement}
 */
export function accountCard({ account, mode = 'digital', customerInfo = {}, actions = null }) {
  const acc = account || {};
  const isSavings = String(acc.account_type || acc.type || '').toUpperCase() === 'SAVINGS';
  const isFrozen = String(acc.status || '').toUpperCase() === 'FROZEN';
  const accNum = String(acc.account_number || acc.masked_number || '••••');

  // Format account number with 4-digit spacing for realistic embossed card feel
  const cleanDigits = accNum.replace(/[^0-9•]/g, '');
  let formattedDisplayNumber = accNum;
  if (cleanDigits.length >= 8) {
    formattedDisplayNumber = cleanDigits.match(/.{1,4}/g)?.join(' ') || accNum;
  }

  // Customer product card: account details and direct task links.
  if (mode === 'digital') {
    const id = encodeURIComponent(String(acc.account_id));
    const card = el('article', {className:'card account-product-card',children:[
      el('div',{className:'account-product-top',children:[
        el('div',{children:[el('span',{className:'account-product-type',text:isSavings?'Savings account':'Current account'}),
          el('h3',{text:acc.nickname || (isSavings?'Savings':'Current')+' account'})]}),statusChip(acc.status)
      ]}),
      el('div',{className:'account-product-number',text:'•••• '+accNum.slice(-4)}),
      el('div',{className:'account-product-balance',children:[el('p',{text:'Recorded balance'}),el('strong',{text:formatINR(acc.balance)})]}),
      el('div',{className:'account-product-actions',children:[
        el('a',{className:'btn btn-primary btn-sm',text:'View statement',attrs:{href:'/customer/statements.html?account='+id}}),
        acc.status==='ACTIVE'?el('a',{className:'btn btn-secondary btn-sm',text:'Transfer',attrs:{href:'/customer/transfer.html?from='+id}}):null,
        el('a',{className:'btn btn-secondary btn-sm',text:'Request help',attrs:{href:'/customer/requests.html?account='+id}})
      ].filter(Boolean)})
    ]});
    return card;
  }

  // 2. Compact Mode (for Admin & Officer Lists)
  const card = el('article', { className: 'account-card', attrs: { role: 'region', 'aria-label': `Account ${accNum}` } });

  const headerLeft = el('div', {
    children: [
      el('span', { className: 'account-type-badge', text: acc.account_type || acc.type || 'ACCOUNT' }),
      acc.is_primary ? el('span', { className: 'primary-badge', text: 'Primary' }) : null,
      el('div', { className: 'account-number-masked', text: formattedDisplayNumber })
    ].filter(Boolean)
  });

  const headerRight = el('div', {
    children: [statusChip(acc.status)]
  });

  const header = el('div', {
    className: 'account-card-header',
    children: [headerLeft, headerRight]
  });
  card.appendChild(header);

  const body = el('div', {
    children: [
      acc.nickname ? el('div', { className: 'account-nickname', text: acc.nickname }) : null,
      el('div', { className: 'account-balance-amount', text: formatINR(acc.balance) })
    ].filter(Boolean)
  });
  card.appendChild(body);

  if (actions) {
    const footer = el('div', {
      attrs: { style: 'display: flex; justify-content: flex-end; border-top: 1px solid var(--border-color); padding-top: 0.75rem; margin-top: 0.5rem;' }
    });
    if (Array.isArray(actions)) {
      actions.forEach(a => { if (a) footer.appendChild(a); });
    } else {
      footer.appendChild(actions);
    }
    card.appendChild(footer);
  }

  return card;
}
