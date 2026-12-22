/**
 * @file index.js
 * @description Central export index for BankCore shared UI components.
 */

export { pageHeader } from './header.js';
export { kpiCard } from './kpi-card.js';
export { accountCard } from './account-card.js';
export { statusChip, roleChip, moneyText } from './chips.js';
export { dataTable } from './data-table.js';
export { pagination } from './pagination.js';
export { createDialog, confirmDialog, scrollFirstInvalidIntoView } from './dialog.js';
export { createDrawer } from './drawer.js';
export { createRowActions, closeActiveActionMenu } from './action-menu.js';
export { showToast } from './toast.js';
export { emptyState, errorState } from './states.js';
export { renderHorizontalBars, render7DayBarChart } from './charts.js';
export { openStatementDrawer } from './statement-drawer.js';
export {
  openCustomerFormDrawer,
  openCustomerDetailDrawer,
  formatPhoneNumber,
  formatCity,
  formatOnboardedDate,
} from './customer-drawer.js';
export { FilterBar } from '../filter-bar.js';
