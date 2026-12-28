const AUTH_COOKIE_NAME = 'finnexa_token';
const DEFAULT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function parseCookieHeader(cookieHeader) {
  const result = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

function getAuthCookie(req) {
  if (!req || !req.headers) return null;
  const cookies = parseCookieHeader(req.headers.cookie);
  const token = cookies[AUTH_COOKIE_NAME];
  return token && typeof token === 'string' ? token.trim() || null : null;
}

function setAuthCookie(res, token, maxAgeMs = DEFAULT_MAX_AGE_MS) {
  if (!res || typeof res.cookie !== 'function' || !token) return;
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeMs
  });
}

function clearAuthCookie(res) {
  if (!res || typeof res.clearCookie !== 'function') return;
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/'
  });
}

module.exports = {
  AUTH_COOKIE_NAME,
  parseCookieHeader,
  getAuthCookie,
  setAuthCookie,
  clearAuthCookie
};
