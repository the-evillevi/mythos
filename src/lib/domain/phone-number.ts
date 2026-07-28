// Mexican national numbers are uniformly 10 digits; 15 is the E.164 maximum.
const minPhoneDigits = 10;
const maxPhoneDigits = 15;

export function isValidPhoneNumber(value: string) {
  const digitCount = value.replace(/\D/g, '').length;

  return digitCount >= minPhoneDigits && digitCount <= maxPhoneDigits;
}

// Stored numbers mix formats: '+52 55 1122 3344' and '5511223344' are the same
// person, so comparisons run on the national part. Shorter values (partial
// searches) pass through untouched. Two foreign numbers sharing their last ten
// digits would collide, which is acceptable while the catalogue is Mexican.
export function normalizePhoneDigits(value: string) {
  return value.replace(/\D/g, '').slice(-minPhoneDigits);
}
