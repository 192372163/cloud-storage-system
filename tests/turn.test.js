import test from 'node:test';
import assert from 'node:assert/strict';
import { iceServersFor, relayConfigured } from '../services/screen-share.service.js';

const cloud = { turnKeyId: 'test-id', turnKeyToken: 'server-only' };

test('Cloudflare issues temporary relay credentials separately for each peer', async () => {
  let calls = 0;
  const request = async (url, options) => {
    assert.equal(url, 'https://rtc.live.cloudflare.com/v1/turn/keys/test-id/credentials/generate-ice-servers');
    assert.equal(options.headers.Authorization, 'Bearer server-only');
    assert.equal(options.method, 'POST');
    assert.equal(JSON.parse(options.body).ttl, 1200);
    calls++;
    return { ok: true, json: async () => ({ iceServers: [
      { urls: ['stun:stun.cloudflare.com:3478'] },
      { urls: ['turn:turn.cloudflare.com:53?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'],
        username: 'temporary-' + calls, credential: 'temporary-password', extra: 'server-only' }
    ] }) };
  };
  assert.equal(relayConfigured(cloud), true);
  const host = await iceServersFor('session', cloud, request);
  const viewer = await iceServersFor('session', cloud, request);
  assert.notEqual(host[1].username, viewer[1].username);
  assert.deepEqual(host[1].urls, ['turns:turn.cloudflare.com:443?transport=tcp']);
  assert.ok(!JSON.stringify(host).includes(cloud.turnKeyToken));
});

test('missing, invalid and rejected Cloudflare credentials fail without leaking secrets', async () => {
  assert.equal(relayConfigured({ turnKeyId: 'id' }), false);
  await assert.rejects(iceServersFor('test', { turnKeyId: 'id' }), { code: 'TURN_NOT_CONFIGURED' });
  for (const request of [
    async () => ({ ok: false }),
    async () => ({ ok: true, json: async () => ({ iceServers: [] }) }),
    async () => { throw Error(cloud.turnKeyToken); }
  ]) {
    await assert.rejects(iceServersFor('test', cloud, request),
      error => error.code === 'TURN_UNAVAILABLE' && !error.message.includes(cloud.turnKeyToken));
  }
});

test('direct connections and shared-secret TURN remain available', async () => {
  const direct = { turnUrls: [] };
  assert.equal(relayConfigured(direct), false);
  assert.equal((await iceServersFor('test', direct)).length, 1);
  const servers = await iceServersFor('test', { turnUrls: ['turn:example.org:3478'], turnSharedSecret: 'secret' });
  assert.match(servers[1].username, /:test$/);
  assert.ok(servers[1].credential);
});
