import nodemailer from 'nodemailer';
import { config } from '../config/env.js';
import AppError from '../utils/AppError.js';

export function isSmtpConfigured(smtp = config.smtp) {
  const { host, user, password, from } = smtp;
  return Boolean(host && user && password && from);
}

export function emailConfigured() {
  return Boolean(config.resendApiKey && config.smtp.from) || isSmtpConfigured();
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

export function buildScreenEmail({ to, code, expiresAt }) {
  const url = new URL('/watch', config.webAppUrl);
  url.hash = 'code=' + code;
  const intro = 'You are invited to watch a Cloudspace screen. Enter ' + code +
    ' or open the link and select Connect. One viewer only. Do not forward. Session ends ' +
    new Date(expiresAt).toUTCString() + '.';
  return {
    from: config.smtp.from, to, subject: 'Cloudspace screen invitation',
    text: intro + '\n\n' + url.href,
    html: '<p>' + escapeHtml(intro) + '</p><a href="' + escapeHtml(url.href) + '">Watch screen</a>'
  };
}

export async function deliverEmail(message) {
  if (!emailConfigured()) throw new AppError('Email delivery is not configured. Copy the link instead.', 503, 'EMAIL_NOT_CONFIGURED');
  if (config.resendApiKey) {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + config.resendApiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(15000)
    });
    if (!response.ok || !(await response.json()).id) throw new Error('Email provider rejected the message');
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
  await deliverEmail(buildShareEmailMessage(options));
}
