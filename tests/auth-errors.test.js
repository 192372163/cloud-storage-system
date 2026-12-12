import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearAuthReturnTo,
  getAuthErrorMessage,
  getStoredAuthReturnTo,
  isEmbeddedFrame,
  storeAuthReturnTo
} from '../src/utils/auth.js';

test('Google popup auth errors have actionable messages', () => {
  assert.match(getAuthErrorMessage({ code: 'auth/popup-blocked' }), /allow popups/i);
  assert.match(getAuthErrorMessage({ code: 'auth/unauthorized-domain' }), /authorized domains/i);
  assert.match(getAuthErrorMessage({ code: 'auth/popup-closed-by-user' }), /cancelled/i);
});

test('iframe detection identifies embedded browser contexts', () => {
  assert.equal(isEmbeddedFrame({ top: {}, self: {} }), true);
  const context = {};
  assert.equal(isEmbeddedFrame({ top: context, self: context }), false);
});

test('auth return paths are stored and validated', () => {
  globalThis.sessionStorage = {
    values: new Map(),
    getItem(key) { return this.values.get(key) || null; },
    setItem(key, value) { this.values.set(key, value); },
    removeItem(key) { this.values.delete(key); }
  };
  storeAuthReturnTo('/shared-with-me');
  assert.equal(getStoredAuthReturnTo(), '/shared-with-me');
  clearAuthReturnTo();
  assert.equal(getStoredAuthReturnTo('/drive'), '/drive');
  storeAuthReturnTo('https://evil.example');
  assert.equal(getStoredAuthReturnTo('/drive'), '/drive');
});
