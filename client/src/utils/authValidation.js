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

export const isAdultDob = (dobStr) => {
  if (!dobStr) return false;
  const birth = new Date(dobStr);
  if (Number.isNaN(birth.getTime())) return false;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age -= 1;
  return age >= 18;
};

export const ONBOARDING_OPTIONS = {
  genders: ['Male', 'Female', 'Other'],
  maritalStatuses: ['Single', 'Married', 'Other'],
  occupations: [
    'Salaried (Private)',
    'Salaried (Government)',
    'Business Owner',
    'Self-Employed / Professional',
    'Student',
    'Homemaker',
    'Retired'
  ],
  annualIncomes: [
    'Below ₹1 Lakh',
    '₹1L – ₹5L',
    '₹5L – ₹10L',
    '₹10L – ₹25L',
    '₹25L – ₹1 Cr',
    'Above ₹1 Cr'
  ],
  tradingExperiences: [
    'Beginner (< 1 yr)',
    '1 – 3 Years',
    '3 – 5 Years',
    '5+ Years'
  ],
  investorTypes: [
    'Long-Term Investor',
    'SIP / Mutual Fund Investor',
    'Swing Trader',
    'Active Intraday Trader',
    'F&O / Derivatives Trader'
  ],
  riskAppetites: ['Conservative', 'Moderate', 'Aggressive'],
  investmentGoals: [
    'Wealth Creation',
    'Regular Income',
    'Tax Saving (ELSS)',
    'Retirement Planning',
    'Short-Term Trading'
  ],
  nomineeRelations: ['Spouse', 'Father', 'Mother', 'Son', 'Daughter', 'Brother', 'Sister', 'Other']
};

export const validateOnboardingStep = (step, data) => {
  if (step === 1) {
    if (!String(data.firstname || '').trim() || !String(data.lastname || '').trim()) {
      return 'First name and last name are required.';
    }
    if (!isValidEmail(data.email)) {
      return 'Please enter a valid email address (temporary/disposable emails are not allowed).';
    }
    if (!normalizeIndianMobile(data.mobile_number)) {
      return 'Please enter a valid 10-digit Indian mobile number (starting with 6-9).';
    }
    const password = String(data.enter_password || '');
    if (password.length < 6) return 'Password must be at least 6 characters long.';
    if (password !== String(data.confirm_password || '')) return 'Passwords do not match.';
    return null;
  }

  if (step === 2) {
    if (!isValidPan(data.pan_number)) {
      return 'Please enter a valid 10-character PAN (e.g. ABCDE1234F).';
    }
    if (!String(data.dob || '').trim()) return 'Date of birth is required.';
    if (!isAdultDob(data.dob)) return 'You must be at least 18 years old to open a trading account.';
    if (!String(data.gender || '').trim()) return 'Please select your gender.';
    if (!String(data.maritalStatus || '').trim()) return 'Please select your marital status.';
    if (!String(data.address || '').trim()) return 'Residential address is required.';
    if (!String(data.city || '').trim()) return 'City is required.';
    if (!/^\d{6}$/.test(String(data.pincode || '').trim())) {
      return 'Please enter a valid 6-digit Indian pincode.';
    }
    return null;
  }

  if (step === 3) {
    if (!String(data.occupation || '').trim()) return 'Please select your occupation.';
    if (!String(data.annualIncome || '').trim()) return 'Please select your annual income / salary range.';
    if (!String(data.tradingExperience || '').trim()) return 'Please select your investing experience.';
    if (!String(data.investorType || '').trim()) return 'Please select your investor type.';
    if (!String(data.riskAppetite || '').trim()) return 'Please select your risk appetite.';
    if (!String(data.investmentGoal || '').trim()) return 'Please select your primary investment goal.';
    return null;
  }

  if (step === 4) {
    if (data.addNominee) {
      if (!String(data.nomineeName || '').trim()) return 'Please enter the nominee full name (or choose Skip for now).';
      if (!String(data.nomineeRelation || '').trim()) return 'Please select your relationship with the nominee.';
    }
    if (!data.indianTaxResident) {
      return 'Please confirm your Indian tax residency declaration to proceed.';
    }
    if (!data.kraConsent) {
      return 'Please accept the KYC / KRA declaration and terms to proceed.';
    }
    return null;
  }

  return null;
};
