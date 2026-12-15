import test from 'node:test';
import assert from 'node:assert/strict';
import { buildShareEmailMessage, deliverEmail, isSmtpConfigured, sendShareEmail, usesTestSender } from '../services/email.service.js';
import { config } from '../config/env.js';
import { publicShareSchema } from '../validators/schemas.js';

test('public link invitations validate one recipient', () => {
  for (const email of ['bad', 'a@example.com,b@example.com', 'a@example.com\r\nBcc: b@example.com']) {
    assert.ok(publicShareSchema.validate({ email }).error);
  }
  const email = 'user@example.com';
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
  const invitation = { to: 'test@example.com', resourceName: 'Test', permission: 'editor', invitation: true, url: 'https://example.com/invite/mock' };
  assert.deepEqual(await sendShareEmail(invitation), { emailSent: true });
  config.smtp.from = 'CloudSpace <onboarding@resend.dev>';
  assert.equal(usesTestSender(), true);
  for (const [status, expected] of [[403, /verified sending domain/], [401, /authenticate/], [429, /sending limit/], [500, /rejected/]]) {
    globalThis.fetch = async () => ({ ok: false, status, json: async () => ({ message: 'private details' }) });
    const result = await sendShareEmail(invitation);
    assert.equal(result.emailSent, false);
    assert.match(result.deliveryIssue, expected);
    assert.doesNotMatch(result.deliveryIssue, /private details/);
  }
  globalThis.fetch = async () => { throw new Error('network failure'); };
  assert.equal((await sendShareEmail(invitation)).emailSent, false);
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
