const crypto = require('node:crypto');
const {
  verifyPassword,
  hashPassword,
  signSessionToken,
  buildSessionCookie,
} = require('../auth');
const { logSecurityEvent } = require('../db');
const { isSmtpConfigured, sendOtpEmail } = require('../mailer');
const {
  RateLimiter,
  buildOtpAuthUri,
  generateRecoveryCodes,
  generateTotpSecret,
  getClientIp,
  hashRecoveryCode,
  validatePasswordStrength,
  verifyTotpCode,
} = require('../security');
const { sendJson, sendError, readJsonBody, cleanStr, toInt } = require('../utils');

const AVATAR_COLORS = ['#1351d8', '#7c3aed', '#059669', '#d97706', '#dc2626', '#0891b2'];
const loginLimiter = new RateLimiter({
  maxAttempts: 5,
  windowMs: 15 * 60 * 1000,
  lockoutMs: 15 * 60 * 1000,
});

function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    avatar_color: user.avatar_color,
    is_active: Boolean(user.is_active),
    totp_enabled: Boolean(user.totp_enabled),
    last_login_at: user.last_login_at || '',
    created_at: user.created_at,
  };
}

function hashOtpCode(otp) {
  return crypto.createHash('sha256').update(String(otp || '').trim()).digest('hex');
}

function maskEmail(email) {
  const [local, domain] = String(email || '').split('@');
  if (!domain) return email;
  const head = local.slice(0, Math.min(2, local.length));
  return `${head}***@${domain}`;
}

async function issueEmailOtpChallenge(db, config, userRow, ip) {
  const otp = String(crypto.randomInt(100000, 1000000));
  const challengeToken = crypto.randomBytes(24).toString('base64url');
  const expiresAt = Date.now() + 10 * 60 * 1000;

  db.prepare('UPDATE email_otps SET consumed = 1 WHERE user_id = ? AND consumed = 0').run(userRow.id);
  db.prepare(
    'INSERT INTO email_otps (user_id, challenge_token, otp_hash, expires_at) VALUES (?, ?, ?, ?)'
  ).run(userRow.id, challengeToken, hashOtpCode(otp), expiresAt);

  await sendOtpEmail(config, { to: userRow.email, name: userRow.name, otp });
  logSecurityEvent(db, {
    userId: userRow.id,
    email: userRow.email,
    event: 'EMAIL_OTP_SENT',
    ip,
    detail: `Dispatched 6-digit login OTP to ${maskEmail(userRow.email)}.`,
  });

  return {
    requires_email_otp: true,
    challenge_token: challengeToken,
    masked_email: maskEmail(userRow.email),
    expires_in_sec: 600,
  };
}

