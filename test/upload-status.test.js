import test from 'node:test';
import assert from 'node:assert/strict';
import { uploadStatus } from '../src/utils/uploadStatus.js';
test('the upload tray never reports success for failed batches', () => {
  const failed = {status:'error'}, done = {status:'complete'}, busy = {status:'uploading'};
  assert.equal(uploadStatus([failed]), '1 upload failed');
  assert.equal(uploadStatus([done, failed, failed]), '2 uploads failed');
  assert.equal(uploadStatus([busy, failed]), 'Uploading 1 file · 1 upload failed');
  assert.equal(uploadStatus([done]), 'Uploads complete');
});
