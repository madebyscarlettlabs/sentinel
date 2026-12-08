const config = require('../config');

// In tests we keep sent emails in memory so a test can read the reset link.
const outbox = [];

async function sendMail({ to, subject, text, html }) {
  if (config.isTest) {
    outbox.push({ to, subject, text });
    return;
  }

  if (config.emailProvider === 'resend' && config.resendApiKey) {
    // Resend's HTTP API: no extra package needed (Node 18+ has fetch built in).
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.resendApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: config.emailFrom, to: [to], subject, text, html }),
    });
    if (!res.ok) {
      throw new Error(`Email provider error ${res.status}: ${await res.text()}`);
    }
    return;
  }

  // Development fallback: print the email to the backend terminal instead of sending it.
  console.log('\n--- EMAIL (console mode, nothing was sent) ---');
  console.log(`To: ${to}\nSubject: ${subject}\n\n${text}`);
  console.log('----------------------------------------------\n');
}

function resetEmail({ name, link, minutes }) {
  const text =
    `Hi ${name},\n\n` +
    `Someone asked to reset the password for your Sentinel account.\n` +
    `Open this link within ${minutes} minutes to choose a new password:\n\n${link}\n\n` +
    `If this wasn't you, ignore this email. Your password will not change.`;
  const html =
    `<p>Hi ${escapeHtml(name)},</p>` +
    `<p>Someone asked to reset the password for your Sentinel account.</p>` +
    `<p><a href="${link}">Choose a new password</a> (valid for ${minutes} minutes)</p>` +
    `<p>If this wasn't you, ignore this email. Your password will not change.</p>`;
  return { subject: 'Reset your Sentinel password', text, html };
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

module.exports = { sendMail, resetEmail, outbox };
