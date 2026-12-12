import test from 'node:test';
import assert from 'node:assert/strict';
import {
  updateProfileSchema,
  searchSchema,
  resourceParamSchema,
  uploadSchema,
  pairScreenShareSchema,
  hostScreenSignalSchema,
  viewerScreenSignalSchema
} from '../validators/schemas.js';

test('profile validation requires a bounded non-empty display name', () => {
  assert.equal(updateProfileSchema.validate({ name: 'Alex' }).error, undefined);
  assert.ok(updateProfileSchema.validate({ name: ' ' }).error);
  assert.ok(updateProfileSchema.validate({ name: 'A'.repeat(101) }).error);
});

test('search validates a Firestore cursor and defaults bounded cursor pagination', () => {
  const defaults = searchSchema.validate({});
  assert.equal(defaults.error, undefined);
  assert.equal(defaults.value.limit, 20);
  assert.equal(defaults.value.cursor, undefined);

  assert.equal(searchSchema.validate({ name: 'File', cursor: 'firestore_doc-1' }).error, undefined);
  assert.ok(searchSchema.validate({ cursor: 'bad/cursor' }).error);
  assert.ok(searchSchema.validate({ limit: 101 }).error);
  assert.ok(searchSchema.validate({ from: '2025-01-02', to: '2025-01-01' }).error);
});

test('upload and resource schemas accept supported Firestore ID shapes only', () => {
  assert.equal(uploadSchema.validate({ folderId: null }).error, undefined);
  assert.ok(uploadSchema.validate({ folderId: 'bad/id' }).error);
  assert.equal(
    resourceParamSchema.validate({
      resourceType: 'file',
      resourceId: 'firestore_doc-1'
    }).error,
    undefined
  );
  assert.ok(resourceParamSchema.validate({
    resourceType: 'user',
    resourceId: 'firestore_doc-1'
  }).error);
});

test('screen-share pairing requires an eight-digit code', () => {
  assert.equal(pairScreenShareSchema.validate({ code: '01234567' }).error, undefined);
  assert.ok(pairScreenShareSchema.validate({ code: '1234567' }).error);
  assert.ok(pairScreenShareSchema.validate({ code: '1234abcd' }).error);
});

test('screen-share signaling accepts only role-appropriate SDP descriptions and ICE candidates', () => {
  assert.equal(hostScreenSignalSchema.validate({
    type: 'offer',
    payload: { type: 'offer', sdp: 'v=0' }
  }).error, undefined);
  assert.ok(hostScreenSignalSchema.validate({
    type: 'answer',
    payload: { type: 'answer', sdp: 'v=0' }
  }).error);
  assert.equal(viewerScreenSignalSchema.validate({
    type: 'candidate',
    payload: { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0 }
  }).error, undefined);
  assert.ok(viewerScreenSignalSchema.validate({
    type: 'offer',
    payload: { type: 'offer', sdp: 'v=0' }
  }).error);
});
