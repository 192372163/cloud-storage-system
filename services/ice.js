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

export function managedTurnConfigured(env = process.env) {
  return /^[a-z0-9_-]+$/i.test(env.TURN_KEY_ID?.trim() || '') && Boolean(env.TURN_KEY_API_TOKEN?.trim());
}

export async function sessionIceServers(sessionId, env = process.env, request = fetch) {
  const fallback = iceServers(sessionId, env);
  if (fallback.length > 1 || !managedTurnConfigured(env)) return fallback;
  try {
    const response = await request(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID.trim()}/credentials/generate-ice-servers`,
      {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(4000),
        headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN.trim()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: 1200 })
      }
    );
    if (!response.ok) throw new Error();
    const { iceServers: issued } = await response.json();
    const relays = [];
    for (const entry of issued) {
      if (typeof entry?.username !== 'string' || !entry.username ||
          typeof entry.credential !== 'string' || !entry.credential) continue;
      const urls = [entry.urls].flat().filter(url => typeof url === 'string' &&
        /^turns?:turn\.cloudflare\.com:(3478|5349|443|80)(\?transport=(tcp|udp))?$/i.test(url));
      if (urls.length) relays.push({ urls, username: entry.username, credential: entry.credential });
    }
    if (relays.length) return [...fallback, ...relays];
  } catch {
    // Never log provider responses or bearer credentials.
  }
  console.warn('TURN credentials unavailable. Falling back to direct screen sharing.');
  return fallback;
}
