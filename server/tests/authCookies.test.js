process.env.NODE_ENV = 'test';
process.env.DB_DISABLED = process.env.DB_DISABLED || 'true';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const app = require('../server');
const { JWT_SECRET } = require('../config/env');
const { AUTH_COOKIE_NAME, parseCookieHeader } = require('../utils/authCookies');
const { clearRevokedTokensForTests } = require('../utils/tokenRevocation');

const startServer = () =>
  new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });

const requestJson = (baseUrl, path, { method = 'GET', headers = {} } = {}) =>
  new Promise((resolve, reject) => {
    const req = http.request(`${baseUrl}${path}`, { method, headers }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, json: JSON.parse(data) }));
    });
    req.on('error', reject);
    req.end();
  });

test('parseCookieHeader parses standard and URI-encoded cookie pairs', () => {
  const parsed = parseCookieHeader('foo=bar; finnexa_token=abc.def.ghi; note=hello%20world');
  assert.equal(parsed.foo, 'bar');
  assert.equal(parsed.finnexa_token, 'abc.def.ghi');
  assert.equal(parsed.note, 'hello world');
});

test('authMiddleware accepts HttpOnly auth cookie and logout clears and revokes it', async () => {
  clearRevokedTokensForTests();
  const { server, baseUrl } = await startServer();
  try {
    const token = jwt.sign({ id: 9301, email: 'cookie@example.com', name: 'Cookie User', role: 'user' }, JWT_SECRET, { expiresIn: '1h' });
    const cookieHeader = { Cookie: `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}` };

    const meRes = await requestJson(baseUrl, '/api/auth/me', { headers: cookieHeader });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.json.user.email, 'cookie@example.com');

    const logoutRes = await requestJson(baseUrl, '/api/auth/logout', { method: 'POST', headers: cookieHeader });
    assert.equal(logoutRes.status, 200);
    const setCookies = logoutRes.headers['set-cookie'] || [];
    assert.ok(setCookies.some((c) => c.startsWith(`${AUTH_COOKIE_NAME}=;`)), 'logout should clear auth cookie');

    const afterLogout = await requestJson(baseUrl, '/api/auth/me', { headers: cookieHeader });
    assert.equal(afterLogout.status, 401);
    assert.equal(afterLogout.json.code, 'TOKEN_REVOKED');
  } finally {
    clearRevokedTokensForTests();
    await new Promise((r) => server.close(r));
  }
});
