/**
 * @file accounts.js (Bank Officer)
 * @description Bank Officer Accounts Ledger Controller.
 */

import { mountAccountsView } from '../shared/accounts-view.js';

export async function mount(container, context) {
  return mountAccountsView(container, {
    ...context,
    title: 'Accounts Ledger',
    subtitle: 'Branch accounts directory, opening new accounts, and lifecycle governance'
  });
}
