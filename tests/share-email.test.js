import test from 'node:test';
import assert from 'node:assert/strict';
import { buildScreenEmail, buildShareEmailMessage, deliverEmail, isSmtpConfigured } from '../services/email.service.js';
import { config } from '../config/env.js';
import { screenInviteSchema, publicShareSchema } from '../validators/schemas.js';

test('screen invitations use a fragment, one code and the actual session deadline', () => {
  const message = buildScreenEmail({ to: 'viewer@example.com', code: '12345678', expiresAt: '2026-12-14T12:00:00Z' });
  const url = new URL(message.text.split('\n\n').at(-1));
  assert.equal(url.pathname, '/watch');
  assert.equal(url.search, '');
  assert.equal(url.hash, '#code=12345678');
  assert.match(message.html, /12:00:00 GMT/);
  assert.doesNotMatch(message.subject, /12345678/);
});

test('email invitations validate one recipient and screen invitations require eight digits', () => {
  for (const email of ['bad', 'a@example.com,b@example.com', 'a@example.com\r\nBcc: b@example.com']) {
    assert.ok(screenInviteSchema.validate({ email, code: '12345678' }).error);
    assert.ok(publicShareSchema.validate({ email }).error);
  }
  const email = 'user@example.com';
  assert.ok(screenInviteSchema.validate({ email, code: '123' }).error);
  assert.equal(screenInviteSchema.validate({ email, code: '12345678' }).error, undefined);
  assert.equal(publicShareSchema.validate({ email }).error, undefined);
});

test('HTTP email delivery requires provider acceptance', async (t) => {
  const oldKey = config.resendApiKey;
  const oldFrom = config.smtp.from;
  const oldFetch = globalThis.fetch;
  t.after(() => {
    config.resendApiKey = oldKey;
    config.smtp.from = oldFrom;
    globalThis.fetch = oldFetch;
  });
  config.resendApiKey = 'local-test';
  config.smtp.from = 'sender@example.com';
  globalThis.fetch = async () => ({ ok: false });
  await assert.rejects(deliverEmail({}), /rejected/);
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ id: 'accepted' }) });
  await deliverEmail({ to: 'recipient@example.com' });
});

test('SMTP is configured only when every required setting is present', () => {
  assert.equal(isSmtpConfigured({
    host: 'smtp.example.com',
    user: 'sender@example.com',
    password: 'app-password',
    from: 'sender@example.com'
  }), true);
  assert.equal(isSmtpConfigured({
    host: 'smtp.example.com',
    user: 'sender@example.com',
    password: '',
    from: 'sender@example.com'
  }), false);
});

test('share email includes the selected permission and secure invitation link', () => {
  const message = buildShareEmailMessage({
    to: 'recipient@example.com',
    inviterName: 'Alex',
    resourceName: 'Project plan.pdf',
    permission: 'editor',
    url: 'https://cloudspace.example/invite/secure-token',
    invitation: true
  });

  assert.equal(message.to, 'recipient@example.com');
  assert.match(message.subject, /Alex shared "Project plan\.pdf"/);
  assert.match(message.text, /invited you to edit/);
  assert.match(message.text, /https:\/\/cloudspace\.example\/invite\/secure-token/);
  assert.match(message.html, /This invitation expires in 7 days/);
});

test('share email escapes resource names and removes header newlines', () => {
  const message = buildShareEmailMessage({
    to: 'recipient@example.com',
    inviterName: 'Alex\r\nBcc: other@example.com',
    resourceName: '<report>.pdf',
    permission: 'viewer',
    url: 'https://cloudspace.example/shared-with-me',
    invitation: false
  });

  assert.doesNotMatch(message.subject, /\r|\n/);
  assert.match(message.text, /viewer access/);
  assert.match(message.html, /&lt;report&gt;\.pdf/);
  assert.doesNotMatch(message.html, /<report>/);
});
