/**
 * @file accounts.js
 * @description Banking Accounts Ledger Service.
 * Interacts with /accounts endpoints for listing, creating, freezing, and closing accounts.
 */

import { apiRequest } from '../shared/api.js';

export const accountsService = {
  async getStatement(accountId, limit = 25, offset = 0) {
    return apiRequest(`/accounts/${accountId}/statement?limit=${limit}&offset=${offset}`);
  },

  async transferOwn(data) {
    return apiRequest('/accounts/transfer/own', { method: 'POST', body: JSON.stringify(data) });
  },

  async getAllAccounts(params = {}) {
    const records = [];
    for (let offset = 0; ; offset += 100) {
      const page = await this.getAccounts({ ...params, limit: 100, offset });
      records.push(...page);
      if (page.length < 100) return records;
    }
  },

  /**
   * List banking accounts with optional query filtering and pagination.
   * @param {Object} [params={}]
   * @param {string} [params.search]
   * @param {string} [params.status]
   * @param {string} [params.account_type]
   * @param {number} [params.limit]
   * @param {number} [params.offset]
   * @param {AbortSignal} [signal]
   * @returns {Promise<Array<Object>>}
   */
  async getAccounts(params = {}, signal = null) {
    const q = new URLSearchParams();
    if (params.search) q.append('search', params.search);
    if (params.status && params.status !== 'ALL') q.append('status', params.status);
    if (params.account_type && params.account_type !== 'ALL') q.append('account_type', params.account_type);
    if (params.limit !== undefined) q.append('limit', String(params.limit));
    if (params.offset !== undefined) q.append('offset', String(params.offset));

    const qs = q.toString() ? `?${q.toString()}` : '';
    return apiRequest(`/accounts${qs}`, { signal });
  },

  /**
   * Get single account detail by ID.
   * @param {number|string} accountId
   * @param {AbortSignal} [signal]
   * @returns {Promise<Object>}
   */
  async getAccount(accountId, signal = null) {
    return apiRequest(`/accounts/${accountId}`, { signal });
  },

  /**
   * Retrieve account configuration options (allowed types, statuses).
   * Note: Backend restricts this endpoint to BANK_OFFICER and ADMIN.
   * For CUSTOMER role, returns standard banking defaults without 403 error.
   * @param {string} [userRole]
   * @param {AbortSignal} [signal]
   * @returns {Promise<{ account_types: string[], statuses: string[], min_freeze_reason_length: number }>}
   */
  async getOptions(userRole = '', signal = null) {
    if (userRole.toUpperCase() === 'CUSTOMER') {
      return {
        account_types: ['SAVINGS', 'CURRENT'],
        statuses: ['ACTIVE', 'FROZEN', 'CLOSED'],
        min_freeze_reason_length: 5
      };
    }
    try {
      return await apiRequest('/accounts/options', { signal });
    } catch (err) {
      return {
        account_types: ['SAVINGS', 'CURRENT'],
        statuses: ['ACTIVE', 'FROZEN', 'CLOSED'],
        min_freeze_reason_length: 5
      };
    }
  },

  /**
   * Create a new banking ledger account (Officer or Admin only).
   * @param {Object} data
   * @param {number} data.customer_id
   * @param {string} data.account_type
   * @param {string} [data.nickname]
   * @param {boolean} [data.is_primary]
   * @returns {Promise<Object>}
   */
  async createAccount(data) {
    return apiRequest('/accounts', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  /**
   * Freeze an account (Officer or Admin only).
   * @param {number|string} accountId
   * @param {string} reason
   * @returns {Promise<Object>}
   */
  async freezeAccount(accountId, reason) {
    return apiRequest(`/accounts/${accountId}/freeze`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    });
  },

  /**
   * Unfreeze a frozen account (Officer or Admin only).
   * @param {number|string} accountId
   * @returns {Promise<Object>}
   */
  async unfreezeAccount(accountId) {
    return apiRequest(`/accounts/${accountId}/unfreeze`, {
      method: 'POST'
    });
  },

  /**
   * Close an account permanently (Officer or Admin only).
   * @param {number|string} accountId
   * @returns {Promise<Object>}
   */
  async closeAccount(accountId) {
    return apiRequest(`/accounts/${accountId}/close`, {
      method: 'POST'
    });
  },

  /**
   * Update account metadata (e.g. nickname).
   * @param {number|string} accountId
   * @param {Object} data
   * @param {string} [data.nickname]
   * @param {string} [data.account_type]
   * @returns {Promise<Object>}
   */
  async updateAccount(accountId, data) {
    return apiRequest(`/accounts/${accountId}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },

  /**
   * Reopen a closed account (Officer or Admin only).
   * @param {number|string} accountId
   * @param {string} reason
   * @returns {Promise<Object>}
   */
  async reopenAccount(accountId, reason) {
    return apiRequest(`/accounts/${accountId}/reopen`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    });
  }
};
