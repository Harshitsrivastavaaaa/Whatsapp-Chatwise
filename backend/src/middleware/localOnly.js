const { HOST } = require('../config');

const LOOPBACK_BIND_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]']);

// Stops other websites open in your browser from calling this API (CSRF / DNS rebinding)
function localOnly(req, res, next) {
  const host = String(req.headers.host || '').toLowerCase();
  if (LOOPBACK_BIND_HOSTS.has(HOST) && !LOOPBACK_HOSTNAMES.has(host.replace(/:\d+$/, ''))) {
    return res.status(403).json({ ok: false, error: 'Forbidden host' });
  }
  const { origin } = req.headers;
  if (origin) {
    let originHost = '';
    try {
      originHost = new URL(origin).host.toLowerCase();
    } catch {}
    if (originHost !== host) {
      return res.status(403).json({ ok: false, error: 'Forbidden origin' });
    }
  }
  next();
}

module.exports = { localOnly, isLocalHost: () => LOOPBACK_BIND_HOSTS.has(HOST) };
