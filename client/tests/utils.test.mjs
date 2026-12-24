import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeSMA,
  computeEMA,
  computeRSI,
  computeBollingerBands,
  computeMACD
} from '../src/utils/indicators.js';
import { formatINR, formatIndianNumber, formatPercent } from '../src/utils/formatters.js';
import {
  isValidEmail,
  normalizeIndianMobile,
  isValidPan,
  validateOnboardingStep
} from '../src/utils/authValidation.js';

test('formatINR formats Indian lakh/crore grouping and compact units accurately', () => {
  assert.equal(formatINR(123456.78), '₹1,23,456.78');
  assert.equal(formatINR(-5000), '₹-5,000.00');
  assert.equal(formatINR(15000000, { compact: true }), '₹1.50 Cr');
  assert.equal(formatINR(250000, { compact: true }), '₹2.50 Lakh');
  assert.equal(formatIndianNumber(100000), '1,00,000.00');
  assert.equal(formatPercent(3.456), '+3.46%');
  assert.equal(formatPercent(-1.2), '-1.20%');
});

test('technical indicators return index-aligned series', () => {
  const closes = Array.from({ length: 40 }, (_, i) => 100 + i * 2);
  const sma = computeSMA(closes, 5);
  assert.equal(sma.length, 40);
  assert.equal(sma[3], null);
  assert.equal(sma[4], 104);

  const ema = computeEMA(closes, 5);
  assert.equal(ema[3], null);
  assert.ok(ema[39] > sma[34]);

  const rsi = computeRSI(closes, 14);
  assert.equal(rsi[14], 100);

  const bb = computeBollingerBands(closes, 10, 2);
  assert.ok(bb.upper[39] > bb.middle[39] && bb.middle[39] > bb.lower[39]);

  const macd = computeMACD(closes, 12, 26, 9);
  assert.equal(macd.macd.length, 40);
  assert.ok(macd.macd[39] > 0);
});

test('auth validation helpers reject disposable emails, invalid mobiles, and bad PANs', () => {
  assert.equal(isValidEmail('investor@gmail.com'), true);
  assert.equal(isValidEmail('spam@mailinator.com'), false);
  assert.equal(normalizeIndianMobile('+91 98765-43210'), '9876543210');
  assert.equal(normalizeIndianMobile('9999999999'), null);
  assert.equal(isValidPan('ABCDE1234F'), true);
  assert.equal(isValidPan('INVALID123'), false);

  assert.equal(
    validateOnboardingStep(2, {
      pan_number: 'ABCDE1234F',
      dob: '2015-01-01',
      gender: 'Male',
      maritalStatus: 'Single',
      address: 'MG Road',
      city: 'Mumbai',
      pincode: '400001'
    }),
    'You must be at least 18 years old to open a trading account.'
  );
});
