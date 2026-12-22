/**
 * @file validators.js
 * @description Client-side input validation utilities.
 * Enforces BankCore password security policy (min 8 chars, uppercase, lowercase, digit, special character).
 */

export const PASSWORD_RULES = [
  { id: 'rule-len', label: 'At least 8 characters', test: (pw) => pw.length >= 8 },
  { id: 'rule-upper', label: 'One uppercase letter (A-Z)', test: (pw) => /[A-Z]/.test(pw) },
  { id: 'rule-lower', label: 'One lowercase letter (a-z)', test: (pw) => /[a-z]/.test(pw) },
  { id: 'rule-digit', label: 'One numeric digit (0-9)', test: (pw) => /\d/.test(pw) },
  { id: 'rule-special', label: 'One special character (!@#$%^&*)', test: (pw) => /[!@#$%^&*(),.?":{}|<>]/.test(pw) }
];

/**
 * Evaluate password strength against all rules.
 * @param {string} password
 * @returns {{ score: number, valid: boolean, ruleResults: Record<string, boolean> }}
 */
export function checkPasswordStrength(password) {
  const pw = password || '';
  let score = 0;
  const ruleResults = {};

  for (const rule of PASSWORD_RULES) {
    const passed = rule.test(pw);
    ruleResults[rule.id] = passed;
    if (passed) score++;
  }

  return {
    score,
    valid: score === PASSWORD_RULES.length,
    ruleResults
  };
}

/**
 * Validate standard email syntax.
 * @param {string} email
 * @returns {boolean}
 */
export function validateEmail(email) {
  if (!email) return false;
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(email.trim());
}
