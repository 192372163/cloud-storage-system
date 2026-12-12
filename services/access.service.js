import AppError from '../utils/AppError.js';
import { COLLECTIONS, database, documentData } from './firestore.service.js';

function isShareActive(share) {
  if (!share.expiresAt) return true;
  const expiry = typeof share.expiresAt.toDate === 'function'
    ? share.expiresAt.toDate()
    : new Date(share.expiresAt);
  return expiry > new Date();
}

export async function getResource(resourceType, resourceId) {
  const collectionName = resourceType === 'file' ? COLLECTIONS.FILES : COLLECTIONS.FOLDERS;
  const snapshot = await database().collection(collectionName).doc(resourceId).get();
  if (!snapshot.exists || snapshot.data().isDeleted) {
    throw new AppError(`${resourceType} not found`, 404, 'RESOURCE_NOT_FOUND');
  }
  return documentData(snapshot);
}

async function activeFolderChain(folderId, ownerId) {
  const folders = [];
  const visited = new Set();
  let currentId = folderId;
  while (currentId) {
    if (visited.has(currentId)) throw new AppError('Folder hierarchy contains a cycle', 409, 'FOLDER_CYCLE');
    visited.add(currentId);
    const snapshot = await database().collection(COLLECTIONS.FOLDERS).doc(currentId).get();
    if (!snapshot.exists) break;
    const folder = documentData(snapshot);
    if (folder.ownerId !== ownerId || folder.isDeleted) break;
    folders.push(folder);
    currentId = folder.parentId;
  }
  return folders;
}

export async function resolvePermission(resourceType, resource, uid) {
  if (resource.ownerId === uid) return 'owner';
  const snapshot = await database().collection(COLLECTIONS.SHARES)
    .where('ownerId', '==', resource.ownerId)
    .where('sharedWithUid', '==', uid)
    .get();
  const grants = snapshot.docs.map(documentData).filter(isShareActive);
  let permission = null;
  for (const grant of grants) {
    if (grant.resourceId !== resource.id || grant.resourceType !== resourceType) continue;
    if (grant.permission === 'editor') return 'editor';
    permission = 'viewer';
  }

  const parentFolderId = resourceType === 'file' ? resource.folderId : resource.parentId;
  if (parentFolderId) {
    const ancestors = await activeFolderChain(parentFolderId, resource.ownerId);
    const ancestorIds = new Set(ancestors.map((folder) => folder.id));
    for (const grant of grants) {
      if (grant.resourceType !== 'folder' || !ancestorIds.has(grant.resourceId)) continue;
      if (grant.permission === 'editor') return 'editor';
      permission = 'viewer';
    }
  }
  return permission;
}

export async function requireAccess(resourceType, resourceId, uid, required = 'viewer') {
  const resource = await getResource(resourceType, resourceId);
  const permission = await resolvePermission(resourceType, resource, uid);
  if (!permission || (required === 'editor' && !['owner', 'editor'].includes(permission))) {
    throw new AppError('You do not have permission to access this resource', 403, 'FORBIDDEN');
  }
  return { resource, permission };
}
