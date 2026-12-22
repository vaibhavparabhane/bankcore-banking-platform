/**
 * @file config.js
 * @description Centralized BankCore Client Configuration for Shared & Role Modules.
 */

export const CONFIG = {
  // Backend FastAPI API URL
  API_BASE_URL: 'http://127.0.0.1:8000',

  // Session inactivity timeout (minutes)
  INACTIVITY_MINUTES: 15,
  WARNING_BEFORE_MINUTES: 1,

  // User Management Module Configurations
  USERS: {
    ENDPOINTS: {
      OPTIONS: '/users/options',
      LIST: '/users',
      DETAIL: (id) => `/users/${id}`,
      CREATE: '/users',
      UPDATE: (id) => `/users/${id}`,
      RESET_PASSWORD: (id) => `/users/${id}/reset-password`,
      DEACTIVATE: (id) => `/users/${id}/deactivate`,
      REACTIVATE: (id) => `/users/${id}/reactivate`,
    },
    PAGE_SIZES: [10, 20, 50],
    DEFAULT_PAGE_SIZE: 20,
    DEBOUNCE_MS: 300,
    DATE_FORMAT: 'en-IN',
  },

  // Customer Management Module Configurations
  CUSTOMERS: {
    PHONE_PREFIX: '+91',
    NAME_MIN_LENGTH: 2,
    NAME_MAX_LENGTH: 80,
    CITY_MIN_LENGTH: 2,
    CITY_MAX_LENGTH: 50,
    PASSWORD_MIN_LENGTH: 8,
    PASSWORD_GENERATE_LENGTH: 12,
    PAGE_SIZE: 20,
    DEFAULT_SORT_FIELD: 'created_at',
    DEFAULT_SORT_DIR: 'desc',
    ENDPOINTS: {
      LIST: '/customers',
      DETAIL: (id) => `/customers/${id}`,
      CREATE: '/customers',
      UPDATE: (id) => `/customers/${id}`,
      DELETE: (id) => `/customers/${id}`,
      ACCOUNTS: (id) => `/customers/${id}/accounts`,
    },
    STRINGS: {
      PAGE_TITLE: 'Customers',
      PAGE_SUBTITLE: 'View customers, add new ones and open accounts.',
      BTN_ADD_CUSTOMER: 'Add customer',
      DRAWER_ADD_TITLE: 'Add customer',
      DRAWER_ADD_SUBTITLE: "Creates the customer's profile and sign-in login.",
      DRAWER_EDIT_TITLE: 'Edit customer',
      DRAWER_EDIT_SUBTITLE: 'Update customer contact details and profile information.',
      SUCCESS_CREATED_TITLE: 'Customer created',
      COPY_PASSWORD_NOTE: 'Share this password with the customer securely. It will not be shown again.',
      VERIFY_IDENTITY_LABEL: "I have verified this customer's identity in person",
      ERR_PHONE_INVALID: 'Enter a valid 10-digit Indian mobile number',
      ERR_EMAIL_EXISTS: 'A customer with this email already exists',
      ERR_PHONE_EXISTS: 'A customer with this phone number already exists',
      ERR_PERMISSION_DENIED: 'You do not have permission to add customers',
      ERR_NETWORK: "Can't reach the server. Try again.",
      CONFIRM_UNSAVED: 'You have unsaved changes. Are you sure you want to discard them?',
      CONFIRM_DEACTIVATE_TITLE: 'Deactivate customer',
      CONFIRM_DEACTIVATE_MSG: 'Deactivating this customer profile will prevent any new transactions or accounts. Deactivation is only allowed when every account is closed.',
    }
  },

  // Centralized User-Visible Strings
  STRINGS: {
    PAGE_TITLE: 'User Management',
    PAGE_DESC: 'Enterprise administration for system credentials, customer profiles, and role assignments.',
    BTN_ADD_USER: 'Add user',
    BTN_CLEAR_FILTERS: 'Clear filters',
    BTN_RETRY: 'Retry',
    BTN_SAVE_CHANGES: 'Save changes',
    BTN_RESET_PASSWORD: 'Reset password',
    BTN_DEACTIVATE: 'Deactivate user',
    BTN_REACTIVATE: 'Reactivate user',
    BTN_CANCEL: 'Cancel',
    BTN_CLOSE: 'Close',
    STATUS_ACTIVE: 'Active',
    STATUS_INACTIVE: 'Inactive',
    STATUS_ALL: 'All statuses',
    ROLE_ALL: 'All roles',
    ERR_LOAD_FAILED: 'Failed to load data from server. Please check your network and retry.',
    ERR_PERMISSION_DENIED: 'You do not have permission to perform this action.',
    SUCCESS_USER_CREATED: 'User created successfully.',
    SUCCESS_USER_UPDATED: 'User updated successfully.',
    SUCCESS_PW_RESET: 'Password reset successfully.',
    SUCCESS_DEACTIVATED: 'User deactivated successfully.',
    SUCCESS_REACTIVATED: 'User reactivated successfully.',
    TOAST_USER_CREATED: 'User created successfully.',
    TOAST_USER_UPDATED: 'User updated successfully.',
    TOAST_PASSWORD_RESET: 'Password reset successfully.',
    TOAST_USER_DEACTIVATED: 'User deactivated successfully.',
    TOAST_USER_REACTIVATED: 'User reactivated successfully.',
    DRAWER_TITLE: 'User Profile & Details',
    CONFIRM_UNSAVED: 'You have unsaved changes. Are you sure you want to discard them?'
  }
};

if (typeof window !== 'undefined') {
  window.CONFIG = CONFIG;
}
