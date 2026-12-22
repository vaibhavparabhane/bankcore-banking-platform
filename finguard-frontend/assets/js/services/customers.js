/**
 * @file customers.js
 * @description Customer Profiles Service.
 * Interacts with /customers endpoints for listing, inspecting, onboarding, editing, and deactivating customers.
 */

import { apiRequest } from '../shared/api.js';

export const customersService = {
  async getAllCustomers(params = {}) {
    const records = [];
    for (let offset = 0; ; offset += 100) {
      const result = await this.getCustomers({...params, limit:100, offset});
      const page = Array.isArray(result) ? result : result.items || [];
      records.push(...page);
      if (page.length < 100 || (result.total != null && records.length >= result.total)) return records;
    }
  },

  /**
   * List customers with optional search filtering, status filtering, sorting, and pagination.
   * @param {Object} [params={}]
   * @param {string} [params.search]
   * @param {string} [params.status]
   * @param {string} [params.sort_by]
   * @param {string} [params.sort_dir]
   * @param {number} [params.limit]
   * @param {number} [params.offset]
   * @param {AbortSignal} [signal]
   * @returns {Promise<{ total: number, limit: number, offset: number, items: Array<Object> }>}
   */
  async getCustomers(params = {}, signal = null) {
    const q = new URLSearchParams();
    if (params.search && params.search.trim()) q.append('search', params.search.trim());
    if (params.status) q.append('status', params.status);
    if (params.sort_by) q.append('sort_by', params.sort_by);
    if (params.sort_dir) q.append('sort_dir', params.sort_dir);
    if (params.limit !== undefined) q.append('limit', String(params.limit));
    if (params.offset !== undefined) q.append('offset', String(params.offset));

    const qs = q.toString() ? `?${q.toString()}` : '';
    return apiRequest(`/customers${qs}`, { signal });
  },

  /**
   * Get single customer details by customer ID.
   * @param {number|string} customerId
   * @param {AbortSignal} [signal]
   * @returns {Promise<Object>}
   */
  async getCustomer(customerId, signal = null) {
    return apiRequest(`/customers/${customerId}`, { signal });
  },

  /**
   * Retrieve customer linked banking accounts.
   * Attempts dedicated accounts sub-route first with fallback to customer detail accounts payload.
   * @param {number|string} customerId
   * @param {AbortSignal} [signal]
   * @returns {Promise<Array<Object>>}
   */
  async getCustomerAccounts(customerId, signal = null) {
    try {
      return await apiRequest(`/customers/${customerId}/accounts`, { signal });
    } catch {
      const cust = await apiRequest(`/customers/${customerId}`, { signal });
      return cust.accounts || [];
    }
  },

  /**
   * Create a new customer profile linked to a registered user account (Officer or Admin only).
   * @param {Object} data
   * @param {string} data.name
   * @param {string} data.email
   * @param {string} data.phone
   * @param {string} data.city
   * @param {string} [data.address]
   * @returns {Promise<Object>}
   */
  async createCustomer(data) {
    return apiRequest('/customers', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  /**
   * Update existing customer profile information (Officer or Admin only).
   * @param {number|string} customerId
   * @param {Object} data
   * @returns {Promise<Object>}
   */
  async updateCustomer(customerId, data) {
    return apiRequest(`/customers/${customerId}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },

  /**
   * Soft-delete/deactivate customer profile.
   * Only allowed when every linked banking account is closed.
   * @param {number|string} customerId
   * @param {number|string} [userId]
   * @returns {Promise<Object>}
   */
  async deactivateCustomer(customerId, userId = null) {
    if (userId) {
      try {
        return await apiRequest(`/users/${userId}/deactivate`, { method: 'POST' });
      } catch (err) {
        if (err && err.status === 403) {
          // If caller lacks admin permissions on /users, try /customers
          return await apiRequest(`/customers/${customerId}`, { method: 'DELETE' });
        }
        throw err;
      }
    }
    return apiRequest(`/customers/${customerId}`, { method: 'DELETE' });
  },

  /**
   * Reactivate a soft-deleted customer (Officer or Admin).
   * @param {number|string} customerId
   * @returns {Promise<Object>}
   */
  async reactivateCustomer(customerId) {
    return apiRequest(`/customers/${customerId}/reactivate`, { method: 'POST' });
  }
};
