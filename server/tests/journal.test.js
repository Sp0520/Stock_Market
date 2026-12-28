process.env.NODE_ENV = 'test';
process.env.DB_DISABLED = process.env.DB_DISABLED || 'true';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const app = require('../server');
const { JWT_SECRET } = require('../config/env');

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
        res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(data) }));
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });

test('trade journal routes require auth and support upsert, list, and clear', async () => {
  const { server, baseUrl } = await startServer();
  try {
    const unauth = await requestJson(baseUrl, '/api/journal');
    assert.equal(unauth.status, 401);

    const token = jwt.sign({ id: 9201, email: 'journal@example.com', role: 'user' }, JWT_SECRET, { expiresIn: '1h' });
    const auth = { Authorization: `Bearer ${token}` };

    const saved = await requestJson(baseUrl, '/api/journal/ORD_9001', {
      method: 'PUT',
      headers: auth,
      body: { tag: '  Swing  ', note: '  Support bounce on daily chart  ' }
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.json.entry.tag, 'Swing');
    assert.equal(saved.json.entry.note, 'Support bounce on daily chart');

    const list = await requestJson(baseUrl, '/api/journal', { headers: auth });
    assert.equal(list.status, 200);
    assert.equal(list.json.data.ORD_9001.tag, 'Swing');

    await requestJson(baseUrl, '/api/journal/ORD_9002', {
      method: 'PUT',
      headers: auth,
      body: { tag: 'Swing', note: 'Breakout follow-through' }
    });
    await requestJson(baseUrl, '/api/journal/ORD_9003', {
      method: 'PUT',
      headers: auth,
      body: { tag: 'Intraday', note: '' }
    });

    const analytics = await requestJson(baseUrl, '/api/journal/analytics', { headers: auth });
    assert.equal(analytics.status, 200);
    assert.equal(analytics.json.data.totalEntries, 3);
    assert.equal(analytics.json.data.notesCount, 2);
    assert.equal(analytics.json.data.topTag, 'Swing');
    assert.equal(analytics.json.data.byTag[0].count, 2);

    const cleared = await requestJson(baseUrl, '/api/journal/ORD_9001', {
      method: 'PUT',
      headers: auth,
      body: { tag: '', note: '   ' }
    });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.json.entry, null);

    const listAfter = await requestJson(baseUrl, '/api/journal', { headers: auth });
    assert.equal(listAfter.json.data.ORD_9001, undefined);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
