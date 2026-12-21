import { createHmac } from 'node:crypto';

export function relayUrls(env = process.env) {
  if (!env.TURN_SHARED_SECRET?.trim()) return [];
  return (env.TURN_URLS || '').split(',').map(url => url.trim())
    .filter(url => /^turns?:(?:[\w.-]+|\[[a-f\d:]+\])(?::\d{1,5})?(?:\?transport=(?:tcp|udp))?$/i.test(url));
}

// coturn REST credentials expire after the 15-minute session plus clock skew.
export function iceServers(sessionId, env = process.env, now = Date.now()) {
  const servers = [{ urls: 'stun:stun.l.google.com:19302' }];
  const urls = relayUrls(env);
  if (urls.length) {
    const username = Math.floor(now / 1000) + 1200 + ':' + sessionId;
    const credential = createHmac('sha1', env.TURN_SHARED_SECRET.trim()).update(username).digest('base64');
    servers.push({ urls, username, credential });
  }
  return servers;
}
