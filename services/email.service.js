import nodemailer from 'nodemailer';
import { config } from '../config/env.js';
import AppError from '../utils/AppError.js';

export function isSmtpConfigured(smtp = config.smtp) {
  const { host, user, password, from } = smtp;
  return Boolean(host && user && password && from);
}

export function assertSmtpConfigured() {
  if (!isSmtpConfigured()) {
    throw new AppError('Email invitations are not configured. Set SMTP_HOST, SMTP_USER, SMTP_PASSWORD, and SMTP_FROM.', 503, 'EMAIL_NOT_CONFIGURED');
  }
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

export async function sendShareEmail(options) {
  assertSmtpConfigured();
  const transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: { user: config.smtp.user, pass: config.smtp.password }
  });

  await transporter.sendMail(buildShareEmailMessage(options));
}
