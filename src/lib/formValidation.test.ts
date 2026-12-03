import { describe, expect, it } from 'vitest';
import {
  validateEmail,
  validateNumericRange,
  validatePastDate,
  validateUrl,
  validateWhatsAppPhone,
} from './formValidation';

describe('site-wide formValidation helpers', () => {
  it('validates WhatsApp phone numbers with and without +234', () => {
    expect(validateWhatsAppPhone('+234 813 764 0768')).toEqual({
      valid: true,
      normalized: '2348137640768',
      formatted: '+2348137640768',
      error: null,
    });
    expect(validateWhatsAppPhone('08137640768')).toEqual({
      valid: true,
      normalized: '2348137640768',
      formatted: '+2348137640768',
      error: null,
    });
    expect(validateWhatsAppPhone('8137640768')).toEqual({
      valid: true,
      normalized: '2348137640768',
      formatted: '+2348137640768',
      error: null,
    });
    expect(validateWhatsAppPhone('+23408137640768')).toEqual({
      valid: true,
      normalized: '2348137640768',
      formatted: '+2348137640768',
      error: null,
    });

    expect(validateWhatsAppPhone('abc12345').valid).toBe(false);
    expect(validateWhatsAppPhone('+23481376').valid).toBe(false);
    expect(validateWhatsAppPhone('', { required: true }).valid).toBe(false);
    expect(validateWhatsAppPhone('', { required: false }).valid).toBe(true);
  });

  it('validates URLs, emails, dates, and numeric ranges', () => {
    expect(validateUrl('https://instagram.com/muvidb')).toBeNull();
    expect(validateUrl('instagram.com/muvidb')).not.toBeNull();

    expect(validateEmail('actor@muvidb.com', { required: true })).toBeNull();
    expect(validateEmail('bad-email', { required: true })).not.toBeNull();

    expect(validatePastDate('1995-05-10')).toBeNull();
    expect(validatePastDate('2099-01-01')).not.toBeNull();

    expect(validateNumericRange(20, 35, { label: 'Playing age', minAllowed: 1, maxAllowed: 100 })).toBeNull();
    expect(validateNumericRange(40, 25, { label: 'Playing age', minAllowed: 1, maxAllowed: 100 })).not.toBeNull();
  });
});
