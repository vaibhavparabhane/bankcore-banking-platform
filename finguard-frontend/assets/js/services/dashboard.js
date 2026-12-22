/**
 * @file dashboard.js
 * @description Dashboard Service Layer for BankCore Core Banking.
 * Calls GET /dashboard/summary with caller's JWT token.
 */

import { apiRequest } from '../shared/api.js';

export const dashboardService = {
  /**
   * Fetch role-tailored dashboard summary.
   * Returns AdminDashboardSummary, BankOfficerDashboardSummary, or CustomerDashboardSummary.
   * @param {AbortSignal} [signal]
   * @returns {Promise<Object>}
   */
  async getSummary(signal = null) {
    return apiRequest('/dashboard/summary', { signal });
  }
};
