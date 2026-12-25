process.env.NODE_ENV = 'test';
process.env.DB_DISABLED = process.env.DB_DISABLED || 'true';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const app = require('../server');
const { JWT_SECRET, ADMIN_EMAIL } = require('../config/env');

const startServer = () =>
  new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });

const requestJson = (baseUrl, path, { method = 'GET', headers = {}, body } = {}) =>
  new Promise((resolve, reject) => {
    const payload = body !== undefined ? JSON.stringify(body) : null;
    const req = http.request(
      `${baseUrl}${path}`,
      {
        method,
        headers: {
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...headers
        }
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, json: JSON.parse(data) });
          } catch {
            resolve({ status: res.statusCode, text: data });
          }
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });

test('bank routes support link, list, validation, and delete without crashing', async () => {
  const { server, baseUrl } = await startServer();
  try {
    const userToken = jwt.sign(
      { id: 9091, email: 'banktest@example.com', role: 'user' },
      JWT_SECRET,
      { expiresIn: '1h' }
    );
    const auth = { Authorization: `Bearer ${userToken}` };

    const badIfsc = await requestJson(baseUrl, '/api/bank/accounts', {
      method: 'POST',
      headers: auth,
      body: { accountHolder: 'Test User', bankName: 'HDFC Bank', accountNumber: '123456789012', ifsc: 'BAD' }
    });
    assert.equal(badIfsc.status, 400);

    const added = await requestJson(baseUrl, '/api/bank/accounts', {
      method: 'POST',
      headers: auth,
      body: { accountHolder: 'Test User', bankName: 'HDFC Bank', accountNumber: '123456789012', ifsc: 'HDFC0000240' }
    });
    assert.equal(added.status, 200);
    assert.equal(added.json.success, true);
    assert.equal(added.json.account.maskedAccount, 'XXXX-XXXX-9012');

    const listed = await requestJson(baseUrl, '/api/bank/accounts', { headers: auth });
    assert.equal(listed.status, 200);
    assert.ok(listed.json.accounts.some((b) => b.id === added.json.account.id));

    const deleted = await requestJson(baseUrl, `/api/bank/accounts/${added.json.account.id}`, {
      method: 'DELETE',
      headers: auth
    });
    assert.equal(deleted.status, 200);
    assert.equal(deleted.json.accounts.some((b) => b.id === added.json.account.id), false);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('extracted admin router enforces requireAdmin and serves stats', async () => {
  const { server, baseUrl } = await startServer();
  try {
    const userToken = jwt.sign({ id: 9092, email: 'user@example.com', role: 'user' }, JWT_SECRET, { expiresIn: '1h' });
    const denied = await requestJson(baseUrl, '/api/admin/stats', {
      headers: { Authorization: `Bearer ${userToken}` }
    });
    assert.equal(denied.status, 403);

    const adminToken = jwt.sign({ id: 'admin-root', email: ADMIN_EMAIL, role: 'admin' }, JWT_SECRET, { expiresIn: '1h' });
    const stats = await requestJson(baseUrl, '/api/admin/stats', {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(stats.status, 200);
    assert.equal(stats.json.success, true);
    assert.equal(stats.json.stats.systemHealth, '100% OPERATIONAL');
  } finally {
    await new Promise((r) => server.close(r));
  }
});
