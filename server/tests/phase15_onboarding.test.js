process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'phase15_onboarding_test_secret';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const app = require('../server');
const { clearOtpStoreForTests } = require('../utils/otpStore');

const ROOT = path.resolve(__dirname, '../..');

function startServer() {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

async function reqJson(base, urlPath, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${base}${urlPath}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  return { status: res.status, json: await res.json() };
}

test('Onboarding schema, Groww wizard component, and auth wiring exist', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'server/db/migrations/001_extended_schema.sql'), 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS user_investor_profiles/);

  assert.equal(fs.existsSync(path.join(ROOT, 'client/src/components/auth/GrowwOnboardingWizard.jsx')), true);
  for (const file of [
    'client/src/components/auth/LoginView.jsx',
    'client/src/components/auth/AuthModal.jsx'
  ]) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.match(src, /GrowwOnboardingWizard/, `${file} should render GrowwOnboardingWizard`);
  }
});

test('Signup accepts Groww investorProfile, rejects underage DOB and invalid pincode, and persists via /api/user/profile', async () => {
  clearOtpStoreForTests();
  const { server, port } = await startServer();
  const base = `http://127.0.0.1:${port}`;
  const email = `groww.user.${Date.now()}@gmail.com`;
  const mobile = '9825012345';
  const pan = 'ABCDE1234F';

  try {
    // 1. Send OTP
    const otpRes = await reqJson(base, '/api/auth/send-otp', {
      method: 'POST',
      body: {
        purpose: 'SIGNUP',
        firstname: 'Sneh',
        lastname: 'Patel',
        email,
        mobile_number: mobile,
        pan_number: pan,
        address: 'SG Highway, Ahmedabad',
        password: 'Password123',
        confirm_password: 'Password123'
      }
    });
    assert.equal(otpRes.status, 200, otpRes.json.message);
    const otp = otpRes.json.demoOtp;
    assert.match(String(otp), /^\d{6}$/);

    // 2. Reject invalid pincode
    const badPin = await reqJson(base, '/api/auth/signup', {
      method: 'POST',
      body: {
        firstname: 'Sneh',
        lastname: 'Patel',
        email,
        mobile_number: mobile,
        pan_number: pan,
        address: 'SG Highway, Ahmedabad',
        password: 'Password123',
        confirm_password: 'Password123',
        otp,
        investorProfile: { pincode: '123' }
      }
    });
    assert.equal(badPin.status, 400);

    // 3. Reject underage DOB (does not consume OTP)
    const badDob = await reqJson(base, '/api/auth/signup', {
      method: 'POST',
      body: {
        firstname: 'Sneh',
        lastname: 'Patel',
        email,
        mobile_number: mobile,
        pan_number: pan,
        address: 'SG Highway, Ahmedabad',
        password: 'Password123',
        confirm_password: 'Password123',
        otp,
        investorProfile: { dob: '2015-05-01', pincode: '380015' }
      }
    });
    assert.equal(badDob.status, 400);

    // 4. Valid signup with full Groww-style profile
    const signupRes = await reqJson(base, '/api/auth/signup', {
      method: 'POST',
      body: {
        firstname: 'Sneh',
        lastname: 'Patel',
        email,
        mobile_number: mobile,
        pan_number: pan,
        address: 'SG Highway, Ahmedabad',
        password: 'Password123',
        confirm_password: 'Password123',
        otp,
        investorProfile: {
          dob: '1998-06-15',
          gender: 'Male',
          maritalStatus: 'Single',
          city: 'Ahmedabad',
          pincode: '380015',
          occupation: 'Salaried (Private)',
          annualIncome: '₹5L – ₹10L',
          tradingExperience: '1 – 3 Years',
          investorType: 'Long-Term Investor',
          riskAppetite: 'Moderate',
          investmentGoal: 'Wealth Creation',
          nomineeName: 'Kiran Patel',
          nomineeRelation: 'Father',
          isPep: false,
          indianTaxResident: true,
          kraConsent: true
        }
      }
    });
    assert.equal(signupRes.status, 200, signupRes.json.message);
    assert.equal(signupRes.json.user.investorProfile.annualIncome, '₹5L – ₹10L');
    assert.equal(signupRes.json.user.investorProfile.investorType, 'Long-Term Investor');
    assert.equal(signupRes.json.user.investorProfile.onboardingCompleted, true);

    const token = signupRes.json.token;

    // 5. Read via /api/user/profile
    const getProf = await reqJson(base, '/api/user/profile', { token });
    assert.equal(getProf.status, 200);
    assert.equal(getProf.json.investorProfile.occupation, 'Salaried (Private)');

    // 6. Update via PUT /api/user/profile
    const updProf = await reqJson(base, '/api/user/profile', {
      method: 'PUT',
      token,
      body: { annualIncome: '₹10L – ₹25L', riskAppetite: 'Aggressive' }
    });
    assert.equal(updProf.status, 200);
    assert.equal(updProf.json.investorProfile.annualIncome, '₹10L – ₹25L');
    assert.equal(updProf.json.investorProfile.riskAppetite, 'Aggressive');
  } finally {
    server.close();
    clearOtpStoreForTests();
  }
});
