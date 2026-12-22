import nodemailer from 'nodemailer';
import { config } from '../config/env.js';
import AppError from '../utils/AppError.js';

export function isSmtpConfigured(smtp = config.smtp) {
  const { host, user, password, from } = smtp;
  return Boolean(host && user && password && from);
}

export function missingGmailSettings(gmail = config.gmail) {
  const names = { clientId: 'GMAIL_CLIENT_ID', clientSecret: 'GMAIL_CLIENT_SECRET',
    refreshToken: 'GMAIL_REFRESH_TOKEN', sender: 'GMAIL_SENDER' };
  return Object.keys(names).filter(key => !gmail[key]?.trim()).map(key => names[key]);
}

export function gmailConfigured() {
  return missingGmailSettings().length === 0;
}

export function emailConfigured() {
  return gmailConfigured() || Boolean(config.resendApiKey && config.smtp.from) || isSmtpConfigured();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function safeSubjectText(value) {
  return String(value).replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
}

export function buildShareEmailMessage({ to, inviterName, resourceName, permission, url, invitation }) {
  const greeting = safeSubjectText(inviterName || 'Someone');
  const safeResourceName = safeSubjectText(resourceName);
  const accessText = permission === 'editor' ? 'edit' : 'view';
  const subject = `${greeting} shared "${safeResourceName}" with you`;
  const intro = invitation
    ? `${greeting} invited you to ${accessText} "${safeResourceName}" in Cloudspace. Sign in or create an account using this email address to accept the invitation.`
    : `${greeting} shared "${safeResourceName}" with you in Cloudspace with ${permission} access.`;
  return {
    from: config.smtp.from,
    to,
    subject,
    text: `${intro}\n\nOpen Cloudspace: ${url}\n\n${invitation ? 'This invitation expires in 7 days.' : ''}`,
    html: `<p>${escapeHtml(intro)}</p><p><a href="${escapeHtml(url)}">Open Cloudspace</a></p>${invitation ? '<p>This invitation expires in 7 days.</p>' : ''}`
  };
}

export function usesTestSender() {
  if (gmailConfigured()) return false;
  return Boolean(config.resendApiKey && /@resend\.dev\s*>?$/i.test(config.smtp.from));
}

function rejection(status, details) {
  const reason = String(details?.message || '');
  if (status === 429) return 'The email service reached its sending limit.';
  if (status === 401 || /api.?key/i.test(details?.name || '')) return 'Resend could not authenticate the sending account.';
  if (status === 403 && (usesTestSender() || /testing emails/i.test(reason))) return 'The Resend test sender can only email the account owner. Use a verified sending domain for other recipients.';
  if (/domain.*verif/i.test(reason)) return 'Verify the sender domain in Resend and use it for SMTP_FROM.';
  if (/invalid_from/i.test(details?.name || '')) return 'Check the sender address in SMTP_FROM.';
  return 'The email provider rejected the message.';
}

async function sendGmail({ to, subject, text, html }) {
  const { clientId, clientSecret, refreshToken, sender } = config.gmail;
  if (!/^[^\s,;<>@]+@[^\s,;<>@]+$/.test(sender)) {
    throw new AppError('Check the Gmail sender address.', 503, 'GMAIL_SENDER');
  }
  const signal = AbortSignal.timeout(20000);
  const token = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', signal, redirect: 'error',
    body: new URLSearchParams({
      client_id: clientId, client_secret: clientSecret,
      refresh_token: refreshToken, grant_type: 'refresh_token'
    })
  });
  const auth = await token.json().catch(() => ({}));
  if (!token.ok || !auth?.access_token) {
    throw new AppError(auth?.error === 'invalid_grant'
      ? 'Reconnect the Gmail sender. Authorization has expired or been revoked.'
      : 'Gmail could not authorize the sender.', 503, 'GMAIL_AUTH');
  }
  const composer = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' });
  const { message } = await composer.sendMail({
    from: { name: 'CloudSpace', address: sender }, to, subject, text, html
  });
  const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST', signal, redirect: 'error',
    headers: { Authorization: 'Bearer ' + auth.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: message.toString('base64url') })
  });
  const receipt = await response.json().catch(() => ({}));
  if (!response.ok || !receipt?.id) {
    const issue = response.status === 429 ? 'Gmail reached its sending limit.'
      : response.status === 403 ? 'Check Gmail API access, send permission and account limits.'
      : 'Gmail did not confirm the message.';
    throw new AppError(issue, 502, 'GMAIL_REJECTED');
  }
}

export async function deliverEmail(message) {
  if (gmailConfigured()) return sendGmail(message);
  if (!emailConfigured()) throw new AppError('Email delivery is not configured. Copy the link instead.', 503, 'EMAIL_NOT_CONFIGURED');
  if (config.resendApiKey) {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + config.resendApiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(15000)
    });
    let details;
    try { details = await response.json(); } catch { /* No JSON response. */ }
    if (!response.ok || !details?.id) {
      throw new AppError(rejection(response.status, details), 502, 'EMAIL_REJECTED');
    }
    return;
  }
  const transporter = nodemailer.createTransport({
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: { user: config.smtp.user, pass: config.smtp.password }
  });

  const result = await transporter.sendMail(message);
  if (!result.accepted.length) throw new Error('Recipient was rejected');
}

export async function sendShareEmail(options) {
  if (usesTestSender() || !emailConfigured()) return { emailSent: false };
  try {
    await deliverEmail(buildShareEmailMessage(options));
    return { emailSent: true };
  } catch (error) {
    // The share is already committed. Never expose provider payloads or recipient details.
    const deliveryIssue = error instanceof AppError ? error.message
      : error.code === 'EAUTH' ? 'SMTP authentication failed.'
      : 'The email service did not confirm delivery.';
    return { emailSent: false, deliveryIssue };
  }
}
