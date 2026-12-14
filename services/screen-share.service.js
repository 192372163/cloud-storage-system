import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { config } from '../config/env.js';
import { buildScreenEmail, deliverEmail, emailConfigured } from './email.service.js';
import AppError from '../utils/AppError.js';
import { COLLECTIONS, database, documentData, Timestamp } from './firestore.service.js';

const SESSION_LIFETIME_MS = 15 * 60 * 1000;

function hash(value) {
  return createHash('sha256').update(value).digest('hex');
}

function sessionReference(sessionId) {
  return database().collection(COLLECTIONS.SCREEN_SHARES).doc(sessionId);
}

export function relayConfigured(settings = config) {
  if (settings.turnKeyId || settings.turnKeyToken) return Boolean(settings.turnKeyId && settings.turnKeyToken);
  return Boolean(settings.turnUrls.length && settings.turnSharedSecret);
}

export async function iceServersFor(sessionId, settings = config, request = fetch) {
  const iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
  if (settings.turnKeyId || settings.turnKeyToken) {
    if (!relayConfigured(settings)) {
      throw new AppError('Set both Cloudflare TURN credentials on the API server.', 503, 'TURN_NOT_CONFIGURED');
    }
    try {
      const key = encodeURIComponent(settings.turnKeyId);
      const response = await request(`https://rtc.live.cloudflare.com/v1/turn/keys/${key}/credentials/generate-ice-servers`, {
        method: 'POST',
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + settings.turnKeyToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: 1200 }),
        signal: AbortSignal.timeout(8000)
      });
      if (!response.ok) throw new Error('TURN request rejected');
      const result = await response.json();
      for (const server of result.iceServers) {
        const { username, credential } = server;
        if (!username || !credential) continue;
        const urls = [server.urls].flat().filter(url =>
          typeof url === 'string' && /^turns?:/.test(url) && !/:53(?:\?|$)/.test(url));
        if (urls.length) iceServers.push({ urls, username, credential });
      }
      if (iceServers.length === 1) throw new Error('Missing TURN endpoints');
      return iceServers;
    } catch {
      throw new AppError('Could not obtain Cloudflare TURN credentials. Check the server settings and retry.', 503, 'TURN_UNAVAILABLE');
    }
  }
  if (!settings.turnUrls.length && !settings.turnSharedSecret) return iceServers;
  if (!relayConfigured(settings)) {
    throw new AppError('Configure both TURN_URLS and TURN_SHARED_SECRET to enable TURN', 503, 'TURN_NOT_CONFIGURED');
  }
  const username = `${Math.floor(Date.now() / 1000) + 20 * 60}:${sessionId}`;
  const credential = createHmac('sha1', settings.turnSharedSecret).update(username).digest('base64');
  iceServers.push({ urls: settings.turnUrls, username, credential });
  return iceServers;
}

function assertActive(session) {
  if (
    session.status === 'ended'
    || !session.expiresAt
    || new Date(session.expiresAt) <= new Date()
  ) {
    throw new AppError('This screen share has ended or expired', 410, 'SCREEN_SHARE_ENDED');
  }
}

async function getSession(sessionId) {
  const snapshot = await sessionReference(sessionId).get();
  if (!snapshot.exists) throw new AppError('Screen share not found', 404, 'SCREEN_SHARE_NOT_FOUND');
  const session = documentData(snapshot);
  assertActive(session);
  return { ref: snapshot.ref, session };
}

function verifyViewerToken(session, token) {
  if (!token || !session.viewerTokenHash) {
    throw new AppError('Pair with the screen share code first', 401, 'SCREEN_SHARE_UNPAIRED');
  }
  const expected = Buffer.from(session.viewerTokenHash, 'hex');
  const actual = Buffer.from(hash(token), 'hex');
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new AppError('Screen share access token is invalid', 401, 'SCREEN_SHARE_UNPAIRED');
  }
}

export async function createScreenShare(ownerId) {
  const db = database();
  let code;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    code = String(randomInt(10_000_000, 100_000_000));
    const existing = await db.collection(COLLECTIONS.SCREEN_SHARES)
      .where('pairCodeHash', '==', hash(code))
      .limit(1)
      .get();
    if (existing.empty) break;
    code = null;
  }
  if (!code) throw new AppError('Could not create a pairing code. Please try again.', 503, 'SCREEN_SHARE_UNAVAILABLE');

  const sessionId = randomBytes(16).toString('hex');
  const iceServers = await iceServersFor(sessionId);
  const createdAt = Timestamp.now();
  const expiresAt = Timestamp.fromDate(new Date(Date.now() + SESSION_LIFETIME_MS));
  await sessionReference(sessionId).create({
    ownerId,
    pairCodeHash: hash(code),
    viewerTokenHash: null,
    status: 'waiting',
    sequence: 0,
    createdAt,
    expiresAt
  });
  return { sessionId, code, expiresAt: expiresAt.toDate(), iceServers };
}

