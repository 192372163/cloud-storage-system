import { effectiveLimit, baseLimit } from './billing.service.js';
import { config } from '../config/env.js';
import { COLLECTIONS, database, documentData, FieldValue, Timestamp } from './firestore.service.js';
import AppError from '../utils/AppError.js';

function profileFromSnapshot(snapshot) {
  const profile = documentData(snapshot);
  return { ...profile, includedStorage: baseLimit(profile), storageLimit: effectiveLimit(profile) };
}

export async function ensureProfile(identity) {
  const db = database();
  const profileRef = db.collection(COLLECTIONS.USERS).doc(identity.uid);
  const current = await profileRef.get();
  if (current.exists) {
    const data = current.data();
    const changes = {};
    if (identity.email && data.email !== identity.email) changes.email = identity.email;
    if (identity.name && !data.name) changes.name = identity.name;
    if (typeof data.storageUsed !== 'number') changes.storageUsed = 0;
    if (data.storageLimit !== baseLimit(data)) changes.storageLimit = baseLimit(data);
    if (Object.keys(changes).length) {
      changes.updatedAt = FieldValue.serverTimestamp();
      await profileRef.update(changes);
      return profileFromSnapshot(await profileRef.get());
    }
    return profileFromSnapshot(current);
  }

  await db.runTransaction(async (transaction) => {
    const latest = await transaction.get(profileRef);
    if (!latest.exists) {
      transaction.create(profileRef, {
        name: identity.name || identity.email?.split('@')[0] || 'User',
        email: identity.email || null,
        storageUsed: 0,
        storageLimit: config.storageLimitBytes,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now()
      });
    }
  });
  return profileFromSnapshot(await profileRef.get());
}

export async function getProfile(uid) {
  const profile = await database().collection(COLLECTIONS.USERS).doc(uid).get();
  if (!profile.exists) throw new AppError('User profile not found', 404, 'PROFILE_NOT_FOUND');
  return profileFromSnapshot(profile);
}

export async function updateProfile(uid, { name }) {
  const profileRef = database().collection(COLLECTIONS.USERS).doc(uid);
  await database().runTransaction(async (transaction) => {
    const profile = await transaction.get(profileRef);
    if (!profile.exists) throw new AppError('User profile not found', 404, 'PROFILE_NOT_FOUND');
    transaction.update(profileRef, {
      name,
      updatedAt: FieldValue.serverTimestamp()
    });
  });
  return getProfile(uid);
}
