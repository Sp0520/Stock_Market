const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  'guerrillamail.com',
  '10minutemail.com',
  'yopmail.com',
  'trashmail.com',
  'fakeinbox.com',
  'throwawaymail.com',
]);

export const isValidEmail = (raw) => {
  const email = String(raw || '').trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) return false;
  const domain = email.split('@')[1];
  return Boolean(domain && !DISPOSABLE_DOMAINS.has(domain));
};

export const normalizeIndianMobile = (raw) => {
  let digits = String(raw || '').replace(/[\s\-()+]/g, '');
  if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  if (/^(\d)\1{9}$/.test(digits)) return null;
  return digits;
};

export const isValidPan = (raw) => PAN_REGEX.test(String(raw || '').trim().toUpperCase());

export const validateLoginInput = (identifier, password) => {
  const trimmed = String(identifier || '').trim();
  if (!trimmed) return 'Please enter a valid email address or 10-digit mobile number.';
  if (trimmed.includes('@')) {
    if (!isValidEmail(trimmed)) {
      return 'Please enter a valid email address (temporary/disposable emails are not allowed).';
    }
  } else if (!normalizeIndianMobile(trimmed)) {
    return 'Please enter a valid 10-digit Indian mobile number (starting with 6-9).';
  }
  if (!password) return 'Password is required.';
  return null;
};

export const validateSignupInput = (data) => {
  const firstname = String(data.firstname || '').trim();
  const lastname = String(data.lastname || '').trim();
  const address = String(data.address || '').trim();
  const email = String(data.email || '').trim().toLowerCase();
  const mobile = normalizeIndianMobile(data.mobile_number);
  const pan = String(data.pan_number || '').trim().toUpperCase();
  const password = String(data.enter_password || '');
  const confirm = String(data.confirm_password || '');

  if (!firstname || !lastname) return 'First name and last name are required.';
  if (!isValidEmail(email)) {
    return 'Please enter a valid email address (temporary/disposable emails are not allowed).';
  }
  if (!mobile) {
    return 'Please enter a valid 10-digit Indian mobile number (starting with 6-9).';
  }
  if (!isValidPan(pan)) {
    return 'Please enter a valid 10-character PAN (e.g. ABCDE1234F).';
  }
  if (!address) return 'Residential address is required.';
  if (password.length < 6) return 'Password must be at least 6 characters long.';
  if (password !== confirm) return 'Passwords do not match.';
  return null;
};
