import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankFiles, searchTarget } from '../src/utils/driveSearch.js';
import { missingGmailSettings } from '../services/email.service.js';

test('search preserves its route and encodes special characters', () => {
  assert.equal(searchTarget('/ai-search', ' R&D '), '/ai-search?q=R%26D');
  assert.equal(searchTarget('/drive', 'report'), '/search?q=report');
  assert.equal(searchTarget('/ai-search', ''), '/ai-search');
  assert.equal(searchTarget('/search', ''), '/drive');
});

test('ranked search combines file name and summary, requires every term and prefers names', () => {
  const files = [{ name: 'plan', summary: 'cloud project' }, { name: 'cloud project.pdf' },
    { name: 'Cloud.txt', summary: 'PROJECT' }, { name: 'cloud only' }];
  assert.deepEqual(rankFiles(files, 'Cloud project'), [files[1], files[2], files[0]]);
  assert.deepEqual(rankFiles(files, 'unrelated'), []);
});

test('Gmail diagnostics report only missing setting names', () => {
  const gmail = { clientId: 'id', sender: 'sender@example.org', clientSecret: 'secret', refreshToken: 'token' };
  assert.deepEqual(missingGmailSettings(gmail), []);
  assert.deepEqual(missingGmailSettings({...gmail, sender:' ', refreshToken:undefined}),
    ['GMAIL_REFRESH_TOKEN', 'GMAIL_SENDER']);
});
