const net = require('node:net');
const tls = require('node:tls');

function readSmtpResponse(socket) {
  return new Promise((resolve, reject) => {
    let buffer = '';
    const onData = (chunk) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/);
      // Complete SMTP response ends with a line matching /^\d{3} /
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i];
        if (/^\d{3} /.test(line)) {
          cleanup();
          const code = Number(line.slice(0, 3));
          return resolve({ code, text: buffer.trim() });
        }
      }
    };
    const onErr = (err) => {
      cleanup();
      reject(err);
    };
    const onClose = () => {
      cleanup();
      reject(new Error('SMTP connection closed unexpectedly'));
    };
    function cleanup() {
      socket.off('data', onData);
      socket.off('error', onErr);
      socket.off('close', onClose);
    }
    socket.on('data', onData);
    socket.on('error', onErr);
    socket.on('close', onClose);
  });
}

async function sendSmtpCommand(socket, command, expectedCodes) {
  if (command !== null) {
    socket.write(`${command}\r\n`);
  }
  const resp = await readSmtpResponse(socket);
  if (!expectedCodes.includes(resp.code)) {
    throw new Error(`SMTP error (${resp.code}): ${resp.text}`);
  }
  return resp;
}

function upgradeToTls(socket, host) {
  return new Promise((resolve, reject) => {
    const tlsSock = tls.connect({ socket, servername: host }, () => resolve(tlsSock));
    tlsSock.once('error', reject);
  });
}

/**
 * Sends an email via SMTP (supports implicit TLS on port 465 and STARTTLS on port 587).
 */
async function sendSmtpMail({ host, port = 465, secure, user, pass, from, to, subject, text, html }) {
  if (!host || !user || !pass) {
    throw new Error('SMTP_HOST, SMTP_USER, and SMTP_PASS must be configured to send emails');
  }

  const useImplicitTls = secure !== undefined ? Boolean(secure) : Number(port) === 465;
  let socket = await new Promise((resolve, reject) => {
    const s = useImplicitTls
      ? tls.connect({ host, port: Number(port), servername: host }, () => resolve(s))
      : net.connect({ host, port: Number(port) }, () => resolve(s));
    s.setTimeout(15000, () => s.destroy(new Error('SMTP connection timed out')));
    s.once('error', reject);
  });

  try {
    await sendSmtpCommand(socket, null, [220]);
    await sendSmtpCommand(socket, `EHLO localhost`, [250]);

    if (!useImplicitTls) {
      await sendSmtpCommand(socket, 'STARTTLS', [220]);
      socket = await upgradeToTls(socket, host);
      await sendSmtpCommand(socket, `EHLO localhost`, [250]);
    }

    await sendSmtpCommand(socket, 'AUTH LOGIN', [334]);
    await sendSmtpCommand(socket, Buffer.from(user, 'utf8').toString('base64'), [334]);
    await sendSmtpCommand(socket, Buffer.from(pass, 'utf8').toString('base64'), [235]);

    const sender = from || user;
    await sendSmtpCommand(socket, `MAIL FROM:<${sender}>`, [250]);
    await sendSmtpCommand(socket, `RCPT TO:<${to}>`, [250, 251]);
    await sendSmtpCommand(socket, 'DATA', [354]);

    const boundary = `----=_AmpEdge_${Date.now()}`;
    const safeSubject = String(subject || '').replace(/[\r\n]+/g, ' ');
    const message = [
      `From: "AmpEdge CRM" <${sender}>`,
      `To: <${to}>`,
      `Subject: ${safeSubject}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset=utf-8',
      '',
      text || '',
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset=utf-8',
      '',
      html || `<pre>${text || ''}</pre>`,
      '',
      `--${boundary}--`,
      '.',
    ].join('\r\n');

    await sendSmtpCommand(socket, message, [250]);
    await sendSmtpCommand(socket, 'QUIT', [221]).catch(() => {});
  } finally {
    socket.destroy();
  }
}

function isSmtpConfigured(config) {
  return Boolean(config?.smtpHost && config?.smtpUser && config?.smtpPass);
}

async function sendOtpEmail(config, { to, name, otp }) {
  const crmTitle = config.defaultCrmTitle || 'AmpEdge CRM';
  const subject = `${otp} is your ${crmTitle} verification code`;
  const text = [
    `Hello ${name || 'User'},`,
    '',
    `Your one-time verification code for ${crmTitle} is: ${otp}`,
    'This code expires in 10 minutes. If you did not try to sign in, change your password immediately.',
  ].join('\n');
  const html = `
    <div style="font-family:Inter,Segoe UI,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px">
      <h2 style="margin:0 0 8px;color:#0f172a">${crmTitle} Security Verification</h2>
      <p style="color:#475569;margin:0 0 18px">Hello ${name || 'User'}, enter this 6-digit code to finish signing in:</p>
      <div style="font-size:30px;font-weight:700;letter-spacing:6px;color:#1351d8;background:#eff6ff;padding:14px 18px;border-radius:10px;text-align:center;margin-bottom:18px">${otp}</div>
      <p style="color:#64748b;font-size:12px;margin:0">Valid for 10 minutes. Never share this code with anyone.</p>
    </div>
  `;

  if (typeof config.emailSender === 'function') {
    await config.emailSender({ to, subject, text, html, otp });
    return { delivered: true, transport: 'custom' };
  }

  if (isSmtpConfigured(config)) {
    await sendSmtpMail({
      host: config.smtpHost,
      port: config.smtpPort,
      user: config.smtpUser,
      pass: config.smtpPass,
      from: config.smtpFrom || config.smtpUser,
      to,
      subject,
      text,
      html,
    });
    return { delivered: true, transport: 'smtp' };
  }

  return { delivered: false, transport: 'none' };
}

module.exports = { sendSmtpMail, sendOtpEmail, isSmtpConfigured };
