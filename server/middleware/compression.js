const zlib = require('zlib');

const COMPRESSIBLE_RE = /^(text\/|application\/json|application\/javascript|application\/xml|image\/svg\+xml)/i;

/**
 * Zero-dependency gzip compression middleware using Node built-in zlib.
 * Automatically skips SSE streams, binary images, small bodies, and pre-encoded responses.
 */
function gzipCompression({ threshold = 1024 } = {}) {
  return (req, res, next) => {
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (req.method === 'HEAD' || !/\bgzip\b/i.test(acceptEncoding)) {
      return next();
    }
    if (req.path && req.path.startsWith('/api/stream/')) {
      return next();
    }

    const originalEnd = res.end.bind(res);
    const originalWrite = res.write.bind(res);
    const chunks = [];
    let bypassed = false;

    const shouldBypass = () => {
      if (bypassed || res.headersSent) return true;
      if (res.getHeader('Content-Encoding')) return true;
      const contentType = String(res.getHeader('Content-Type') || '');
      if (contentType && /text\/event-stream/i.test(contentType)) return true;
      if (contentType && !COMPRESSIBLE_RE.test(contentType)) return true;
      return false;
    };

    res.write = (chunk, encoding, callback) => {
      if (shouldBypass()) {
        bypassed = true;
        return originalWrite(chunk, encoding, callback);
      }
      if (chunk !== undefined && chunk !== null) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      }
      if (typeof callback === 'function') callback();
      return true;
    };

    res.end = (chunk, encoding, callback) => {
      if (typeof chunk === 'function') {
        callback = chunk;
        chunk = undefined;
        encoding = undefined;
      }
      if (bypassed || shouldBypass()) {
        return originalEnd(chunk, encoding, callback);
      }
      if (chunk !== undefined && chunk !== null) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      }
      const body = Buffer.concat(chunks);
      if (body.length < threshold) {
        if (!res.headersSent) {
          res.setHeader('Content-Length', String(body.length));
        }
        return originalEnd(body, callback);
      }
      zlib.gzip(body, (err, compressed) => {
        if (err || res.headersSent) {
          return originalEnd(body, callback);
        }
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Length', String(compressed.length));
        return originalEnd(compressed, callback);
      });
    };

    next();
  };
}

module.exports = { gzipCompression };
