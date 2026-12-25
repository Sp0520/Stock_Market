process.env.NODE_ENV = 'test';
process.env.DB_DISABLED = process.env.DB_DISABLED || 'true';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dataRepo = require('../services/dataRepo');

function walkJsx(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkJsx(full));
    else if (/\.jsx$/.test(entry.name)) out.push(full);
  }
  return out;
}

test('No component uses native blocking alert() or window.confirm()', () => {
  const root = path.join(__dirname, '../../client/src/components');
  const violations = [];
  for (const file of walkJsx(root)) {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (/\b(alert|window\.confirm)\(/.test(line)) {
        violations.push(`${path.relative(root, file)}:${idx + 1}: ${line.trim()}`);
      }
    });
  }
  assert.deepEqual(violations, []);
});

test('TradingTerminalView declares selectedSymbol and stockDetails before liveLtp', () => {
  const file = path.join(
    __dirname,
    '../../client/src/components/dashboard/TradingTerminalView.jsx'
  );
  const src = fs.readFileSync(file, 'utf8');
  const symIdx = src.indexOf('const [selectedSymbol, setSelectedSymbol]');
  const detIdx = src.indexOf('const [stockDetails, setStockDetails]');
  const ltpIdx = src.indexOf('const liveLtp =');

  assert.ok(symIdx > 0 && detIdx > 0 && ltpIdx > 0);
  assert.ok(symIdx < ltpIdx, 'selectedSymbol must be declared before liveLtp (TDZ guard)');
  assert.ok(detIdx < ltpIdx, 'stockDetails must be declared before liveLtp (TDZ guard)');
});

test('Extended dataRepo helpers exist and fall back cleanly when DB is offline', async () => {
  assert.equal(typeof dataRepo.upsertSipPlanDb, 'function');
  assert.equal(typeof dataRepo.listSipPlansDb, 'function');
  assert.equal(typeof dataRepo.persistIpoApplicationDb, 'function');
  assert.equal(typeof dataRepo.persistBankAccountDb, 'function');
  assert.equal(typeof dataRepo.persistMutualFundHoldingDb, 'function');
  assert.equal(typeof dataRepo.persistFnoPositionDb, 'function');

  const res = await dataRepo.listSipPlansDb(99999, [{ sipCode: 'SBX-1' }]);
  assert.ok(['MYSQL', 'MEMORY'].includes(res.source));
  assert.ok(Array.isArray(res.data));
});
