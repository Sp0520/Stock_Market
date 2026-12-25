import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FNO_UNDERLYINGS,
  getFallbackSpot,
  buildFallbackOptionChain,
  calculateFallbackFnoCharges
} from '../src/utils/fnoFallback.js';
import { exportRowsToCsv } from '../src/utils/exportCsv.js';
import { isNetworkError, handleApiResponse } from '../src/services/api/core.js';
import { TRADE_JOURNAL_TAGS, saveTradeJournalEntry } from '../src/utils/tradeJournal.js';

test('getFallbackSpot resolves known stocks, strips exchange suffix, and falls back cleanly', () => {
  const rel = getFallbackSpot('RELIANCE');
  const relNs = getFallbackSpot('RELIANCE.NS');
  assert.ok(rel > 0);
  assert.equal(rel, relNs);

  const nifty = getFallbackSpot('NIFTY 50');
  assert.ok(nifty > 1000);

  assert.equal(getFallbackSpot('NONEXISTENT_TICKER_XYZ'), 250);
});

test('buildFallbackOptionChain produces valid ATM strike, Greeks, PCR, and futures', () => {
  const chainData = buildFallbackOptionChain('NIFTY 50');
  assert.equal(chainData.symbol, 'NIFTY 50');
  assert.equal(chainData.type, 'INDEX');
  assert.ok(chainData.chain.length >= 15);
  assert.ok(chainData.expiries.length === 4);
  assert.ok(chainData.futures.length === 3);
  assert.ok(chainData.pcr > 0);

  const atmRow = chainData.chain.find((r) => r.isAtm);
  assert.ok(atmRow, 'Expected an ATM strike row');
  assert.ok(atmRow.ce.ltp > 0 && atmRow.pe.ltp > 0);
  assert.ok(atmRow.ce.delta > 0 && atmRow.ce.delta < 1);
  assert.ok(atmRow.pe.delta < 0 && atmRow.pe.delta > -1);
  assert.ok(atmRow.ce.gamma > 0 && atmRow.ce.vega > 0);

  // Unknown stock should fall back to dynamic lot size & step
  const custom = buildFallbackOptionChain('UNKNOWNCO.NS', '', { price: 1200, name: 'Unknown Co' });
  assert.equal(custom.type, 'STOCK');
  assert.equal(custom.spotPrice, 1200);
  assert.ok(custom.lotSize >= 10 && custom.step > 0);
});

test('calculateFallbackFnoCharges accurately computes Indian F&O statutory charges', () => {
  const optBuy = calculateFallbackFnoCharges({
    instrumentType: 'OPT',
    side: 'BUY',
    lots: 2,
    lotSize: 75,
    price: 100
  });
  assert.equal(optBuy.qty, 150);
  assert.equal(optBuy.turnover, 15000);
  assert.equal(optBuy.brokerage, 20);
  assert.equal(optBuy.stt, 0, 'No STT on option BUY');
  assert.ok(optBuy.stampDuty > 0, 'Stamp duty applies on BUY');
  assert.ok(optBuy.gst > 0);
  assert.equal(optBuy.marginRequired, 15000);

  const optSell = calculateFallbackFnoCharges({
    instrumentType: 'OPT',
    side: 'SELL',
    lots: 1,
    lotSize: 75,
    price: 100
  });
  assert.ok(optSell.stt > 0, 'STT applies on option SELL');
  assert.equal(optSell.stampDuty, 0, 'No stamp duty on SELL');
  assert.ok(optSell.marginRequired > optSell.turnover, 'Option writing requires higher margin');

  const futBuy = calculateFallbackFnoCharges({
    instrumentType: 'FUT',
    side: 'BUY',
    lots: 1,
    lotSize: 75,
    price: 2000
  });
  assert.equal(futBuy.marginRequired, 27000, 'Futures BUY margin is 18% of turnover');
  assert.ok(FNO_UNDERLYINGS.length >= 10);
});

test('exportRowsToCsv returns false for empty or invalid rows', () => {
  assert.equal(exportRowsToCsv('report', [], []), false);
  assert.equal(exportRowsToCsv('report', [], null), false);
});

test('isNetworkError distinguishes network failures from API errors', () => {
  assert.equal(isNetworkError(new TypeError('Failed to fetch')), true);
  assert.equal(isNetworkError(new Error('NetworkError when attempting to fetch resource.')), true);
  assert.equal(isNetworkError(new Error('Invalid OTP')), false);
});

test('handleApiResponse parses JSON success and throws structured errors', async () => {
  const okRes = new Response(JSON.stringify({ success: true, data: [1, 2, 3] }), {
    status: 200,
    headers: { 'content-type': 'application/json' }
  });
  const okJson = await handleApiResponse(okRes);
  assert.deepEqual(okJson, { success: true, data: [1, 2, 3] });

  const errRes = new Response(JSON.stringify({ success: false, message: 'Bad request' }), {
    status: 400,
    headers: { 'content-type': 'application/json' }
  });
  await assert.rejects(
    () => handleApiResponse(errRes),
    (err) => /Bad request/.test(err.message)
  );
});

test('saveTradeJournalEntry persists, trims, and clears order notes cleanly', () => {
  assert.ok(TRADE_JOURNAL_TAGS.includes('Swing'));
  const added = saveTradeJournalEntry('ORD_101', { tag: 'Breakout', note: '  Clean volume breakout  ' }, {});
  assert.equal(added.ORD_101.tag, 'Breakout');
  assert.equal(added.ORD_101.note, 'Clean volume breakout');

  const cleared = saveTradeJournalEntry('ORD_101', { tag: '', note: '   ' }, added);
  assert.equal(cleared.ORD_101, undefined);
});
