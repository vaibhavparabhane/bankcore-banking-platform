/**
 * @file users.js
 * @description User Management Service.
 * Interacts with /users endpoints for administrative identity, role management, and password resets.
 */

import { apiRequest } from '../shared/api.js';

export const usersService = {
  /**
   * List users with server-side search, filtering, and pagination.
   * @param {Object} [params={}]
   * @param {string} [params.search]
   * @param {string} [params.role]
   * @param {string} [params.status]
   * @param {string} [params.sort_by]
   * @param {string} [params.sort_dir]
   * @param {number} [params.limit=20]
   * @param {number} [params.offset=0]
   * @param {AbortSignal} [signal]
   * @returns {Promise<{ items: Array<Object>, total: number, limit: number, offset: number }>}
   */
  async getUsers(params = {}, signal = null) {
    const q = new URLSearchParams();
    if (params.search) q.append('search', params.search);
    if (params.role && params.role !== 'ALL') q.append('role', params.role);
    if (params.status && params.status !== 'ALL') q.append('status', params.status);
    if (params.sort_by) q.append('sort_by', params.sort_by);
    if (params.sort_dir) q.append('sort_dir', params.sort_dir);
    if (params.limit !== undefined) q.append('limit', String(params.limit));
    if (params.offset !== undefined) q.append('offset', String(params.offset));

    const qs = q.toString() ? `?${q.toString()}` : '';
    return apiRequest(`/users${qs}`, { signal });
  },

  /**
   * Get single user profile by ID.
   * @param {number|string} userId
   * @param {AbortSignal} [signal]
   * @returns {Promise<Object>}
   */
  async getUser(userId, signal = null) {
    return apiRequest(`/users/${userId}`, { signal });
  },

  /**
   * Get authenticated user profile (/users/me).
   * @param {AbortSignal} [signal]
   * @returns {Promise<Object>}
   */
  async getMe(signal = null) {
    return apiRequest('/users/me', { signal });
  },

  /**
   * Get user management options (roles, sort fields, statuses).
   * @param {AbortSignal} [signal]
   * @returns {Promise<{ roles: string[], statuses: string[], sort_fields: string[] }>}
   */
  async getOptions(signal = null) {
    try {
      return await apiRequest('/users/options', { signal });
    } catch {
      return {
        roles: ['ADMIN', 'BANK_OFFICER', 'CUSTOMER'],
        statuses: ['ACTIVE', 'INACTIVE', 'LOCKED'],
        sort_fields: ['created_at', 'name', 'email', 'role']
      };
    }
  },

  /**
   * Create a new user (Admin only).
   * @param {Object} data
   * @returns {Promise<Object>}
   */
  async createUser(data) {
    return apiRequest('/users', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  /**
   * Update an existing user profile (Admin only).
   * @param {number|string} userId
   * @param {Object} data
   * @returns {Promise<Object>}
   */
  async updateUser(userId, data) {
    return apiRequest(`/users/${userId}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },

  /**
   * Reset user password (Admin only).
   * @param {number|string} userId
   * @param {string} newPassword
   * @returns {Promise<Object>}
   */
  async resetPassword(userId, newPassword) {
    return apiRequest(`/users/${userId}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ password: newPassword })
    });
  },

  /**
   * Deactivate a user account (Admin only).
   * @param {number|string} userId
   * @returns {Promise<Object>}
   */
  async deactivateUser(userId) {
    return apiRequest(`/users/${userId}/deactivate`, {
      method: 'POST'
    });
  },

  /**
   * Reactivate an inactive user account (Admin only).
   * @param {number|string} userId
   * @returns {Promise<Object>}
   */
  async reactivateUser(userId) {
    return apiRequest(`/users/${userId}/reactivate`, {
      method: 'POST'
    });
  }
};
