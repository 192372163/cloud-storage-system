import test from 'node:test';
import assert from 'node:assert/strict';
import { buildShareEmailMessage, isSmtpConfigured } from '../services/email.service.js';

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
