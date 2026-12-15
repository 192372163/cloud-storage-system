import { shareDraft } from '../src/utils/shareDraft.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildShareEmailMessage, deliverEmail, isSmtpConfigured, sendShareEmail, usesTestSender } from '../services/email.service.js';
import { config } from '../config/env.js';
import { publicShareSchema } from '../validators/schemas.js';

test('Gmail and mail app drafts preserve addresses and links without adding headers', () => {
  const email = 'test+folder@example.com';
  const body = 'Edit\nhttps://example.com/invite/123?a=1&b=2';
  const draft = shareDraft(email, 'Reports & notes\r\nBcc: test', body);
  for (const link of [draft.gmail, draft.mail]) {
    const url = new URL(link);
    assert.equal(url.searchParams.get('body'), body);
    assert.equal(url.searchParams.get('to') || decodeURIComponent(url.pathname), email);
    assert.doesNotMatch(url.searchParams.get('su') || url.searchParams.get('subject'), /[\r\n]/);
  }
});

test('public link invitations validate one recipient', () => {
  for (const email of ['bad', 'a@example.com,b@example.com', 'a@example.com\r\nBcc: b@example.com']) {
    assert.ok(publicShareSchema.validate({ email }).error);
  }
  const email = 'user@example.com';
  assert.equal(publicShareSchema.validate({ email }).error, undefined);
});

test('Gmail sends one MIME invitation and keeps failed attempts private', async t => {
  const original = { gmail: config.gmail, resendApiKey: config.resendApiKey };
  const oldFetch = globalThis.fetch;
  t.after(() => { Object.assign(config, original); globalThis.fetch = oldFetch; });
  config.gmail = { clientId: 'app', clientSecret: 'secret', refreshToken: 'refresh', sender: 'drive@example.com' };
  config.resendApiKey = 'unused';
  const invitation = { to: 'recipient@example.com', inviterName: 'Alex', resourceName: 'Projects',
    permission: 'editor', invitation: true, url: 'https://example.com/invite/mock' };
  const requests = [];
  const replies = [
    { access_token: 'test-token' }, { id: 'accepted' }, { error: 'invalid_grant' },
    { access_token: 'test-token' }, { error: 'private details' }
  ];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, ...options });
    const body = replies.shift();
    return { ok: !body.error, status: body.error ? 403 : 200, json: async () => body };
  };
  assert.deepEqual(await sendShareEmail(invitation), { emailSent: true });
  assert.equal(requests[0].url, 'https://oauth2.googleapis.com/token');
  assert.equal(requests[0].body.get('refresh_token'), 'refresh');
  assert.equal(requests[1].url, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
  assert.equal(requests[1].headers.Authorization, 'Bearer test-token');
  const mime = Buffer.from(JSON.parse(requests[1].body).raw, 'base64url').toString();
  assert.match(mime, /From: CloudSpace <drive@example.com>/);
  assert.match(mime, /To: recipient@example.com/);
  assert.match(mime, /invited you to edit/);
  assert.ok(mime.includes(invitation.url));
  assert.doesNotMatch(mime, /secret|test-token|refresh/);
  assert.match((await sendShareEmail(invitation)).deliveryIssue, /Reconnect/);
  assert.equal(requests.length, 3);
  assert.match((await sendShareEmail(invitation)).deliveryIssue, /permission/);
  assert.equal(requests.length, 5);
});

test('HTTP email delivery requires provider acceptance', async (t) => {
  const oldGmail = config.gmail;
  config.gmail = {};
  t.after(() => { config.gmail = oldGmail; });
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
  globalThis.fetch = () => assert.fail('Test sender should be skipped');
  assert.deepEqual(await sendShareEmail(invitation), { emailSent: false });
  config.smtp.from = 'sender@example.com';
  for (const [status, expected] of [[403, /rejected/], [401, /authenticate/], [429, /sending limit/], [500, /rejected/]]) {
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
