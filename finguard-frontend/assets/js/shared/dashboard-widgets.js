/**
 * @file dashboard-widgets.js
 * @description Backward-compatibility proxy for dashboard widgets.
 * Re-exports modular DOM components from ./components/index.js.
 */

export {
  kpiCard as renderKpiCard,
  renderHorizontalBars,
  render7DayBarChart,
  statusChip as renderStatusChip
} from './components/index.js';
