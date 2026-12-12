import { FieldPath, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getFirestore } from '../config/firebase.js';
import AppError from '../utils/AppError.js';

export const COLLECTIONS = Object.freeze({
  USERS: 'users',
  FOLDERS: 'folders',
  FILES: 'files',
  SHARES: 'shares',
  SCREEN_SHARES: 'screenShares',
  PURGE_JOBS: 'purgeJobs',
  ACTIVITY: 'activity'
});

export { FieldPath, FieldValue, Timestamp };

export function database() {
  return getFirestore();
}

function convertValue(value) {
  if (value instanceof Timestamp) return value.toDate();
  if (Array.isArray(value)) return value.map(convertValue);
  if (value && typeof value === 'object' && value.constructor === Object) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, convertValue(item)]));
  }
  return value;
}

export function documentData(snapshot) {
  return { ...convertValue(snapshot.data()), id: snapshot.id };
}

export async function getDocument(collectionName, documentId, message = 'Resource not found') {
  const snapshot = await database().collection(collectionName).doc(documentId).get();
  if (!snapshot.exists) throw new AppError(message, 404, 'RESOURCE_NOT_FOUND');
  return documentData(snapshot);
}

export async function commitInChunks(items, writeChunk, chunkSize = 400) {
  for (let index = 0; index < items.length; index += chunkSize) {
    const batch = database().batch();
    for (const item of items.slice(index, index + chunkSize)) {
      writeChunk(batch, item);
    }
    await batch.commit();
  }
}

export function firestoreDate(value) {
  return value ? Timestamp.fromDate(new Date(value)) : null;
}

export function asIso(value) {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  return value;
}
