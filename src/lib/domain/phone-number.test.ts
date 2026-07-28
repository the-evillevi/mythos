import { describe, expect, it } from 'vitest';

import { isValidPhoneNumber, normalizePhoneDigits } from './phone-number';

describe('isValidPhoneNumber', () => {
  it('accepts national and E.164 lengths', () => {
    expect(isValidPhoneNumber('5511223344')).toBe(true);
    expect(isValidPhoneNumber('+52 55 1122 3344')).toBe(true);
  });

  it('rejects anything shorter than a national number', () => {
    expect(isValidPhoneNumber('551122')).toBe(false);
    expect(isValidPhoneNumber('')).toBe(false);
  });
});

describe('normalizePhoneDigits', () => {
  it('collapses formatting to bare digits', () => {
    expect(normalizePhoneDigits('55 1122 3344')).toBe('5511223344');
    expect(normalizePhoneDigits('(55) 1122-3344')).toBe('5511223344');
  });

  it('reduces a country-coded number to the same national digits', () => {
    // The pair that used to make a member unfindable.
    expect(normalizePhoneDigits('+52 55 1122 3344')).toBe(normalizePhoneDigits('5511223344'));
  });

  it('leaves partial searches untouched', () => {
    expect(normalizePhoneDigits('1122')).toBe('1122');
    expect(normalizePhoneDigits('')).toBe('');
  });

  it('ignores non-digit noise', () => {
    expect(normalizePhoneDigits('tel: 55-1122-3344 (casa)')).toBe('5511223344');
  });
});
