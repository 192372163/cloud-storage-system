import { test } from 'node:test';
import assert from 'node:assert/strict';
import { managedTurnConfigured, sessionIceServers } from '../services/ice.js';
import { peerRoute } from '../src/utils/peerRoute.js';

const env = { TURN_KEY_ID: 'example', TURN_KEY_API_TOKEN: 'server-only' };
test('managed TURN requests short-lived credentials and filters the response', async () => {
  let request;
  const urls = ['turn:turn.cloudflare.com:3478?transport=udp','turns:turn.cloudflare.com:443?transport=tcp'];
  const servers = await sessionIceServers('id', env, async (url, options) => {
    request = { url, options };
    return Response.json({ iceServers: [{ urls: ['stun:example.org'] },
      { urls: [...urls, 'turn:other.net'], username: 'short', credential: 'temporary', extra: 'server-only' }] });
  });
  assert.equal(request.url, 'https://rtc.live.cloudflare.com/v1/turn/keys/example/credentials/generate-ice-servers');
  assert.equal(request.options.headers.Authorization, 'Bearer server-only');
  assert.equal(JSON.parse(request.options.body).ttl, 1200);
  assert.deepEqual(servers.slice(1), [{ urls, username: 'short', credential: 'temporary' }]);
});
test('provider failures preserve direct pairing and coturn takes precedence', async () => {
  assert.equal(managedTurnConfigured({ TURN_KEY_ID: 'example' }), false);
  for (const request of [async () => { throw Error(); }, async () => new Response(null,{status:401}),
    async () => Response.json({ iceServers: [] })]) {
    assert.equal((await sessionIceServers('id', env, request)).length, 1);
  }
  let called = false;
  const servers = await sessionIceServers('id', {...env, TURN_URLS:'turn:relay.example.org', TURN_SHARED_SECRET:'example'}, () => { called = true; });
  assert.equal(called, false);
  assert.equal(servers.length, 2);
});
test('route display checks the selected pair and never guesses a missing route', () => {
  const stats = new Map([['t',{type:'transport',selectedCandidatePairId:'p'}],
    ['p',{localCandidateId:'l',remoteCandidateId:'r'}],['l',{candidateType:'host'}]]);
  assert.equal(peerRoute(stats), '');
  stats.set('r',{candidateType:'relay'});
  assert.equal(peerRoute(stats), 'TURN relay');
  stats.set('r',{candidateType:'srflx'});
  assert.equal(peerRoute(stats), 'Direct connection');
});
