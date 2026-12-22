import {mountWorkspace} from './workspace-panel.js';
/**
 * @file customer-drawer.js
 * @description Accessible Customer Drawer Component.
 * Supports Create mode, Edit mode, and View Details mode using native HTML5 <dialog> with focus trap.
 */

import { CONFIG } from '../config.js';
import { customersService } from '../../services/customers.js';
import { showToast } from './toast.js';
import { confirmDialog } from './dialog.js';
import { statusChip } from './chips.js';
import { el, clearNode } from '../utils/dom.js';
import { formatINR, escapeHtml } from '../utils/formatters.js';

const CFG = (CONFIG && CONFIG.CUSTOMERS) ? CONFIG.CUSTOMERS : {
  PHONE_PREFIX: '+91',
  NAME_MIN_LENGTH: 2,
  NAME_MAX_LENGTH: 80,
  CITY_MIN_LENGTH: 2,
  CITY_MAX_LENGTH: 50,
  PASSWORD_MIN_LENGTH: 8,
  PASSWORD_GENERATE_LENGTH: 12
};

/**
 * Format phone number as "+91 98765 43210". If not 10 digits, returns raw string.
 * @param {string} phone
 * @returns {string}
 */
export function formatPhoneNumber(phone) {
  if (!phone) return '—';
  const raw = String(phone).trim();
  const cleaned = raw.replace(/[\s\-\(\)\[\]]/g, '');
  let digits = cleaned;
  if (digits.startsWith('+91')) digits = digits.slice(3);
  else if (digits.startsWith('0')) digits = digits.slice(1);
  else if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);

  if (/^[6-9]\d{9}$/.test(digits)) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return raw;
}

/**
 * Neat capitalization for display only (title case each word).
 * @param {string} city
 * @returns {string}
 */
export function formatCity(city) {
  if (!city || !city.trim()) return '—';
  return city.trim().toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}

/**
 * Format onboarded date as "24 Nov 2026".
 * @param {string} dateStr
 * @returns {string}
 */
export function formatOnboardedDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * Format full date & time e.g. "24 Nov 2026, 09:21".
 * @param {string} dateStr
 * @returns {string}
 */
