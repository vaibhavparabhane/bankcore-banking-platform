/**
 * @file customers.js (Bank Officer)
 * @description Bank Officer Customers Page Controller.
 */

import { mountCustomersView } from '../shared/customers-view.js';

export async function mount(container, context) {
  return mountCustomersView(container, {
    ...context,
    title: 'Customers',
    subtitle: 'View customers, add new ones and open accounts.'
  });
}
