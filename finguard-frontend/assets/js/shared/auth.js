/**
 * @file auth.js
 * @description BankCore Client Authentication and Session State Service.
 * Manages JWT access & refresh tokens, authenticated user profile, and session termination.
 */

import { CONFIG } from './config.js';

export const ALLOWED_ROLES = ['ADMIN', 'BANK_OFFICER', 'CUSTOMER'];

export const Auth = {
  TOKEN_KEY: 'finguard_access_token',
  REFRESH_KEY: 'finguard_refresh_token',
  USER_KEY: 'finguard_user',

  getAccessToken() {
    return sessionStorage.getItem(this.TOKEN_KEY);
  },

  getRefreshToken() {
    return sessionStorage.getItem(this.REFRESH_KEY);
  },

  getUser() {
    try {
      const u = sessionStorage.getItem(this.USER_KEY);
      return u ? JSON.parse(u) : null;
    } catch {
      return null;
    }
  },

  getUserRole() {
    const user = this.getUser();
    return (user && user.role) ? user.role.toUpperCase() : null;
  },

  isAuthenticated() {
    return !!this.getAccessToken();
  },

  isRoleValid(role) {
    if (!role) return false;
    return ALLOWED_ROLES.includes(role.toUpperCase());
  },

  getRoleDashboardPath(role) {
    const r = (role || this.getUserRole() || '').toUpperCase();
    switch (r) {
      case 'ADMIN':
        return '/admin/dashboard.html';
      case 'BANK_OFFICER':
        return '/officer/dashboard.html';
      case 'CUSTOMER':
        return '/customer/dashboard.html';
      default:
        return '/login.html?error=unknown_role';
    }
  },

  setTokens(accessToken, refreshToken) {
    if (accessToken) {
      localStorage.removeItem(this.TOKEN_KEY);
      sessionStorage.setItem(this.TOKEN_KEY, accessToken);
    }
    if (refreshToken) {
      localStorage.removeItem(this.REFRESH_KEY);
      sessionStorage.setItem(this.REFRESH_KEY, refreshToken);
    }
  },

  setUser(userData) {
    if (userData) {
      const serialized = JSON.stringify(userData);
      localStorage.removeItem(this.USER_KEY);
      sessionStorage.setItem(this.USER_KEY, serialized);
    }
  },

  clearSession() {
    localStorage.removeItem(this.TOKEN_KEY);
    localStorage.removeItem(this.REFRESH_KEY);
    localStorage.removeItem(this.USER_KEY);
    sessionStorage.removeItem(this.TOKEN_KEY);
    sessionStorage.removeItem(this.REFRESH_KEY);
    sessionStorage.removeItem(this.USER_KEY);
  },

  async login(email, password) {
    const apiBase = (CONFIG && CONFIG.API_BASE_URL) ? CONFIG.API_BASE_URL : 'http://127.0.0.1:8000';
    this.clearSession();

    let res;
    try {
      res = await fetch(`${apiBase}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: (email || '').trim().toLowerCase(), password }),
        signal: AbortSignal.timeout(10000)
      });
    } catch (netErr) {
      const err = new Error(`BankCore server is unreachable at ${apiBase}. Please ensure backend is running.`);
      err.status = 0;
      throw err;
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      let msg = data.error || data.detail || (res.status === 401 ? 'Invalid email or password.' : 'Authentication failed.');
      if (Array.isArray(msg) && msg[0]) msg = msg[0].msg || msg[0].message;
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }

    this.setTokens(data.access_token, data.refresh_token);

    // Fetch verified user profile
    let profileRes;
    try {
      profileRes = await fetch(`${apiBase}/users/me`, {headers:{'Authorization':`Bearer ${data.access_token}`},signal:AbortSignal.timeout(10000)});
    } catch { this.clearSession(); throw new Error('Unable to verify your session. Please try again.'); }

    if (profileRes.ok) {
      const profile = await profileRes.json();
      const roleUpper = (profile.role || '').toUpperCase();
      if (!this.isRoleValid(roleUpper)) {
        this.clearSession();
        const err = new Error(`Role '${profile.role}' is not recognized on BankCore.`);
        err.status = 403;
        throw err;
      }
      this.setUser(profile);
      return profile;
    } else {
      this.clearSession();
      const err = new Error('Failed to retrieve user profile.');
      err.status = profileRes.status;
      throw err;
    }
  },

  async verifySession() {
    if (!this.isAuthenticated()) {
      return null;
    }

    const apiBase = (CONFIG && CONFIG.API_BASE_URL) ? CONFIG.API_BASE_URL : 'http://127.0.0.1:8000';
    const token = this.getAccessToken();

    try {
      let res = await fetch(`${apiBase}/users/me`, {
        headers: { 'Authorization': `Bearer ${token}` }, signal: AbortSignal.timeout(10000)
      });

      // Handle token expiration: attempt 1 refresh
      if (res.status === 401) {
        const refreshToken = this.getRefreshToken();
        if (refreshToken) {
          const refreshRes = await fetch(`${apiBase}/auth/refresh`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refresh_token: refreshToken }), signal: AbortSignal.timeout(10000)
          });
          if (refreshRes.ok) {
            const refreshData = await refreshRes.json();
            this.setTokens(refreshData.access_token, refreshData.refresh_token);
            res = await fetch(`${apiBase}/users/me`, {
              headers: { 'Authorization': `Bearer ${refreshData.access_token}` }, signal: AbortSignal.timeout(10000)
            });
          }
        }
      }

      if (res.ok) {
        const profile = await res.json();
        const roleUpper = (profile.role || '').toUpperCase();
        if (!this.isRoleValid(roleUpper)) {
          this.clearSession();
          return null;
        }
        this.setUser(profile);
        return profile;
      } else {
        this.clearSession();
        return null;
      }
    } catch {
      // Never authorize a protected page using an unverified cached profile.
      this.clearSession();
      return null;
    }
  },

  async logout(isAuto = false) {
    const refreshToken = this.getRefreshToken();
    const apiBase = (CONFIG && CONFIG.API_BASE_URL) ? CONFIG.API_BASE_URL : 'http://127.0.0.1:8000';

    this.clearSession();
    if (refreshToken) {
      try {
        await fetch(`${apiBase}/auth/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: refreshToken }),
          signal: AbortSignal.timeout(5000)
        });
      } catch {
        // Continue clearing client tokens regardless of network response
      }
    }

    this.clearSession();
    window.location.href = isAuto ? '/login.html?error=session_expired' : '/login.html?logout=true';
  }
};