export function formatFullDateTime(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}, ${hours}:${mins}`;
}

/**
 * Generate cryptographically secure random password (12 characters with upper, lower, digit, symbol).
 * @param {number} [length=12]
 * @returns {string}
 */
export function generateSecurePassword(length = 12) {
  const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const lowercase = 'abcdefghijklmnopqrstuvwxyz';
  const digits = '0123456789';
  const symbols = '!@#$%^&*(),.?';
  const allChars = uppercase + lowercase + digits + symbols;

  const array = new Uint32Array(length);
  window.crypto.getRandomValues(array);

  const passwordChars = [
    uppercase[array[0] % uppercase.length],
    lowercase[array[1] % lowercase.length],
    digits[array[2] % digits.length],
    symbols[array[3] % symbols.length],
  ];

  for (let i = 4; i < length; i++) {
    passwordChars.push(allChars[array[i] % allChars.length]);
  }

  // Shuffle with Fisher-Yates
  const shuffleArray = new Uint32Array(length);
  window.crypto.getRandomValues(shuffleArray);
  for (let i = length - 1; i > 0; i--) {
    const j = shuffleArray[i] % (i + 1);
    [passwordChars[i], passwordChars[j]] = [passwordChars[j], passwordChars[i]];
  }

  return passwordChars.join('');
}

/**
 * Evaluate password strength and compliance rules.
 * @param {string} pw
 * @returns {{ score: number, label: string, rules: { length: boolean, upper: boolean, lower: boolean, digit: boolean, symbol: boolean } }}
 */
export function evaluatePasswordStrength(pw) {
  const p = String(pw || '');
  const rules = {
    length: p.length >= 8,
    upper: /[A-Z]/.test(p),
    lower: /[a-z]/.test(p),
    digit: /[0-9]/.test(p),
    symbol: /[!@#$%^&*(),.?":{}|<>]/.test(p)
  };

  let count = 0;
  if (rules.length) count++;
  if (rules.upper) count++;
  if (rules.lower) count++;
  if (rules.digit) count++;
  if (rules.symbol) count++;

  let label = 'Weak';
  if (count >= 5 && p.length >= 12) label = 'Strong';
  else if (count >= 4) label = 'Good';
  else if (count >= 3) label = 'Fair';

  return { score: count, label, rules };
}

/**
 * Extract 10-digit Indian mobile number from raw input.
 * @param {string} rawPhone
 * @returns {string} 10 digits or empty string
 */
export function cleanIndianMobileDigits(rawPhone) {
  if (!rawPhone) return '';
  const cleaned = String(rawPhone).replace(/[\s\-\(\)\[\]]/g, '');
  if (cleaned.startsWith('+91')) return cleaned.slice(3);
  if (cleaned.startsWith('0')) return cleaned.slice(1);
  if (cleaned.startsWith('91') && cleaned.length === 12) return cleaned.slice(2);
  return cleaned;
}

/**
 * Open Customer Drawer in Create or Edit mode.
 * @param {Object} options
 * @param {'create'|'edit'} options.mode
 * @param {Object} [options.customer=null] - Customer record for edit mode
 * @param {Function} [options.onSuccess=null] - Invoked with created/updated customer
 * @param {HTMLElement} [options.triggerEl=null] - Trigger element to restore focus on close
 */
export function openCustomerFormDrawer({ mode = 'create', customer = null, onSuccess = null, triggerEl = null }) {
  const activeTrigger = triggerEl || document.activeElement;
  let hasUnsavedChanges = false;
  let inMemoryPassword = '';

  const isEdit = mode === 'edit';
  const drawerTitle = isEdit ? 'Edit customer' : 'Add customer';
  const drawerSubtitle = isEdit ? 'Update customer contact details and profile information.' : "Creates the customer's profile and sign-in login.";

  // Create Native Dialog Container
  const dialog = el('section', {
    className: 'record-workspace customer-workspace',
    attrs: {
      'aria-labelledby': 'drawer-heading',
      'aria-describedby': 'drawer-subheading',
      'role': 'region'
    }
  });

  const drawerHeading = el('h1', { className: 'drawer-title', attrs: { id: 'drawer-heading' }, text: drawerTitle });
  const drawerSubheading = el('p', { className: 'drawer-subtitle', attrs: { id: 'drawer-subheading' }, text: drawerSubtitle });

  const drawerHeader = el('div', {
    className: 'drawer-header',
    children: [
      el('div', {
        children: [
          drawerHeading,
          drawerSubheading
        ]
      }),
      el('button', {
        className: 'btn btn-secondary workspace-back',
        text: '‹ Back to customers',
        attrs: { type: 'button', 'aria-label': 'Back to customer list' },
        on: { click: () => attemptClose() }
      })
    ]
  });

  const form = el('form', {
    attrs: {
      id: 'customer-drawer-form',
      novalidate: 'true',
      style: 'display: flex; flex-direction: column; flex: 1; overflow: hidden; min-height: 0; margin: 0;'
    }
  });

  const drawerBody = el('div', {
    className: 'drawer-body',
    attrs: { style: 'flex: 1; overflow-y: auto; padding: 1.5rem; display: flex; flex-direction: column; gap: 1.125rem;' }
  });

  // Drawer-level Alert Box for 403 / 5xx / Network Errors
  const drawerAlert = el('div', {
    className: 'alert alert-error',
    attrs: { role: 'alert', style: 'display: none; margin-bottom: 0.5rem;' }
  });
  drawerBody.appendChild(drawerAlert);

  // Read-only metadata in Edit Mode
  if (isEdit && customer) {
    const metaBox = el('div', {
      className: 'profile-card',
      attrs: { style: 'background: var(--bg-subtle); padding: 0.875rem 1rem; border-radius: var(--radius-md); border: 1px solid var(--border-color);' },
      children: [
        el('div', {
          attrs: { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem;' },
          children: [
            el('span', { text: 'Customer number', attrs: { style: 'font-size: 12px; color: var(--text-muted); font-weight: 500;' } }),
            el('span', { text: customer.customer_number || '—', attrs: { style: 'font-family: var(--font-mono); font-weight: 700; font-size: 13px;' } })
          ]
        }),
        el('div', {
          attrs: { style: 'display: flex; justify-content: space-between; align-items: center;' },
          children: [
            el('span', { text: 'KYC status', attrs: { style: 'font-size: 12px; color: var(--text-muted); font-weight: 500;' } }),
            statusChip(customer.kyc_status || 'VERIFIED')
          ]
        })
      ]
    });
    drawerBody.appendChild(metaBox);
  }

  // 1. Full Name Field
  const initialName = (isEdit && customer) ? (customer.name || '') : '';
  const nameInput = el('input', {
    className: 'form-input',
    attrs: {
      type: 'text',
      id: 'cust-name',
      name: 'name',
      placeholder: 'e.g. Aarav Sharma',
      value: initialName,
      required: true,
      'aria-required': 'true',
      'aria-describedby': 'name-error'
    }
  });
  const nameError = el('div', { className: 'field-error', attrs: { id: 'name-error', role: 'alert' } });
  const nameGroup = el('div', {
    className: 'form-group',
    children: [
      el('label', { className: 'form-label', attrs: { for: 'cust-name' }, text: 'Full name *' }),
      nameInput,
      nameError
    ]
  });
  drawerBody.appendChild(nameGroup);

  // 2. Email Address Field
  const initialEmail = (isEdit && customer) ? (customer.email || '') : '';
  const emailInput = el('input', {
    className: 'form-input',
    attrs: {
      type: 'email',
      id: 'cust-email',
      name: 'email',
      placeholder: 'e.g. aarav.sharma@example.com',
      value: initialEmail,
      required: true,
      'aria-required': 'true',
      'aria-describedby': 'email-error'
    }
  });
  const emailError = el('div', { className: 'field-error', attrs: { id: 'email-error', role: 'alert' } });
  const emailGroup = el('div', {
    className: 'form-group',
    children: [
      el('label', { className: 'form-label', attrs: { for: 'cust-email' }, text: 'Email address *' }),
      emailInput,
      emailError
    ]
  });
  drawerBody.appendChild(emailGroup);

  // 3. Mobile Number Field (with fixed +91 prefix outside input)
  const initialPhoneDigits = (isEdit && customer) ? cleanIndianMobileDigits(customer.phone) : '';
  const phonePrefix = el('span', { className: 'phone-prefix', text: CFG.PHONE_PREFIX || '+91', attrs: { 'aria-hidden': 'true' } });
  const phoneInput = el('input', {
    className: 'form-input phone-number-input',
    attrs: {
      type: 'tel',
      id: 'cust-phone',
      name: 'phone',
      placeholder: '98765 43210',
      value: initialPhoneDigits,
      required: true,
      'aria-required': 'true',
      'aria-describedby': 'phone-error'
    }
  });
  const phoneError = el('div', { className: 'field-error', attrs: { id: 'phone-error', role: 'alert' } });
  const phoneInputWrapper = el('div', { className: 'phone-input-wrapper', children: [phonePrefix, phoneInput] });
  const phoneGroup = el('div', {
    className: 'form-group',
    children: [
      el('label', { className: 'form-label', attrs: { for: 'cust-phone' }, text: 'Mobile number *' }),
      phoneInputWrapper,
      phoneError
    ]
  });
  drawerBody.appendChild(phoneGroup);

  // 4. City Field
  const initialCity = (isEdit && customer) ? (customer.city || '') : '';
  const cityInput = el('input', {
    className: 'form-input',
    attrs: {
      type: 'text',
      id: 'cust-city',
      name: 'city',
      placeholder: 'e.g. Mumbai',
      value: initialCity,
      required: true,
      'aria-required': 'true',
      'aria-describedby': 'city-error'
    }
  });
  const cityError = el('div', { className: 'field-error', attrs: { id: 'city-error', role: 'alert' } });
  const cityGroup = el('div', {
    className: 'form-group',
    children: [
      el('label', { className: 'form-label', attrs: { for: 'cust-city' }, text: 'City *' }),
      cityInput,
      cityError
    ]
  });
  drawerBody.appendChild(cityGroup);

  // 5. Address Field (optional)
  const initialAddress = (isEdit && customer) ? (customer.address || '') : '';
  const addressInput = el('textarea', {
    className: 'form-input',
    attrs: {
      id: 'cust-address',
      name: 'address',
      rows: '2',
      placeholder: 'e.g. Flat 402, Marine Drive, Nariman Point'
    }
  });
  addressInput.value = initialAddress;
  const addressGroup = el('div', {
    className: 'form-group',
    children: [
      el('label', { className: 'form-label', attrs: { for: 'cust-address' }, text: 'Residential address (optional)' }),
      addressInput
    ]
  });
  drawerBody.appendChild(addressGroup);

  // 6. Password and Checklist (Create Mode Only)
  let passwordInput = null;
  let passwordError = null;
  let verifyCheckbox = null;
  let verifyError = null;
  let meterFill = null;
  let meterLabel = null;
  let ruleElements = {};

  if (!isEdit) {
    passwordInput = el('input', {
      className: 'form-input',
      attrs: {
        type: 'password',
        id: 'cust-password',
        name: 'password',
        placeholder: 'Min 8 characters',
        required: true,
        'aria-required': 'true',
        'aria-describedby': 'password-error'
      }
    });

    const togglePwBtn = el('button', {
      className: 'btn btn-secondary btn-sm',
      text: 'Show',
      attrs: { type: 'button', 'aria-label': 'Show password' },
      on: {
        click: () => {
          const isText = passwordInput.getAttribute('type') === 'text';
          passwordInput.setAttribute('type', isText ? 'password' : 'text');
          togglePwBtn.textContent = isText ? 'Show' : 'Hide';
          togglePwBtn.setAttribute('aria-label', isText ? 'Show password' : 'Hide password');
        }
      }
    });

    const generatePwBtn = el('button', {
      className: 'btn btn-secondary btn-sm',
      text: 'Generate',
      attrs: { type: 'button', 'aria-label': 'Generate secure random password' },
      on: {
        click: () => {
          const gen = generateSecurePassword(CFG.PASSWORD_GENERATE_LENGTH || 12);
          passwordInput.value = gen;
          passwordInput.setAttribute('type', 'text');
          togglePwBtn.textContent = 'Hide';
          inMemoryPassword = gen;
          hasUnsavedChanges = true;
          updatePasswordUI(gen);
          validateField('password');
        }
      }
    });

    const pwInputGroup = el('div', {
      attrs: { style: 'display: flex; gap: 0.5rem; align-items: stretch;' },
      children: [
        el('div', { attrs: { style: 'flex: 1;' }, children: [passwordInput] }),
        togglePwBtn,
        generatePwBtn
      ]
    });

    meterFill = el('div', { className: 'meter-fill', attrs: { style: 'width: 0%; height: 4px; background: var(--border-color); border-radius: 2px; transition: all 0.2s;' } });
    meterLabel = el('span', { text: '', attrs: { style: 'font-size: 11px; color: var(--text-muted); font-weight: 600;' } });
    const meterContainer = el('div', {
      attrs: { style: 'margin-top: 6px; display: flex; flex-direction: column; gap: 4px;' },
      children: [
        el('div', { attrs: { style: 'width: 100%; height: 4px; background: var(--bg-subtle); border-radius: 2px; overflow: hidden;' }, children: [meterFill] }),
        meterLabel
      ]
    });

    ruleElements = {
      length: el('li', { text: 'Minimum 8 characters' }),
      upper: el('li', { text: 'At least one uppercase letter' }),
      lower: el('li', { text: 'At least one lowercase letter' }),
      digit: el('li', { text: 'At least one digit' }),
      symbol: el('li', { text: 'At least one special character' })
    };

    const rulesChecklist = el('ul', {
      className: 'password-rules-list',
      children: Object.values(ruleElements)
    });

    passwordError = el('div', { className: 'field-error', attrs: { id: 'password-error', role: 'alert' } });

    const passwordGroup = el('div', {
      className: 'form-group',
      children: [
        el('label', { className: 'form-label', attrs: { for: 'cust-password' }, text: 'Initial sign-in password *' }),
        pwInputGroup,
        meterContainer,
        rulesChecklist,
        passwordError
      ]
    });
    drawerBody.appendChild(passwordGroup);

    // 7. Identity Verification Checkbox
    verifyCheckbox = el('input', {
      attrs: {
        type: 'checkbox',
        id: 'cust-verify-id',
        required: true,
        'aria-required': 'true',
        'aria-describedby': 'verify-error'
      }
    });
    verifyError = el('div', { className: 'field-error', attrs: { id: 'verify-error', role: 'alert' } });
    const verifyGroup = el('div', {
      className: 'form-group',
      children: [
        el('div', {
          attrs: { style: 'display: flex; gap: 0.5rem; align-items: flex-start;' },
          children: [
            verifyCheckbox,
            el('label', {
              attrs: { for: 'cust-verify-id', style: 'font-size: 13px; color: var(--text-main); font-weight: 500; cursor: pointer;' },
              text: "I have verified this customer's identity in person *"
            })
          ]
        }),
        verifyError
      ]
    });
    drawerBody.appendChild(verifyGroup);
  }

  // Footer Buttons
  const cancelBtn = el('button', {
    className: 'btn btn-secondary',
    text: 'Cancel',
    attrs: { type: 'button' },
    on: { click: () => attemptClose() }
  });

  const submitBtn = el('button', {
    className: 'btn btn-primary',
    text: isEdit ? 'Save changes' : 'Create customer',
    attrs: {
      type: 'submit',
      form: 'customer-drawer-form',
      disabled: isEdit ? true : null
    }
  });

  const drawerFooter = el('div', {
    className: 'drawer-footer',
    attrs: { style: 'display: flex; justify-content: flex-end; gap: 0.75rem; padding: 1rem 1.5rem; flex-shrink: 0; border-top: 1px solid var(--border-color); background: var(--bg-canvas);' },
    children: [cancelBtn, submitBtn]
  });

  form.appendChild(drawerBody);
  form.appendChild(drawerFooter);

  dialog.appendChild(drawerHeader);
  dialog.appendChild(form);

  // Track field changes for Edit Mode
  const checkDirty = () => {
    hasUnsavedChanges = true;
    if (isEdit && customer) {
      const curName = nameInput.value.trim();
      const curEmail = emailInput.value.trim();
      const curPhone = cleanIndianMobileDigits(phoneInput.value);
      const curCity = cityInput.value.trim();
      const curAddress = addressInput.value.trim();

      const nameChanged = curName !== initialName;
      const emailChanged = curEmail !== initialEmail;
      const phoneChanged = curPhone !== initialPhoneDigits;
      const cityChanged = curCity !== initialCity;
      const addressChanged = curAddress !== initialAddress;

      const isChanged = nameChanged || emailChanged || phoneChanged || cityChanged || addressChanged;
      submitBtn.disabled = !isChanged;
    }
  };

  nameInput.addEventListener('input', checkDirty);
  emailInput.addEventListener('input', checkDirty);
  phoneInput.addEventListener('input', (e) => {
    // Normalise pasted phone containing +91 or spaces
    const rawVal = phoneInput.value;
    if (rawVal.includes('+91') || rawVal.includes(' ') || rawVal.includes('-')) {
      const cleaned = cleanIndianMobileDigits(rawVal);
      if (cleaned.length <= 10) phoneInput.value = cleaned;
    }
    checkDirty();
  });
  cityInput.addEventListener('input', checkDirty);
  addressInput.addEventListener('input', checkDirty);

  if (passwordInput) {
    passwordInput.addEventListener('input', () => {
      hasUnsavedChanges = true;
      inMemoryPassword = passwordInput.value;
      updatePasswordUI(passwordInput.value);
    });
  }

  function updatePasswordUI(pw) {
    if (!meterFill || !meterLabel) return;
    const { score, label, rules } = evaluatePasswordStrength(pw);

    // Update rules list
    for (const [key, passed] of Object.entries(rules)) {
      if (ruleElements[key]) {
        ruleElements[key].className = passed ? 'rule-passed' : 'rule-failed';
        ruleElements[key].textContent = `${passed ? '✓' : '•'} ${ruleElements[key].textContent.replace(/^[✓•]\s*/, '')}`;
      }
    }

    const colors = ['#dc2626', '#ea580c', '#d97706', '#16a34a', '#15803d'];
    const pct = Math.min(100, Math.max(10, score * 20));
    meterFill.style.width = `${pct}%`;
    meterFill.style.backgroundColor = colors[Math.max(0, score - 1)] || '#dc2626';
    meterLabel.textContent = `Strength: ${label}`;
    meterLabel.style.color = colors[Math.max(0, score - 1)] || 'var(--text-muted)';
  }

  // Field validation on blur
  function setFieldError(inputEl, errorEl, msg) {
    if (msg) {
      errorEl.textContent = msg;
      errorEl.style.display = 'block';
      inputEl.setAttribute('aria-invalid', 'true');
      inputEl.classList.add('is-invalid');
    } else {
      errorEl.textContent = '';
      errorEl.style.display = 'none';
      inputEl.removeAttribute('aria-invalid');
      inputEl.classList.remove('is-invalid');
    }
  }

  function validateField(field) {
    let isValid = true;
    if (field === 'name') {
      const val = nameInput.value.replace(/\s+/g, ' ').trim();
      if (!val) {
        setFieldError(nameInput, nameError, 'Please enter customer name.');
        isValid = false;
      } else if (val.length < 2 || val.length > 80) {
        setFieldError(nameInput, nameError, 'Name must be between 2 and 80 characters.');
        isValid = false;
      } else {
        setFieldError(nameInput, nameError, null);
      }
    } else if (field === 'email') {
      const val = emailInput.value.trim();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!val) {
        setFieldError(emailInput, emailError, 'Please enter an email address.');
        isValid = false;
      } else if (!emailRegex.test(val)) {
        setFieldError(emailInput, emailError, 'Enter a valid email address.');
        isValid = false;
      } else {
        setFieldError(emailInput, emailError, null);
      }
    } else if (field === 'phone') {
      const digits = cleanIndianMobileDigits(phoneInput.value);
      if (!digits) {
        setFieldError(phoneInput, phoneError, 'Enter a valid 10-digit Indian mobile number.');
        isValid = false;
      } else if (!/^[6-9]\d{9}$/.test(digits)) {
        setFieldError(phoneInput, phoneError, 'Enter a valid 10-digit Indian mobile number.');
        isValid = false;
      } else {
        setFieldError(phoneInput, phoneError, null);
      }
    } else if (field === 'city') {
      const val = cityInput.value.replace(/\s+/g, ' ').trim();
      if (!val) {
        setFieldError(cityInput, cityError, 'Please enter city.');
        isValid = false;
      } else if (val.length < 2 || val.length > 50) {
        setFieldError(cityInput, cityError, 'City must be between 2 and 50 characters.');
        isValid = false;
      } else {
        setFieldError(cityInput, cityError, null);
      }
    } else if (field === 'password' && !isEdit) {
      const val = passwordInput ? passwordInput.value : '';
      const { rules } = evaluatePasswordStrength(val);
      if (!val || !rules.length || !rules.upper || !rules.lower || !rules.digit || !rules.symbol || new TextEncoder().encode(val).length > 72) {
        setFieldError(passwordInput, passwordError, 'Use 8 or more characters including uppercase, lowercase, a number and a symbol (maximum 72 UTF-8 bytes).');
        isValid = false;
      } else {
        setFieldError(passwordInput, passwordError, null);
      }
    } else if (field === 'verify' && !isEdit) {
      if (verifyCheckbox && !verifyCheckbox.checked) {
        verifyError.textContent = 'You must confirm customer identity verification.';
        verifyError.style.display = 'block';
        verifyCheckbox.setAttribute('aria-invalid', 'true');
        isValid = false;
      } else if (verifyError) {
        verifyError.textContent = '';
        verifyError.style.display = 'none';
        if (verifyCheckbox) verifyCheckbox.removeAttribute('aria-invalid');
      }
    }
    return isValid;
  }

  nameInput.addEventListener('blur', () => validateField('name'));
  emailInput.addEventListener('blur', () => validateField('email'));
  phoneInput.addEventListener('blur', () => validateField('phone'));
  cityInput.addEventListener('blur', () => validateField('city'));
  if (passwordInput) passwordInput.addEventListener('blur', () => validateField('password'));
  if (verifyCheckbox) verifyCheckbox.addEventListener('change', () => validateField('verify'));

  // Form Submit Handler
  let isSubmitting = false;

  submitBtn.addEventListener('click', (e) => {
    if (!submitBtn.disabled && !isSubmitting) {
      if (typeof form.requestSubmit === 'function') {
        form.requestSubmit();
      } else {
        form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      }
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    drawerAlert.style.display = 'none';

    // Validate all fields
    const validName = validateField('name');
    const validEmail = validateField('email');
    const validPhone = validateField('phone');
    const validCity = validateField('city');
    const validPw = isEdit ? true : validateField('password');
    const validVerify = isEdit ? true : validateField('verify');

    if (!validName || !validEmail || !validPhone || !validCity || !validPw || !validVerify) {
      // Focus first error field
      if (!validName) nameInput.focus();
      else if (!validEmail) emailInput.focus();
      else if (!validPhone) phoneInput.focus();
      else if (!validCity) cityInput.focus();
      else if (!validPw && passwordInput) passwordInput.focus();
      else if (!validVerify && verifyCheckbox) verifyCheckbox.focus();
      return;
    }

    const digits = cleanIndianMobileDigits(phoneInput.value);
    const formattedPhone = `+91${digits}`;
    const cleanName = nameInput.value.replace(/\s+/g, ' ').trim();
    const cleanCity = cityInput.value.replace(/\s+/g, ' ').trim();
    const cleanEmail = emailInput.value.trim().toLowerCase();
    const cleanAddress = addressInput.value.trim() || null;

    // Disable submit button during request (no double submit)
    isSubmitting = true;
    submitBtn.disabled = true;
    const origBtnText = submitBtn.textContent;
    submitBtn.textContent = isEdit ? 'Saving…' : 'Creating…';

    try {
      if (isEdit) {
        const payload = {};
        if (cleanName !== initialName) payload.name = cleanName;
        if (cleanEmail !== initialEmail) payload.email = cleanEmail;
        if (digits !== initialPhoneDigits) payload.phone = formattedPhone;
        if (cleanCity !== initialCity) payload.city = cleanCity;
        if (cleanAddress !== initialAddress) payload.address = cleanAddress;

        const updated = await customersService.updateCustomer(customer.customer_id, payload);
        hasUnsavedChanges = false;
        showToast('Customer updated', 'success');
        if (onSuccess) onSuccess(updated);
        closeDialog();
      } else {
        const payload = {
          name: cleanName,
          email: cleanEmail,
          phone: formattedPhone,
          city: cleanCity,
          address: cleanAddress,
          password: passwordInput.value
        };

        const created = await customersService.createCustomer(payload);
        hasUnsavedChanges = false;
        showToast('Customer created', 'success');
        if (onSuccess) onSuccess(created);
        renderSuccessView(created, passwordInput.value);
      }
    } catch (err) {
      submitBtn.disabled = false;
      submitBtn.textContent = origBtnText;

      const status = err.status;
      const detail = err.message || (err.data && err.data.detail) || '';

      if (status === 409) {
        const lowerDetail = detail.toLowerCase();
        if (lowerDetail.includes('email')) {
          setFieldError(emailInput, emailError, 'A customer with this email already exists');
          emailInput.focus();
        } else if (lowerDetail.includes('phone')) {
          setFieldError(phoneInput, phoneError, 'A customer with this phone number already exists');
          phoneInput.focus();
        } else {
          drawerAlert.textContent = detail || 'Conflict: Record already exists.';
          drawerAlert.style.display = 'block';
        }
      } else if (status === 422) {
        const lowerDetail = detail.toLowerCase();
        if (lowerDetail.includes('phone') || lowerDetail.includes('mobile')) {
          setFieldError(phoneInput, phoneError, 'Enter a valid 10-digit Indian mobile number');
          phoneInput.focus();
        } else if (lowerDetail.includes('email')) {
          setFieldError(emailInput, emailError, detail);
          emailInput.focus();
        } else if (lowerDetail.includes('name')) {
          setFieldError(nameInput, nameError, detail);
          nameInput.focus();
        } else if (lowerDetail.includes('city')) {
          setFieldError(cityInput, cityError, detail);
          cityInput.focus();
        } else {
          drawerAlert.textContent = detail || 'Validation error.';
          drawerAlert.style.display = 'block';
        }
      } else if (status === 403) {
        drawerAlert.textContent = 'You do not have permission to add customers';
        drawerAlert.style.display = 'block';
      } else {
        drawerAlert.textContent = "Can't reach the server. Try again.";
        drawerAlert.style.display = 'block';
      }
    } finally {
      isSubmitting = false;
    }
  });

  // Success view inside drawer for Create Mode
  function renderSuccessView(created, generatedPw) {
    clearNode(drawerBody);
    clearNode(drawerFooter);
    if (drawerHeading) drawerHeading.textContent = 'Customer created';
    if (drawerSubheading) drawerSubheading.textContent = 'Initial credentials and profile summary.';

    const successCard = el('div', {
      className: 'drawer-success-card',
      attrs: { style: 'display: flex; flex-direction: column; gap: 1.25rem; text-align: left;' }
    });

    const headerBlock = el('div', {
      attrs: { style: 'display: flex; gap: 0.85rem; align-items: center;' },
      children: [
        el('div', {
          text: '✓',
          attrs: { style: 'display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; border-radius: 50%; background: var(--success-bg); color: var(--success); font-size: 22px; font-weight: 700;' }
        }),
        el('div', {
          children: [
            el('h3', { text: 'Customer created', attrs: { style: 'margin: 0; font-size: 1.125rem; font-weight: 700; color: var(--text-main);' } }),
            el('p', { text: 'Customer profile registered and initial credentials created.', attrs: { style: 'margin: 0; font-size: 13px; color: var(--text-muted);' } })
          ]
        })
      ]
    });
    successCard.appendChild(headerBlock);

    // Profile Details Table
    const detailsTable = el('div', {
      className: 'profile-card',
      attrs: { style: 'background: var(--bg-subtle); padding: 1rem; border-radius: var(--radius-md); border: 1px solid var(--border-color);' },
      children: [
        el('div', {
          attrs: { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem;' },
          children: [
            el('span', { text: 'Customer number', attrs: { style: 'font-size: 13px; color: var(--text-muted);' } }),
            el('div', {
              attrs: { style: 'display: flex; align-items: center; gap: 0.5rem;' },
              children: [
                el('span', { text: created.customer_number || '—', attrs: { style: 'font-family: var(--font-mono); font-weight: 700; font-size: 14px;' } }),
                el('button', {
                  className: 'btn btn-secondary btn-sm',
                  text: 'Copy',
                  attrs: { type: 'button', 'aria-label': 'Copy customer number' },
                  on: {
                    click: async () => {
                      if (created.customer_number) {
                        await navigator.clipboard.writeText(created.customer_number);
                        showToast('Customer number copied', 'info');
                      }
                    }
                  }
                })
              ]
            })
          ]
        }),
        el('div', {
          attrs: { style: 'display: flex; justify-content: space-between; margin-bottom: 0.75rem;' },
          children: [
            el('span', { text: 'Name', attrs: { style: 'font-size: 13px; color: var(--text-muted);' } }),
            el('span', { text: created.name, attrs: { style: 'font-weight: 600; font-size: 13px;' } })
          ]
        }),
        el('div', {
          attrs: { style: 'display: flex; justify-content: space-between;' },
          children: [
            el('span', { text: 'Email', attrs: { style: 'font-size: 13px; color: var(--text-muted);' } }),
            el('span', { text: created.email, attrs: { style: 'font-size: 13px;' } })
          ]
        })
      ]
    });
    successCard.appendChild(detailsTable);

    // If password was generated, show once with Copy button
    if (generatedPw) {
      const pwBox = el('div', {
        className: 'alert alert-info',
        attrs: { style: 'display: flex; flex-direction: column; gap: 0.5rem; background: var(--bg-card); border: 1px solid var(--border-color); padding: 1rem; border-radius: var(--radius-md);' },
        children: [
          el('div', {
            attrs: { style: 'display: flex; justify-content: space-between; align-items: center;' },
            children: [
              el('span', { text: 'Temporary password', attrs: { style: 'font-size: 12px; font-weight: 600; color: var(--text-muted);' } }),
              el('button', {
                className: 'btn btn-secondary btn-sm',
                text: 'Copy password',
                attrs: { type: 'button' },
                on: {
                  click: async () => {
                    await navigator.clipboard.writeText(generatedPw);
                    showToast('Password copied to clipboard', 'info');
                  }
                }
              })
            ]
          }),
          el('div', {
            text: generatedPw,
            attrs: { style: 'font-family: var(--font-mono); font-weight: 700; font-size: 16px; color: var(--primary); letter-spacing: 0.05em; padding: 6px 10px; background: var(--bg-subtle); border-radius: var(--radius-sm); user-select: all;' }
          }),
          el('p', {
            text: 'Share this password with the customer securely. It will not be shown again.',
            attrs: { style: 'margin: 0; font-size: 12px; color: var(--text-muted);' }
          })
        ]
      });
      successCard.appendChild(pwBox);
    }

    drawerBody.appendChild(successCard);

    // Action buttons: Open an account, Add another customer, Done
    const openAccountBtn = el('button', {
      className: 'btn btn-primary',
      text: 'Open an account',
      attrs: { type: 'button' },
      on: {
        click: () => {
          closeDialog();
          const rolePath = window.location.pathname.startsWith('/admin/') ? 'admin' : 'officer';
          const targetUrl = `/${rolePath}/accounts.html?customer=${encodeURIComponent(created.customer_number || '')}`;
          window.location.href = targetUrl;
        }
      }
    });

    const addAnotherBtn = el('button', {
      className: 'btn btn-secondary',
      text: 'Add another customer',
      attrs: { type: 'button' },
      on: {
        click: () => {
          closeDialog();
          openCustomerFormDrawer({ mode: 'create', onSuccess, triggerEl });
        }
      }
    });

    const doneBtn = el('button', {
      className: 'btn btn-secondary',
      text: 'Done',
      attrs: { type: 'button' },
      on: {
        click: () => closeDialog()
      }
    });

    drawerFooter.appendChild(addAnotherBtn);
    drawerFooter.appendChild(doneBtn);
    drawerFooter.appendChild(openAccountBtn);
  }

  // Close Dialog & Unsaved Changes Guard
  async function attemptClose() {
    if (isSubmitting) return;
    if (hasUnsavedChanges) {
      const confirmDiscard = await confirmDialog({
        title: 'Unsaved Changes',
        content: 'You have unsaved changes. Are you sure you want to discard them?',
        confirmText: 'Discard changes',
        cancelText: 'Keep editing',
        isDanger: true
      });
      if (!confirmDiscard) return;
    }
    closeDialog();
  }

  function closeDialog() {
    inMemoryPassword = '';
    restoreWorkspace();
  }
  const restoreWorkspace = mountWorkspace(dialog,{triggerEl:activeTrigger,dirty:()=>hasUnsavedChanges});
  // Initial focus
  setTimeout(() => nameInput.focus(), 50);
}

/**
 * Open Customer Details Drawer.
 * @param {Object} customer
 * @param {Object} options
 * @param {Function} [options.onEdit] - Callback to switch into edit mode
 * @param {string} [options.userRole='BANK_OFFICER']
 * @param {HTMLElement} [options.triggerEl=null]
 */
export function openCustomerDetailDrawer(customer, { onEdit = null, userRole = 'BANK_OFFICER', triggerEl = null } = {}) {
  const activeTrigger = triggerEl || document.activeElement;

  const dialog = el('section', {
    className: 'record-workspace customer-workspace',
    attrs: {
      'aria-labelledby': 'detail-drawer-title',
      'role': 'region'
    }
  });

  const header = el('div', {
    className: 'drawer-header',
    children: [
      el('div', {
        children: [
          el('h1', { className: 'drawer-title', attrs: { id: 'detail-drawer-title' }, text: customer.name }),
          el('p', { className: 'drawer-subtitle', text: 'Customer profile details and linked banking ledgers' })
        ]
      }),
      el('button', {
        className: 'btn btn-secondary workspace-back',
        text: '‹ Back to customers',
        attrs: { type: 'button', 'aria-label': 'Back to customer list' },
        on: { click: () => closeDialog() }
      })
    ]
  });

  const body = el('div', {
    className: 'drawer-body',
    attrs: { style: 'display: flex; flex-direction: column; gap: 1.25rem;' }
  });

  // Profile Card
  const profileCard = el('div', {
    className: 'profile-card',
    children: [
      el('h3', { className: 'profile-card-title', text: 'Contact & Profile Information' }),
      el('div', {
        className: 'profile-field-row',
        children: [
          el('span', { className: 'profile-field-label', text: 'Customer number' }),
          el('div', {
            attrs: { style: 'display: flex; align-items: center; gap: 0.5rem;' },
            children: [
              el('strong', { text: customer.customer_number || '—', attrs: { style: 'font-family: var(--font-mono);' } }),
              customer.customer_number ? el('button', {
                className: 'btn btn-secondary btn-sm',
                text: 'Copy',
                attrs: { type: 'button', 'aria-label': 'Copy customer number' },
                on: {
                  click: async () => {
                    await navigator.clipboard.writeText(customer.customer_number);
                    showToast('Customer number copied', 'info');
                  }
                }
              }) : null
            ].filter(Boolean)
          })
        ]
      }),
      el('div', {
        className: 'profile-field-row',
        children: [
          el('span', { className: 'profile-field-label', text: 'Full name' }),
          el('span', { className: 'profile-field-value', text: customer.name })
        ]
      }),
      el('div', {
        className: 'profile-field-row',
        children: [
          el('span', { className: 'profile-field-label', text: 'Email address' }),
          el('span', { className: 'profile-field-value', text: customer.email })
        ]
      }),
      el('div', {
        className: 'profile-field-row',
        children: [
          el('span', { className: 'profile-field-label', text: 'Mobile phone' }),
          el('span', { className: 'profile-field-value', text: formatPhoneNumber(customer.phone) })
        ]
      }),
      el('div', {
        className: 'profile-field-row',
        children: [
          el('span', { className: 'profile-field-label', text: 'City' }),
          el('span', { className: 'profile-field-value', text: formatCity(customer.city) })
        ]
      }),
      el('div', {
        className: 'profile-field-row',
        children: [
          el('span', { className: 'profile-field-label', text: 'Address' }),
          el('span', { className: 'profile-field-value', text: customer.address || '—' })
        ]
      }),
      el('div', {
        className: 'profile-field-row',
        children: [
          el('span', { className: 'profile-field-label', text: 'KYC status' }),
          statusChip(customer.kyc_status || 'VERIFIED')
        ]
      }),
      el('div', {
        className: 'profile-field-row',
        children: [
          el('span', { className: 'profile-field-label', text: 'Account status' }),
          statusChip(customer.is_active ? 'ACTIVE' : 'INACTIVE')
        ]
      }),
      el('div', {
        className: 'profile-field-row',
        children: [
          el('span', { className: 'profile-field-label', text: 'Created by' }),
          el('span', { className: 'profile-field-value', text: customer.created_by || 'System' })
        ]
      }),
      el('div', {
        className: 'profile-field-row',
        children: [
          el('span', { className: 'profile-field-label', text: 'Onboarded' }),
          el('span', { className: 'profile-field-value', text: formatFullDateTime(customer.created_at) })
        ]
      })
    ]
  });
  body.appendChild(profileCard);

  // Accounts Section Container
  const accountsSection = el('div', {
    className: 'profile-card',
    children: [
      el('h3', { className: 'profile-card-title', text: 'Linked Bank Accounts' }),
      el('div', { className: 'skeleton', attrs: { style: 'height: 60px; width: 100%;' } })
    ]
  });
  body.appendChild(accountsSection);

  // Drawer Footer
  const closeBtn = el('button', {
    className: 'btn btn-secondary',
    text: 'Close',
    attrs: { type: 'button' },
    on: { click: () => closeDialog() }
  });

  const editBtn = el('button', {
    className: 'btn btn-primary',
    text: 'Edit customer',
    attrs: { type: 'button' },
    on: {
      click: () => {
        closeDialog();
        if (onEdit) onEdit(customer);
      }
    }
  });

  const footer = el('div', {
    className: 'drawer-footer',
    attrs: { style: 'display: flex; justify-content: flex-end; gap: 0.75rem;' },
    children: [closeBtn, editBtn]
  });

  dialog.appendChild(header);
  dialog.appendChild(body);
  dialog.appendChild(footer);

  function closeDialog() { restoreWorkspace(); }
  const restoreWorkspace=mountWorkspace(dialog,{triggerEl:activeTrigger});

  // Fetch accounts asynchronously
  (async () => {
    try {
      const accounts = await customersService.getCustomerAccounts(customer.customer_id);
      clearNode(accountsSection);

      // Usage text: e.g. "Savings: 1 of 3 used"
      const savingsAccounts = accounts.filter(a => String(a.account_type).toUpperCase() === 'SAVINGS');
      const currentAccounts = accounts.filter(a => String(a.account_type).toUpperCase() === 'CURRENT');
      let usageText = '';
      if (savingsAccounts.length > 0) {
        usageText = `Savings: ${savingsAccounts.length} of 3 used`;
      } else if (accounts.length > 0) {
        usageText = `${accounts.length} linked ${accounts.length === 1 ? 'account' : 'accounts'}`;
      }

      const headerDiv = el('div', {
        attrs: { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem;' },
        children: [
          el('h3', { className: 'profile-card-title', attrs: { style: 'margin: 0;' }, text: 'Linked Bank Accounts' }),
          usageText ? el('span', { text: usageText, attrs: { style: 'font-size: 12px; color: var(--text-muted); font-weight: 600;' } }) : null
        ].filter(Boolean)
      });
      accountsSection.appendChild(headerDiv);

      if (!accounts || accounts.length === 0) {
        const emptyState = el('div', {
          attrs: { style: 'text-align: center; padding: 1.5rem 1rem;' },
          children: [
            el('p', { text: 'No accounts yet.', attrs: { style: 'color: var(--text-muted); margin-bottom: 0.75rem; font-size: 13px;' } }),
            el('button', {
              className: 'btn btn-secondary btn-sm',
              text: 'Open account',
              attrs: { type: 'button' },
              on: {
                click: () => {
                  closeDialog();
                  window.location.href = `/officer/accounts.html?search=${encodeURIComponent(customer.customer_number || '')}`;
                }
              }
            })
          ]
        });
        accountsSection.appendChild(emptyState);
      } else {
        const table = el('table', {
          className: 'table',
          attrs: { style: 'font-size: 13px; margin-top: 0.5rem;' },
          children: [
            el('thead', {
              children: [
                el('tr', {
                  children: [
                    el('th', { text: 'Account' }),
                    el('th', { text: 'Type' }),
                    el('th', { text: 'Status' }),
                    el('th', { text: 'Balance', attrs: { style: 'text-align: right;' } })
                  ]
                })
              ]
            }),
            el('tbody', {
              children: accounts.map(a => {
                const accNum = (userRole === 'CUSTOMER')
                  ? `•••• ${String(a.account_number).slice(-4)}`
                  : String(a.account_number);
                return el('tr', {
                  children: [
                    el('td', {
                      children: [
                        el('strong', { text: accNum, attrs: { style: 'font-family: var(--font-mono);' } }),
                        a.nickname ? el('div', { text: a.nickname, attrs: { style: 'font-size: 11px; color: var(--text-muted);' } }) : null
                      ].filter(Boolean)
                    }),
                    el('td', { text: a.account_type || 'SAVINGS' }),
                    el('td', { children: [statusChip(a.status || 'ACTIVE')] }),
                    el('td', { text: formatINR(a.balance || 0), attrs: { style: 'text-align: right; font-weight: 600; font-variant-numeric: tabular-nums;' } })
                  ]
                });
              })
            })
          ]
        });
        accountsSection.appendChild(table);
      }
    } catch {
      clearNode(accountsSection);
      accountsSection.appendChild(el('h3', { className: 'profile-card-title', text: 'Linked Bank Accounts' }));
      accountsSection.appendChild(el('p', { text: 'Unable to load linked accounts.', attrs: { style: 'color: var(--danger-text); font-size: 13px;' } }));
    }
  })();
}
