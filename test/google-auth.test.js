import test from 'node:test';
import assert from 'node:assert/strict';
import { googleLogin, googleRedirectSupported, getAuthErrorMessage, consumeGoogleAttempt, getStoredAuthReturnTo } from '../src/utils/auth.js';

const site = { host: 'cloud-storage-system-one.vercel.app', protocol: 'https:' };
const blocked = Object.assign(new Error('blocked'), { code: 'auth/popup-blocked' });

test('redirect fallback is limited to top-level same-origin HTTPS', () => {
  assert.equal(googleRedirectSupported('project.firebaseapp.com', site, false), false);
  assert.equal(googleRedirectSupported(site.host, site, true), false);
  assert.equal(googleRedirectSupported(site.host, {...site,protocol:'http:'},false),false);
  assert.equal(googleRedirectSupported(site.host, site, false), true);
});
test('blocked cross-site popup keeps the login page and returns actionable guidance', async () => {
  await assert.rejects(googleLogin(async () => { throw blocked; }, null, '/drive'), blocked);
  assert.match(getAuthErrorMessage(blocked), /Allow pop-ups/);
  assert.equal(consumeGoogleAttempt(), false);
});
test('popup succeeds without redirect and cancellation does not retry', async () => {
  const unexpected = () => assert.fail('unexpected redirect');
  assert.equal(await googleLogin(() => Promise.resolve('user'), unexpected), 'user');
  await assert.rejects(googleLogin(async () => { throw Object.assign(new Error('cancelled'), {code:'auth/popup-closed-by-user'}); }, unexpected), /cancelled/);
});
test('same-origin redirect retains local invitation and consumes the attempt only once', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
  const map = new Map();
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{
    getItem:k=>map.get(k), setItem:(k,v)=>map.set(k,v), removeItem:k=>map.delete(k)
  }});
  try {
    await googleLogin(async()=>{throw blocked;},async()=>{},'/invite/sample');
    assert.equal(getStoredAuthReturnTo(),'/invite/sample');
    assert.equal(consumeGoogleAttempt(),true);
    assert.equal(consumeGoogleAttempt(),false);
    await assert.rejects(googleLogin(async()=>{throw blocked;},async()=>{throw new Error('network');},'/drive'),/network/);
    assert.equal(consumeGoogleAttempt(),false);
    assert.equal(getStoredAuthReturnTo('/fallback'),'/fallback');
  } finally {
    if (previous) Object.defineProperty(globalThis,'sessionStorage',previous);
    else delete globalThis.sessionStorage;
  }
});
