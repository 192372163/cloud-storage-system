import test from 'node:test';
import assert from 'node:assert/strict';
import { whatsappShareUrl, whatsappUrl } from '../src/utils/driveCommands.js';

const publicShare = { token: 'example', permission: 'viewer', url: 'https://drive.example/s/example' };
for (const [type, url] of [['folder', publicShare.url], ['file', 'https://api.example/api/v1/shares/public/example/download/file1']]) {
  test('WhatsApp prepares a ' + type + ' draft without selecting a recipient', () => {
    const name = 'Notes & photos #1 + తెలుగు';
    const draft = new URL(whatsappShareUrl(name, { ...publicShare, url }));
    assert.equal(draft.origin + draft.pathname, 'https://wa.me/');
    assert.deepEqual([...draft.searchParams.keys()], ['text']);
    assert.equal(draft.searchParams.get('text'), name + '\nView-only link\n' + url);
  });
}
test('WhatsApp respects actual expiry and retains the voice assistant default', () => {
  const date = new Date(Date.now() + 3 * 86400000);
  const draft = whatsappShareUrl('Notes', { ...publicShare, expiresAt: date.toISOString() });
  assert.ok(new URL(draft).searchParams.get('text').includes(date.toUTCString()));
  assert.match(new URL(whatsappUrl('Notes', publicShare.url)).searchParams.get('text'), /24 hours/);
});
test('WhatsApp excludes private, missing and expired shares', () => {
  for (const override of [{token:null}, {url:null}, {sharedWithUid:'private'}, {permission:'editor'}, {expiresAt:'invalid'}, {expiresAt:'2000-01-01'}]) {
    assert.equal(whatsappShareUrl('Notes', {...publicShare, ...override}), null);
  }
  assert.equal(whatsappShareUrl('Notes', null), null);
});
