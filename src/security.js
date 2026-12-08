const crypto = require('node:crypto');

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * Generates a random Base32 secret for RFC 6238 TOTP authenticator apps.
 */
function generateTotpSecret(bytes = 20) {
  const buf = crypto.randomBytes(bytes);
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret) {
  const clean = String(secret || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function computeHotp(secretBuffer, counter) {
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', secretBuffer).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1000000).padStart(6, '0');
}

function verifyTotpCode(secret, code, windowSteps = 1, nowMs = Date.now()) {
  const cleanCode = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) return false;
  const key = decodeBase32(secret);
  if (key.length === 0) return false;
  const step = Math.floor(nowMs / 30000);
  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const expected = computeHotp(key, step + delta);
    if (crypto.timingSafeEqual(Buffer.from(cleanCode), Buffer.from(expected))) {
      return true;
    }
  }
  return false;
}

function buildOtpAuthUri({ issuer, accountEmail, secret }) {
  const label = encodeURIComponent(`${issuer}:${accountEmail}`);
  const iss = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${iss}&algorithm=SHA1&digits=6&period=30`;
}

/**
 * Enforces strong password policy (8+ chars, upper, lower, digit, special char).
 */
function validatePasswordStrength(password) {
  const p = String(password || '');
  if (p.length < 8) return 'Password must be at least 8 characters long';
  if (!/[A-Z]/.test(p)) return 'Password must include at least one uppercase letter';
  if (!/[a-z]/.test(p)) return 'Password must include at least one lowercase letter';
  if (!/[0-9]/.test(p)) return 'Password must include at least one number';
  if (!/[^A-Za-z0-9]/.test(p)) return 'Password must include at least one special character';
  return null;
}

/**
 * Prevents javascript:/data: injection in URLs stored in settings or accounts.
 */
function sanitizeSafeUrl(value, allowRelative = true) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (allowRelative && (raw.startsWith('/') || raw.startsWith('./')) && !raw.startsWith('//')) {
    return raw;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return raw;
    }
  } catch {
    return '';
  }
  return '';
}

/**
 * In-memory sliding window / lockout tracker for brute-force & API rate limiting.
 */
class RateLimiter {
  constructor({ maxAttempts = 5, windowMs = 15 * 60 * 1000, lockoutMs = 15 * 60 * 1000 } = {}) {
    this.maxAttempts = maxAttempts;
    this.windowMs = windowMs;
    this.lockoutMs = lockoutMs;
    this.records = new Map();
  }

  check(key) {
    const now = Date.now();
    const rec = this.records.get(key);
    if (!rec) return { allowed: true, retryAfterSec: 0 };
    if (rec.lockedUntil && now < rec.lockedUntil) {
      return {
        allowed: false,
        retryAfterSec: Math.ceil((rec.lockedUntil - now) / 1000),
      };
    }
    if (now - rec.firstAt > this.windowMs) {
      this.records.delete(key);
      return { allowed: true, retryAfterSec: 0 };
    }
    if (rec.count >= this.maxAttempts) {
      rec.lockedUntil = now + this.lockoutMs;
      return {
        allowed: false,
        retryAfterSec: Math.ceil(this.lockoutMs / 1000),
      };
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  hit(key) {
    const now = Date.now();
    const rec = this.records.get(key);
    if (!rec || now - rec.firstAt > this.windowMs) {
      this.records.set(key, { count: 1, firstAt: now, lockedUntil: 0 });
      return 1;
    }
    rec.count += 1;
    if (rec.count >= this.maxAttempts) {
      rec.lockedUntil = now + this.lockoutMs;
    }
    return rec.count;
  }

  reset(key) {
    this.records.delete(key);
  }
}

function getClientIp(req, trustProxy = true) {
  if (trustProxy && req.headers['x-forwarded-for']) {
    return String(req.headers['x-forwarded-for']).split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function isSameOriginWrite(req, trustProxy = true) {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;

  // Require custom AJAX header or matching Origin/Referer
  if (req.headers['x-requested-with'] === 'PulseCRM-SPA') return true;

  const host = (trustProxy && req.headers['x-forwarded-host']) || req.headers.host;
  const origin = req.headers.origin;
  if (origin && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  const referer = req.headers.referer;
  if (referer && host) {
    try {
      return new URL(referer).host === host;
    } catch {
      return false;
    }
  }
  // Allow non-browser API clients (curl/test harness) with explicit JSON content-type
  return String(req.headers['content-type'] || '').includes('application/json');
}

function applySecurityHeaders(req, res, config) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://api.emailjs.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
  );

  const isHttps =
    (config.trustProxy && req.headers['x-forwarded-proto'] === 'https') ||
    String(config.appUrl || '').startsWith('https://');
  if (isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

function generateRecoveryCodes(count = 8) {
  const codes = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}

function hashRecoveryCode(code) {
  const normalized = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

module.exports = {
  generateTotpSecret,
  generateRecoveryCodes,
  hashRecoveryCode,
  decodeBase32,
  verifyTotpCode,
  computeHotp,
  buildOtpAuthUri,
  validatePasswordStrength,
  sanitizeSafeUrl,
  RateLimiter,
  getClientIp,
  isSameOriginWrite,
  applySecurityHeaders,
};
