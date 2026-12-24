process.env.NODE_ENV = 'test';

const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  upsertPriceAlertDb,
  deletePriceAlertDb,
  listPriceAlertsFromDb,
  upsertWatchlistGroupDb,
  deleteWatchlistGroupDb,
  listWatchlistGroupsFromDb
} = require('../services/alertsWatchlistsRepo');
const { hydrateAlertsFromDb } = require('../services/alertService');

test('002_alerts_and_watchlists.sql migration creates price_alerts and user_watchlist_groups tables', () => {
  const migPath = path.join(__dirname, '../db/migrations/002_alerts_and_watchlists.sql');
  assert.ok(fs.existsSync(migPath));
  const sql = fs.readFileSync(migPath, 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS price_alerts/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS user_watchlist_groups/i);
});

test('alertsWatchlistsRepo falls back cleanly when DB is disabled', async () => {
  assert.equal(await upsertPriceAlertDb({ id: 'ALR_1', userId: 'u1', symbol: 'TCS', condition: 'ABOVE', targetPrice: 4000 }), false);
  assert.equal(await deletePriceAlertDb('u1', 'ALR_1'), false);
  assert.deepEqual(await listPriceAlertsFromDb('u1'), []);

  assert.equal(await upsertWatchlistGroupDb('u1', { id: 'wl_1', name: 'Test', symbols: ['INFY'] }), false);
  assert.equal(await deleteWatchlistGroupDb('u1', 'wl_1'), false);
  assert.deepEqual(await listWatchlistGroupsFromDb('u1'), []);

  assert.equal(await hydrateAlertsFromDb(), 0);
});
