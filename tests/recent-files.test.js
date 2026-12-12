import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeRecentFiles } from '../services/file.service.js';

test('recent files include uploads that have never been opened', () => {
  const uploaded = { id: 'new-upload', createdAt: new Date('2026-12-09T08:00:00Z'), lastAccessedAt: null };
  const result = mergeRecentFiles([], [uploaded], 20);

  assert.deepEqual(result, [uploaded]);
});

test('recent files deduplicate accessed uploads and sort by latest activity', () => {
  const olderUpload = { id: 'older', createdAt: new Date('2026-12-08T08:00:00Z'), lastAccessedAt: null };
  const openedUpload = { id: 'opened', createdAt: new Date('2026-12-07T08:00:00Z'), lastAccessedAt: new Date('2026-12-09T08:00:00Z') };
  const result = mergeRecentFiles([openedUpload], [olderUpload, openedUpload], 20);

  assert.deepEqual(result.map((file) => file.id), ['opened', 'older']);
});
