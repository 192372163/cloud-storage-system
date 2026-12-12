import test from 'node:test';
import assert from 'node:assert/strict';
import { profile } from '../controllers/auth.controller.js';

test('profile returns the profile populated by authentication middleware', async () => {
  const expectedProfile = { id: 'user-1', storageUsed: 0, storageLimit: 1024 };
  const response = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };

  await profile({ profile: expectedProfile }, response, (error) => {
    throw error;
  });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body.data, expectedProfile);
});
