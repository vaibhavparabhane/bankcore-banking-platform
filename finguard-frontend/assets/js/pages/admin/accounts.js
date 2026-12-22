/**
 * @file accounts.js (Admin)
 * @description Administrator Accounts Ledger Controller.
 */

import { mountAccountsView } from '../shared/accounts-view.js';

export async function mount(container, context) {
  return mountAccountsView(container, {
    ...context,
    title: 'Accounts Ledger',
    subtitle: 'Enterprise-wide banking ledger accounts, lifecycle governance, and balances'
  });
}
