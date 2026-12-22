import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearAuthReturnTo,
  consumeGoogleAttempt,
  googleLogin,
  getAuthErrorMessage,
  getStoredAuthReturnTo,
  isEmbeddedFrame,
  storeAuthReturnTo
} from '../src/utils/auth.js';

test('Google popup auth errors have actionable messages', () => {
  assert.match(getAuthErrorMessage({ code: 'auth/popup-blocked' }), /allow pop-?ups/i);
  assert.match(getAuthErrorMessage({ code: 'auth/unauthorized-domain' }), /authorized domains/i);
  assert.match(getAuthErrorMessage({ code: 'auth/popup-closed-by-user' }), /cancelled/i);
});

test('iframe detection identifies embedded browser contexts', () => {
  assert.equal(isEmbeddedFrame({ top: {}, self: {} }), true);
  const context = {};
  assert.equal(isEmbeddedFrame({ top: context, self: context }), false);
});

function mockStorage(t) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original);
    else delete globalThis.sessionStorage;
  });
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, writable: true });
  globalThis.sessionStorage = {
    values: new Map(),
    getItem(key) { return this.values.get(key) || null; },
    setItem(key, value) { this.values.set(key, value); },
    removeItem(key) { this.values.delete(key); }
  };
}

test('blocked Google popup falls back once and preserves the destination', async (t) => {
  mockStorage(t);
  const blocked = async () => { throw { code: 'auth/popup-blocked' }; };
  let redirects = 0;
  await googleLogin(blocked, () => ++redirects, '/recent');
  assert.equal(redirects, 1);
  assert.equal(getStoredAuthReturnTo(), '/recent');
  assert.equal(consumeGoogleAttempt(), true);
  assert.equal(consumeGoogleAttempt(), false);
  await assert.rejects(googleLogin(blocked, async () => { throw Error('offline'); }, '/recent'), /offline/);
  assert.equal(consumeGoogleAttempt(), false);
  assert.equal(getStoredAuthReturnTo(), '/drive');
});

test('successful and cancelled popups never redirect', async () => {
  const unexpected = () => assert.fail('Unexpected redirect');
  assert.equal(await googleLogin(async () => 'ok', unexpected), 'ok');
  const cancelled = { code: 'auth/popup-closed-by-user' };
  await assert.rejects(googleLogin(async () => { throw cancelled; }, unexpected), cancelled);
});

test('auth return paths are stored and validated', (t) => {
  mockStorage(t);
  storeAuthReturnTo('/shared-with-me');
  assert.equal(getStoredAuthReturnTo(), '/shared-with-me');
  clearAuthReturnTo();
  assert.equal(getStoredAuthReturnTo('/drive'), '/drive');
  storeAuthReturnTo('https://evil.example');
  assert.equal(getStoredAuthReturnTo('/drive'), '/drive');
  for (const path of ['//example.org', '/\\example.org', '/\n/example.org']) {
    storeAuthReturnTo('/invite/abc');
    storeAuthReturnTo(path);
    assert.equal(getStoredAuthReturnTo(), '/drive');
  }
  storeAuthReturnTo('/invite/abc?view=shared#details');
  assert.equal(getStoredAuthReturnTo(), '/invite/abc?view=shared#details');
  assert.equal(getStoredAuthReturnTo(), '/invite/abc?view=shared#details');
});

test('blocked browser storage does not break login or cleanup', (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original);
    else delete globalThis.sessionStorage;
  });
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    get() { throw new Error('Storage disabled'); }
  });
  storeAuthReturnTo('/invite/abc');
  assert.equal(getStoredAuthReturnTo(), '/drive');
  clearAuthReturnTo();
});
