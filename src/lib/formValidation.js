/**
 * Shared client-side form validation helpers for MuviDB forms
 * (Profiles, WhatsApp opt-ins, Casting Alerts, and Marketplace Opportunities).
 */

/**
 * Validates and normalizes WhatsApp phone numbers (Nigerian local/E.164 & international).
 * Accepts "+2348012345678", "08012345678", "8012345678", "+234 0801...", or "+14155552671".
 */
export function validateWhatsAppPhone(raw, { required = false, label = 'WhatsApp phone number' } = {}) {
  const input = String(raw ?? '').trim();
  if (!input) {
    if (required) {
      return { valid: false, normalized: '', formatted: '', error: `Please enter your ${label.toLowerCase()}.` };
    }
    return { valid: true, normalized: '', formatted: '', error: null };
  }

  if (/[a-zA-Z]/.test(input)) {
    return { valid: false, normalized: '', formatted: '', error: `${label} must contain digits only (plus optional leading +).` };
  }

  let digits = input.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) {
    digits = digits.slice(1);
  } else if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }

  if (/\+/.test(digits)) {
    return { valid: false, normalized: '', formatted: '', error: 'Only one leading + is allowed at the start of the phone number.' };
  }

  // Handle common Nigerian trunk-zero and 10-digit mobile inputs
  if (digits.startsWith('2340') && digits.length === 14) {
    digits = '234' + digits.slice(4);
  } else if (digits.startsWith('0') && digits.length === 11) {
    digits = '234' + digits.slice(1);
  } else if (/^[789][01]\d{8}$/.test(digits)) {
    digits = '234' + digits;
  }

  if (!/^[1-9]\d{9,14}$/.test(digits)) {
    return {
      valid: false,
      normalized: '',
      formatted: '',
      error: 'Enter a valid WhatsApp number with country code (e.g. +234 801 234 5678 or 08012345678).',
    };
  }

  if (digits.startsWith('234') && digits.length !== 13) {
    return {
      valid: false,
      normalized: '',
      formatted: '',
      error: 'Nigerian WhatsApp numbers must have 10 digits after +234 (e.g. +234 801 234 5678 or 08012345678).',
    };
  }

  return {
    valid: true,
    normalized: digits,
    formatted: `+${digits}`,
    error: null,
  };
}

export function validateUrl(raw, { label = 'Link', required = false } = {}) {
  const input = String(raw ?? '').trim();
  if (!input) {
    return required ? `${label} is required.` : null;
  }
  try {
    const parsed = new URL(input);
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname.includes('.')) {
      return `${label} must be a valid http(s) URL (e.g. https://...).`;
    }
    return null;
  } catch {
    return `${label} must be a valid URL starting with https:// or http://.`;
  }
}

export function validateEmail(raw, { label = 'Email address', required = false } = {}) {
  const input = String(raw ?? '').trim();
  if (!input) {
    return required ? `${label} is required.` : null;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input)) {
    return `Please enter a valid ${label.toLowerCase()}.`;
  }
  return null;
}

export function validatePastDate(raw, { label = 'Date' } = {}) {
  const input = String(raw ?? '').trim();
  if (!input) return null;
  const ms = Date.parse(input);
  if (!Number.isFinite(ms)) return `${label} is not a valid date.`;
  if (ms > Date.now()) return `${label} cannot be in the future.`;
  return null;
}

export function validateNumericRange(minRaw, maxRaw, { label = 'Range', minAllowed = 0, maxAllowed = Number.MAX_SAFE_INTEGER } = {}) {
  const hasMin = minRaw !== '' && minRaw !== null && minRaw !== undefined;
  const hasMax = maxRaw !== '' && maxRaw !== null && maxRaw !== undefined;
  const minVal = hasMin ? Number(minRaw) : null;
  const maxVal = hasMax ? Number(maxRaw) : null;

  if (hasMin && (!Number.isFinite(minVal) || minVal < minAllowed || minVal > maxAllowed)) {
    return `${label} minimum must be between ${minAllowed} and ${maxAllowed}.`;
  }
  if (hasMax && (!Number.isFinite(maxVal) || maxVal < minAllowed || maxVal > maxAllowed)) {
    return `${label} maximum must be between ${minAllowed} and ${maxAllowed}.`;
  }
  if (minVal !== null && maxVal !== null && minVal > maxVal) {
    return `${label} minimum cannot be greater than maximum.`;
  }
  return null;
}