async function handleAuthRoutes(ctx) {
  const { req, res, db, config, pathname, method, user } = ctx;
  const ip = getClientIp(req, config.trustProxy);

  if (pathname === '/api/auth/login' && method === 'POST') {
    const body = await readJsonBody(req);
    const email = cleanStr(body.email, 200).toLowerCase();
    const password = String(body.password || '');
    const totpCode = cleanStr(body.totp_code || '', 12);

    if (!email || !password) {
      return sendError(res, 400, 'Email and password are required');
    }

    const rateKey = `${ip}:${email}`;
    const check = loginLimiter.check(rateKey);
    if (!check.allowed) {
      logSecurityEvent(db, {
        email,
        event: 'LOGIN_LOCKED',
        ip,
        detail: `Blocked due to repeated failed logins. Retry in ${check.retryAfterSec}s.`,
      });
      return sendJson(
        res,
        429,
        { error: `Too many failed attempts. Try again in ${Math.ceil(check.retryAfterSec / 60)} minute(s).` },
        { 'Retry-After': String(check.retryAfterSec) }
      );
    }

    const row = db
      .prepare('SELECT * FROM users WHERE lower(email) = ?')
      .get(email);

    if (!row || !row.is_active || !verifyPassword(password, row.password_hash)) {
      const attempts = loginLimiter.hit(rateKey);
      logSecurityEvent(db, {
        userId: row?.id || null,
        email,
        event: 'LOGIN_FAILED',
        ip,
        detail: `Invalid credentials or disabled account (attempt ${attempts}/5).`,
      });
      return sendError(res, 401, 'Invalid email or password');
    }

    if (row.totp_enabled) {
      if (!totpCode) {
        return sendJson(res, 200, { requires_2fa: true });
      }
      let twofaOk = verifyTotpCode(row.totp_secret, totpCode);
      let usedRecovery = false;
      if (!twofaOk) {
        const storedHashes = JSON.parse(row.totp_recovery_hashes || '[]');
        const candidateHash = hashRecoveryCode(totpCode);
        const matchIdx = storedHashes.indexOf(candidateHash);
        if (matchIdx !== -1) {
          storedHashes.splice(matchIdx, 1);
          db.prepare('UPDATE users SET totp_recovery_hashes = ? WHERE id = ?').run(
            JSON.stringify(storedHashes),
            row.id
          );
          twofaOk = true;
          usedRecovery = true;
        }
      }
      if (!twofaOk) {
        const attempts = loginLimiter.hit(rateKey);
        logSecurityEvent(db, {
          userId: row.id,
          email,
          event: '2FA_FAILED',
          ip,
          detail: `Invalid 2FA authenticator or recovery code (attempt ${attempts}/5).`,
        });
        return sendError(res, 401, 'Invalid 2FA authenticator or recovery code');
      }
      if (usedRecovery) {
        logSecurityEvent(db, {
          userId: row.id,
          email,
          event: '2FA_RECOVERY_USED',
          ip,
          detail: 'Authenticated using a one-time 2FA backup recovery code.',
        });
      }
    }

    loginLimiter.reset(rateKey);

    const otpSetting = db.prepare("SELECT value FROM settings WHERE key = 'require_email_otp'").get();
    const emailOtpActive =
      (otpSetting ? otpSetting.value !== 'false' : true) &&
      (isSmtpConfigured(config) || typeof config.emailSender === 'function');

    if (emailOtpActive) {
      const challenge = await issueEmailOtpChallenge(db, config, row, ip);
      return sendJson(res, 200, challenge);
    }

    db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(row.id);
    logSecurityEvent(db, {
      userId: row.id,
      email,
      event: 'LOGIN_SUCCESS',
      ip,
      detail: row.totp_enabled ? 'Authenticated with password + 2FA.' : 'Authenticated with password.',
    });

    const token = signSessionToken(row, config.sessionSecret, config.sessionTtlHours);
    const cookie = buildSessionCookie(token, req, config, false);
    return sendJson(
      res,
      200,
      { user: sanitizeUser(row) },
      { 'Set-Cookie': cookie }
    );
  }

  if (pathname === '/api/auth/verify-email-otp' && method === 'POST') {
    const body = await readJsonBody(req);
    const challengeToken = cleanStr(body.challenge_token || '', 120);
    const otpCode = cleanStr(body.otp_code || '', 12);

    if (!challengeToken || !/^\d{6}$/.test(otpCode)) {
      return sendError(res, 400, 'Valid challenge token and 6-digit email OTP are required');
    }

    const otpRow = db
      .prepare('SELECT * FROM email_otps WHERE challenge_token = ? AND consumed = 0')
      .get(challengeToken);

    if (!otpRow) {
      return sendError(res, 401, 'OTP session expired or invalid. Please sign in again.');
    }
    if (Date.now() > Number(otpRow.expires_at)) {
      db.prepare('UPDATE email_otps SET consumed = 1 WHERE id = ?').run(otpRow.id);
      return sendError(res, 401, 'Email OTP expired. Please request a new code.');
    }
    if (Number(otpRow.attempts) >= 5) {
      db.prepare('UPDATE email_otps SET consumed = 1 WHERE id = ?').run(otpRow.id);
      return sendError(res, 429, 'Too many wrong OTP attempts. Please sign in again.');
    }

    const candidateBuf = Buffer.from(hashOtpCode(otpCode), 'hex');
    const expectedBuf = Buffer.from(otpRow.otp_hash, 'hex');
    const matched =
      candidateBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, expectedBuf);

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(otpRow.user_id);
    if (!userRow || !userRow.is_active) {
      return sendError(res, 401, 'Account is disabled or unavailable');
    }

    if (!matched) {
      const nextAttempts = Number(otpRow.attempts) + 1;
      db.prepare('UPDATE email_otps SET attempts = ? WHERE id = ?').run(nextAttempts, otpRow.id);
      logSecurityEvent(db, {
        userId: userRow.id,
        email: userRow.email,
        event: 'EMAIL_OTP_FAILED',
        ip,
        detail: `Wrong email OTP entered (attempt ${nextAttempts}/5).`,
      });
      return sendError(res, 401, 'Invalid email verification code');
    }

    db.prepare('UPDATE email_otps SET consumed = 1 WHERE id = ?').run(otpRow.id);
    db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(userRow.id);
    logSecurityEvent(db, {
      userId: userRow.id,
      email: userRow.email,
      event: 'LOGIN_SUCCESS',
      ip,
      detail: 'Authenticated with password + Email OTP.',
    });

    const token = signSessionToken(userRow, config.sessionSecret, config.sessionTtlHours);
    const cookie = buildSessionCookie(token, req, config, false);
    return sendJson(
      res,
      200,
      { user: sanitizeUser(userRow) },
      { 'Set-Cookie': cookie }
    );
  }

  if (pathname === '/api/auth/resend-email-otp' && method === 'POST') {
    const body = await readJsonBody(req);
    const challengeToken = cleanStr(body.challenge_token || '', 120);
    const otpRow = db
      .prepare('SELECT * FROM email_otps WHERE challenge_token = ? AND consumed = 0')
      .get(challengeToken);

    if (!otpRow || Date.now() > Number(otpRow.expires_at)) {
      return sendError(res, 401, 'OTP session expired. Please sign in again.');
    }
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(otpRow.user_id);
    if (!userRow || !userRow.is_active) {
      return sendError(res, 401, 'Account unavailable');
    }

    const challenge = await issueEmailOtpChallenge(db, config, userRow, ip);
    return sendJson(res, 200, challenge);
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    if (user) {
      logSecurityEvent(db, {
        userId: user.id,
        email: user.email,
        event: 'LOGOUT',
        ip,
        detail: 'Signed out of current session.',
      });
    }
    const cookie = buildSessionCookie('', req, config, true);
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': cookie });
  }

  if (pathname === '/api/auth/logout-all' && method === 'POST') {
    if (!user) return sendError(res, 401, 'Not authenticated');
    db.prepare('UPDATE users SET token_version = token_version + 1 WHERE id = ?').run(user.id);
    logSecurityEvent(db, {
      userId: user.id,
      email: user.email,
      event: 'SESSIONS_REVOKED',
      ip,
      detail: 'Revoked all active sessions across devices.',
    });
    const cookie = buildSessionCookie('', req, config, true);
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': cookie });
  }

  if (pathname === '/api/auth/change-password' && method === 'POST') {
    if (!user) return sendError(res, 401, 'Not authenticated');
    const body = await readJsonBody(req);
    const currentPassword = String(body.current_password || '');
    const newPassword = String(body.new_password || '');

    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      return sendError(res, 401, 'Current password is incorrect');
    }
    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) return sendError(res, 400, strengthErr);

    const nextVer = Number(row.token_version || 1) + 1;
    db.prepare('UPDATE users SET password_hash = ?, token_version = ? WHERE id = ?').run(
      hashPassword(newPassword),
      nextVer,
      user.id
    );
    logSecurityEvent(db, {
      userId: user.id,
      email: user.email,
      event: 'PASSWORD_CHANGED',
      ip,
      detail: 'Updated password and rotated active session tokens.',
    });

    const updatedRow = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    const token = signSessionToken(updatedRow, config.sessionSecret, config.sessionTtlHours);
    const cookie = buildSessionCookie(token, req, config, false);
    return sendJson(res, 200, { ok: true, user: sanitizeUser(updatedRow) }, { 'Set-Cookie': cookie });
  }

  if (pathname === '/api/auth/2fa/setup' && method === 'POST') {
    if (!user) return sendError(res, 401, 'Not authenticated');
    const secret = generateTotpSecret();
    db.prepare('UPDATE users SET totp_secret = ?, totp_enabled = 0 WHERE id = ?').run(secret, user.id);
    const otpauthUri = buildOtpAuthUri({
      issuer: config.defaultCrmTitle || 'AmpEdge CRM',
      accountEmail: user.email,
      secret,
    });
    return sendJson(res, 200, { secret, otpauth_uri: otpauthUri });
  }

  if (pathname === '/api/auth/2fa/enable' && method === 'POST') {
    if (!user) return sendError(res, 401, 'Not authenticated');
    const body = await readJsonBody(req);
    const code = cleanStr(body.code || '', 12);
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    if (!row?.totp_secret) {
      return sendError(res, 400, 'Start 2FA setup first before verifying a code');
    }
    if (!verifyTotpCode(row.totp_secret, code)) {
      return sendError(res, 400, 'Invalid 6-digit authenticator code');
    }
    const recoveryCodes = generateRecoveryCodes(8);
    const recoveryHashes = recoveryCodes.map(hashRecoveryCode);
    db.prepare('UPDATE users SET totp_enabled = 1, totp_recovery_hashes = ? WHERE id = ?').run(
      JSON.stringify(recoveryHashes),
      user.id
    );
    logSecurityEvent(db, {
      userId: user.id,
      email: user.email,
      event: '2FA_ENABLED',
      ip,
      detail: 'Enabled TOTP two-factor authentication and generated 8 backup recovery codes.',
    });
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    return sendJson(res, 200, { user: sanitizeUser(updated), recovery_codes: recoveryCodes });
  }

  if (pathname === '/api/auth/2fa/disable' && method === 'POST') {
    if (!user) return sendError(res, 401, 'Not authenticated');
    const body = await readJsonBody(req);
    const password = String(body.password || '');
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    if (!row || !verifyPassword(password, row.password_hash)) {
      return sendError(res, 401, 'Password verification failed');
    }
    db.prepare("UPDATE users SET totp_enabled = 0, totp_secret = '', totp_recovery_hashes = '[]' WHERE id = ?").run(user.id);
    logSecurityEvent(db, {
      userId: user.id,
      email: user.email,
      event: '2FA_DISABLED',
      ip,
      detail: 'Disabled TOTP two-factor authentication.',
    });
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    return sendJson(res, 200, { user: sanitizeUser(updated) });
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    if (!user) return sendError(res, 401, 'Not authenticated');
    return sendJson(res, 200, { user: sanitizeUser(user) });
  }

  if (pathname === '/api/security/audit-logs' && method === 'GET') {
    if (!user) return sendError(res, 401, 'Not authenticated');
    if (user.role !== 'admin') return sendError(res, 403, 'Admin access required');

    const logs = db
      .prepare('SELECT * FROM security_audit_logs ORDER BY id DESC LIMIT 100')
      .all();
    const stats = db
      .prepare('SELECT COUNT(*) AS total_users, SUM(totp_enabled) AS twofa_users FROM users WHERE is_active = 1')
      .get();

    const defaultSecretInUse =
      config.sessionSecret === 'dev-only-company-crm-secret-change-in-production' ||
      config.sessionSecret === 'change-me-to-a-long-random-secret-before-production';

    return sendJson(res, 200, {
      logs,
      posture: {
        default_session_secret: defaultSecretInUse,
        https_configured: String(config.appUrl).startsWith('https://'),
        smtp_configured: isSmtpConfigured(config) || typeof config.emailSender === 'function',
        total_active_users: Number(stats.total_users || 0),
        users_with_2fa: Number(stats.twofa_users || 0),
      },
    });
  }

  if (pathname === '/api/users' && method === 'GET') {
    if (!user) return sendError(res, 401, 'Not authenticated');
    const rows = db
      .prepare(
        'SELECT id, name, email, role, avatar_color, is_active, totp_enabled, last_login_at, created_at FROM users ORDER BY id ASC'
      )
      .all();
    return sendJson(res, 200, { items: rows.map(sanitizeUser) });
  }

  if (pathname === '/api/users' && method === 'POST') {
    if (!user) return sendError(res, 401, 'Not authenticated');
    if (user.role !== 'admin') return sendError(res, 403, 'Admin access required');

    const body = await readJsonBody(req);
    const name = cleanStr(body.name, 120);
    const email = cleanStr(body.email, 200).toLowerCase();
    const password = String(body.password || '');
    const role = ['admin', 'manager', 'rep'].includes(body.role) ? body.role : 'rep';

    if (!name || !email) {
      return sendError(res, 400, 'Name and valid email are required');
    }
    const strengthErr = validatePasswordStrength(password);
    if (strengthErr) return sendError(res, 400, strengthErr);

    const exists = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email);
    if (exists) return sendError(res, 409, 'A user with this email already exists');

    const color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
    const result = db
      .prepare('INSERT INTO users (name, email, password_hash, role, avatar_color) VALUES (?, ?, ?, ?, ?)')
      .run(name, email, hashPassword(password), role, color);

    logSecurityEvent(db, {
      userId: user.id,
      email: user.email,
      event: 'USER_CREATED',
      ip,
      detail: `Created user ${email} with role ${role}.`,
    });

    const created = db
      .prepare(
        'SELECT id, name, email, role, avatar_color, is_active, totp_enabled, last_login_at, created_at FROM users WHERE id = ?'
      )
      .get(result.lastInsertRowid);
    return sendJson(res, 201, { item: sanitizeUser(created) });
  }

  const userMatch = pathname.match(/^\/api\/users\/(\d+)$/);
  if (userMatch && method === 'PATCH') {
    if (!user) return sendError(res, 401, 'Not authenticated');
    if (user.role !== 'admin') return sendError(res, 403, 'Admin access required');

    const targetId = toInt(userMatch[1]);
    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
    if (!existing) return sendError(res, 404, 'User not found');

    const body = await readJsonBody(req);
    const role = ['admin', 'manager', 'rep'].includes(body.role) ? body.role : existing.role;
    const isActive = body.is_active === undefined ? existing.is_active : body.is_active ? 1 : 0;
    const name = body.name ? cleanStr(body.name, 120) : existing.name;
    let passwordHash = existing.password_hash;
    let nextTokenVersion = Number(existing.token_version || 1);

    if (body.password) {
      const strengthErr = validatePasswordStrength(body.password);
      if (strengthErr) return sendError(res, 400, strengthErr);
      passwordHash = hashPassword(body.password);
      nextTokenVersion += 1;
    }
    if (isActive !== existing.is_active || role !== existing.role) {
      nextTokenVersion += 1;
    }

    db.prepare(
      'UPDATE users SET name = ?, role = ?, is_active = ?, password_hash = ?, token_version = ? WHERE id = ?'
    ).run(name, role, isActive, passwordHash, nextTokenVersion, targetId);

    logSecurityEvent(db, {
      userId: user.id,
      email: user.email,
      event: 'USER_UPDATED',
      ip,
      detail: `Updated ${existing.email} (role=${role}, active=${Boolean(isActive)}).`,
    });

    const updated = db
      .prepare(
        'SELECT id, name, email, role, avatar_color, is_active, totp_enabled, last_login_at, created_at FROM users WHERE id = ?'
      )
      .get(targetId);
    return sendJson(res, 200, { item: sanitizeUser(updated) });
  }

  return false;
}

module.exports = { handleAuthRoutes, sanitizeUser, loginLimiter };