export async function pairScreenShare(code) {
  const db = database();
  const matches = await db.collection(COLLECTIONS.SCREEN_SHARES)
    .where('pairCodeHash', '==', hash(code))
    .limit(1)
    .get();
  if (matches.empty) throw new AppError('That pairing code is invalid or expired', 404, 'SCREEN_SHARE_CODE_INVALID');

  const ref = matches.docs[0].ref;
  const match = documentData(matches.docs[0]);
  assertActive(match);
  if (match.status !== 'waiting') throw new AppError('This screen share already has a viewer', 409, 'SCREEN_SHARE_ALREADY_PAIRED');
  const iceServers = await iceServersFor(ref.id);
  const viewerToken = randomBytes(32).toString('hex');
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) throw new AppError('Screen share not found', 404, 'SCREEN_SHARE_NOT_FOUND');
    const session = documentData(snapshot);
    assertActive(session);
    if (session.status !== 'waiting' || session.viewerTokenHash) {
      throw new AppError('This screen share already has a viewer', 409, 'SCREEN_SHARE_ALREADY_PAIRED');
    }
    transaction.update(ref, {
      status: 'paired',
      viewerTokenHash: hash(viewerToken),
      pairedAt: Timestamp.now()
    });
  });
  return { sessionId: ref.id, viewerToken, iceServers };
}

async function requireOwner(sessionId, ownerId) {
  const result = await getSession(sessionId);
  if (result.session.ownerId !== ownerId) {
    throw new AppError('You do not own this screen share', 403, 'FORBIDDEN');
  }
  return result;
}

export async function inviteViewer(sessionId, ownerId, { email, code }) {
  const { session } = await requireOwner(sessionId, ownerId);
  if (session.status !== 'waiting' || session.pairCodeHash !== hash(code)) {
    throw new AppError('The pairing code is no longer available.', 409, 'CODE_UNAVAILABLE');
  }
  if (!emailConfigured()) return { emailSent: false };
  try {
    await deliverEmail(buildScreenEmail({ to: email, code, expiresAt: session.expiresAt }));
    return { emailSent: true };
  } catch {
    throw new AppError('Email could not be sent. Copy the invitation link instead.', 502, 'EMAIL_FAILED');
  }
}

async function requireViewer(sessionId, viewerToken) {
  const result = await getSession(sessionId);
  verifyViewerToken(result.session, viewerToken);
  return result;
}

async function publishSignal(ref, sender, type, payload) {
  await database().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) throw new AppError('Screen share not found', 404, 'SCREEN_SHARE_NOT_FOUND');
    const session = documentData(snapshot);
    assertActive(session);
    const sequence = (session.sequence || 0) + 1;
    const signalRef = ref.collection('signals').doc(String(sequence).padStart(10, '0'));
    transaction.create(signalRef, { sequence, sender, type, payload, createdAt: Timestamp.now() });
    transaction.update(ref, { sequence });
  });
}

export async function sendOwnerSignal(sessionId, ownerId, type, payload) {
  const { ref } = await requireOwner(sessionId, ownerId);
  await publishSignal(ref, 'owner', type, payload);
}

export async function sendViewerSignal(sessionId, viewerToken, type, payload) {
  const { ref } = await requireViewer(sessionId, viewerToken);
  await publishSignal(ref, 'viewer', type, payload);
}

async function listSignals(sessionId, after, sender, authorize) {
  const { ref, session } = await authorize(sessionId);
  const snapshots = await ref.collection('signals')
    .where('sequence', '>', after)
    .orderBy('sequence')
    .limit(100)
    .get();
  const signals = snapshots.docs.map(documentData);
  return {
    status: session.status,
    events: signals.filter((signal) => signal.sender === sender)
      .map(({ sequence, type, payload }) => ({ sequence, type, payload })),
    nextSequence: signals.at(-1)?.sequence || after
  };
}

export async function getOwnerSignals(sessionId, ownerId, after) {
  return listSignals(sessionId, after, 'viewer', (id) => requireOwner(id, ownerId));
}

export async function getViewerSignals(sessionId, viewerToken, after) {
  return listSignals(sessionId, after, 'owner', (id) => requireViewer(id, viewerToken));
}

export async function endScreenShare(sessionId, ownerId) {
  const { ref } = await requireOwner(sessionId, ownerId);
  await ref.update({ status: 'ended', endedAt: Timestamp.now() });
}
