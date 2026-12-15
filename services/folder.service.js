import AppError from '../utils/AppError.js';
import {
  COLLECTIONS,
  commitInChunks,
  database,
  documentData,
  FieldValue,
  Timestamp
} from './firestore.service.js';
import { publicFile } from './file.service.js';
import * as storageService from './storage.service.js';
import { requireAccess } from './access.service.js';

async function assertParent(parentId, actorUid) {
  if (!parentId) return null;
  const { resource } = await requireAccess('folder', parentId, actorUid, 'editor');
  return resource;
}

async function collectFolderTree(ownerId, rootId) {
  const folderIds = [rootId];
  const queue = [rootId];
  const visited = new Set([rootId]);
  while (queue.length) {
    const parents = queue.splice(0, 25);
    for (const parentId of parents) {
      const children = await database().collection(COLLECTIONS.FOLDERS)
        .where('ownerId', '==', ownerId)
        .where('parentId', '==', parentId)
        .get();
      for (const child of children.docs) {
        if (visited.has(child.id)) continue;
        visited.add(child.id);
        folderIds.push(child.id);
        queue.push(child.id);
      }
    }
  }
  return folderIds;
}

async function filesInFolders(ownerId, folderIds, onlyDeleted = null) {
  const results = [];
  for (let index = 0; index < folderIds.length; index += 30) {
    let query = database().collection(COLLECTIONS.FILES)
      .where('folderId', 'in', folderIds.slice(index, index + 30));
    if (ownerId) query = query.where('ownerId', '==', ownerId);
    if (onlyDeleted !== null) query = query.where('isDeleted', '==', onlyDeleted);
    const snapshot = await query.get();
    results.push(...snapshot.docs.map(documentData));
  }
  return results;
}

async function updateDocuments(collectionName, ids, fields) {
  const db = database();
  await commitInChunks(ids, (batch, id) => {
    batch.update(db.collection(collectionName).doc(id), fields);
  });
}

export async function navigationFolders(ownerId) {
  const snapshot = await database().collection(COLLECTIONS.FOLDERS)
    .where('ownerId', '==', ownerId)
    .where('isDeleted', '==', false)
    .select('name', 'parentId')
    .get();
  return snapshot.docs.map(documentData);
}

export async function createFolder(ownerId, { name, parentId = null }) {
  const parent = await assertParent(parentId, ownerId);
  const now = Timestamp.now();
  const folder = {
    name,
    name_lower: name.toLocaleLowerCase('en'),
    ownerId: parent?.ownerId || ownerId,
    parentId: parentId || null,
    isDeleted: false,
    deletedAt: null,
    createdAt: now,
    updatedAt: now
  };
  const ref = await database().collection(COLLECTIONS.FOLDERS).add(folder);
  return { id: ref.id, ...folder, createdAt: now.toDate(), updatedAt: now.toDate() };
}

export async function renameFolder(folder, name) {
  const now = Timestamp.now();
  await database().collection(COLLECTIONS.FOLDERS).doc(folder.id).update({
    name,
    name_lower: name.toLocaleLowerCase('en'),
    updatedAt: now
  });
  return { ...folder, name, name_lower: name.toLocaleLowerCase('en'), updatedAt: now.toDate() };
}

export async function moveFolder(folder, parentId = null, actorUid = folder.ownerId) {
  const parent = await assertParent(parentId, actorUid);
  if (parent && parent.ownerId !== folder.ownerId) {
    throw new AppError('Folders cannot be moved between different owners', 400, 'INVALID_MOVE');
  }
  const db = database();
  const folderRef = db.collection(COLLECTIONS.FOLDERS).doc(folder.id);
  await db.runTransaction(async (transaction) => {
    const currentSnapshot = await transaction.get(folderRef);
    if (!currentSnapshot.exists || currentSnapshot.data().isDeleted) {
      throw new AppError('Folder not found', 404, 'RESOURCE_NOT_FOUND');
    }
    let cursor = parentId || null;
    const visited = new Set();
    while (cursor) {
      if (cursor === folder.id) {
        throw new AppError('A folder cannot be moved into itself or a descendant', 400, 'INVALID_MOVE');
      }
      if (visited.has(cursor)) throw new AppError('Folder hierarchy contains a cycle', 409, 'FOLDER_CYCLE');
      visited.add(cursor);
      const ancestorSnapshot = await transaction.get(db.collection(COLLECTIONS.FOLDERS).doc(cursor));
      if (!ancestorSnapshot.exists || ancestorSnapshot.data().ownerId !== folder.ownerId || ancestorSnapshot.data().isDeleted) {
        throw new AppError('Destination folder not found', 404, 'FOLDER_NOT_FOUND');
      }
      cursor = ancestorSnapshot.data().parentId || null;
    }
    transaction.update(folderRef, {
      parentId: parentId || null,
      updatedAt: FieldValue.serverTimestamp()
    });
  });
  return { ...folder, parentId: parentId || null, updatedAt: new Date() };
}

export async function listContents(ownerId, parentId = null, includePrivateFiles = false) {
  if (parentId) {
    const { resource } = await requireAccess('folder', parentId, ownerId, 'viewer');
    ownerId = resource.ownerId;
  }
  const db = database();
  const [folders, files] = await Promise.all([
    db.collection(COLLECTIONS.FOLDERS)
      .where('ownerId', '==', ownerId)
      .where('parentId', '==', parentId)
      .where('isDeleted', '==', false)
      .get(),
    db.collection(COLLECTIONS.FILES)
      .where('ownerId', '==', ownerId)
      .where('folderId', '==', parentId)
      .where('isDeleted', '==', false)
      .get()
  ]);
  return {
    folders: folders.docs
      .map(documentData)
      .sort((a, b) => String(a.name_lower || '').localeCompare(String(b.name_lower || ''))),
    files: files.docs
      .map((document) => {
        const file = documentData(document);
        return includePrivateFiles ? file : publicFile(file);
      })
      .sort((a, b) => String(a.name_lower || '').localeCompare(String(b.name_lower || '')))
  };
}

export async function softDeleteFolder(folder) {
  const db = database();
  const rootRef = db.collection(COLLECTIONS.FOLDERS).doc(folder.id);
  await db.runTransaction(async (transaction) => {
    const current = await transaction.get(rootRef);
    if (!current.exists || current.data().isDeleted) {
      throw new AppError('Folder not found', 404, 'RESOURCE_NOT_FOUND');
    }
    transaction.update(rootRef, {
      isDeleted: true,
      deletedAt: Timestamp.now(),
      updatedAt: FieldValue.serverTimestamp()
    });
  });
  const folderIds = await collectFolderTree(folder.ownerId, folder.id);
  const deletedAt = Timestamp.now();
  const descendantIds = folderIds.filter((id) => id !== folder.id);
  await updateDocuments(COLLECTIONS.FOLDERS, descendantIds, {
    isDeleted: true,
    deletedAt,
    updatedAt: deletedAt
  });
  const files = await filesInFolders(folder.ownerId, folderIds, false);
  await commitInChunks(files, (batch, file) => {
    batch.update(db.collection(COLLECTIONS.FILES).doc(file.id), {
      isDeleted: true,
      deletedAt,
      updatedAt: deletedAt
    });
  });
  return { folders: folderIds.length, files: files.length };
}

export async function restoreFolder(folder) {
  let restoreToRoot = false;
  if (folder.parentId) {
    const parentSnapshot = await database().collection(COLLECTIONS.FOLDERS).doc(folder.parentId).get();
    if (parentSnapshot.exists && (parentSnapshot.data().isDeleted || parentSnapshot.data().ownerId !== folder.ownerId)) {
      throw new AppError('Restore the parent folder before restoring this folder', 409, 'PARENT_FOLDER_TRASHED');
    }
    if (!parentSnapshot.exists) restoreToRoot = true;
  }
  const folderIds = await collectFolderTree(folder.ownerId, folder.id);
  const now = Timestamp.now();
  await updateDocuments(COLLECTIONS.FOLDERS, folderIds, {
    isDeleted: false,
    deletedAt: null,
    updatedAt: now
  });
  const files = await filesInFolders(folder.ownerId, folderIds, true);
  const db = database();
  await commitInChunks(files, (batch, file) => {
    batch.update(db.collection(COLLECTIONS.FILES).doc(file.id), {
      isDeleted: false,
      deletedAt: null,
      updatedAt: now
    });
  });
  if (restoreToRoot) {
    await db.collection(COLLECTIONS.FOLDERS).doc(folder.id).update({ parentId: null });
  }
  return { folders: folderIds.length, files: files.length };
}

export async function restoreFolderById(ownerId, folderId) {
  const snapshot = await database().collection(COLLECTIONS.FOLDERS).doc(folderId).get();
  if (!snapshot.exists || snapshot.data().ownerId !== ownerId || !snapshot.data().isDeleted) {
    throw new AppError('Trashed folder not found', 404, 'RESOURCE_NOT_FOUND');
  }
  return restoreFolder(documentData(snapshot));
}

async function sharesForResources(resourceType, resourceIds) {
  const shares = [];
  for (let index = 0; index < resourceIds.length; index += 30) {
    const snapshot = await database().collection(COLLECTIONS.SHARES)
      .where('resourceType', '==', resourceType)
      .where('resourceId', 'in', resourceIds.slice(index, index + 30))
      .get();
    shares.push(...snapshot.docs);
  }
  return shares;
}

async function permanentlyDeleteFiles(files) {
  const db = database();
  for (const file of files) {
    await storageService.deleteAsset(file.cloudinaryPublicId, file.cloudinaryResourceType);
  }
  const quotaGroups = new Map();
  for (const file of files) {
    const uid = file.storageOwnerId || file.ownerId;
    if (!quotaGroups.has(uid)) quotaGroups.set(uid, []);
    quotaGroups.get(uid).push(file);
  }
  for (const [uid, ownerFiles] of quotaGroups) {
    for (let index = 0; index < ownerFiles.length; index += 200) {
      const chunk = ownerFiles.slice(index, index + 200);
      await db.runTransaction(async (transaction) => {
        const userRef = db.collection(COLLECTIONS.USERS).doc(uid);
        const [userSnapshot, ...fileSnapshots] = await Promise.all([
          transaction.get(userRef),
          ...chunk.map((file) => transaction.get(db.collection(COLLECTIONS.FILES).doc(file.id)))
        ]);
        if (!userSnapshot.exists) throw new AppError('User profile not found', 404, 'PROFILE_NOT_FOUND');
        let totalSize = 0;
        for (let itemIndex = 0; itemIndex < chunk.length; itemIndex += 1) {
          if (!fileSnapshots[itemIndex].exists) continue;
          totalSize += fileSnapshots[itemIndex].data().size || 0;
          transaction.delete(db.collection(COLLECTIONS.FILES).doc(chunk[itemIndex].id));
        }
        if (totalSize) {
          transaction.update(userRef, {
            storageUsed: FieldValue.increment(-Math.min(totalSize, userSnapshot.data().storageUsed || 0)),
            updatedAt: FieldValue.serverTimestamp()
          });
        }
      });
    }
  }
}

export async function permanentlyDeleteFolder(folder) {
  const db = database();
  const folderIds = await collectFolderTree(folder.ownerId, folder.id);
  const files = await filesInFolders(folder.ownerId, folderIds);
  await permanentlyDeleteFiles(files);
  const [folderShares, fileShares] = await Promise.all([
    sharesForResources('folder', folderIds),
    sharesForResources('file', files.map((file) => file.id))
  ]);
  await commitInChunks([...folderShares, ...fileShares], (batch, share) => batch.delete(share.ref));
  await commitInChunks(folderIds, (batch, id) => {
    batch.delete(db.collection(COLLECTIONS.FOLDERS).doc(id));
  });
  return {
    deletedFolders: folderIds.length,
    deletedFiles: files.length,
    storageFreed: files.reduce((total, file) => total + file.size, 0)
  };
}

export async function permanentlyDeleteFolderById(ownerId, folderId) {
  const snapshot = await database().collection(COLLECTIONS.FOLDERS).doc(folderId).get();
  if (!snapshot.exists || snapshot.data().ownerId !== ownerId || !snapshot.data().isDeleted) {
    throw new AppError('Trashed folder not found', 404, 'RESOURCE_NOT_FOUND');
  }
  return permanentlyDeleteFolder(documentData(snapshot));
}

export async function listTrash(ownerId) {
  const db = database();
  const [filesSnapshot, foldersSnapshot] = await Promise.all([
    db.collection(COLLECTIONS.FILES)
      .where('ownerId', '==', ownerId)
      .where('isDeleted', '==', true)
      .orderBy('deletedAt', 'desc')
      .get(),
    db.collection(COLLECTIONS.FOLDERS)
      .where('ownerId', '==', ownerId)
      .where('isDeleted', '==', true)
      .orderBy('deletedAt', 'desc')
      .get()
  ]);
  const deletedFolders = foldersSnapshot.docs.map(documentData);
  const deletedIds = new Set(deletedFolders.map((folder) => folder.id));
  return {
    files: filesSnapshot.docs.map((document) => publicFile(documentData(document))),
    folders: deletedFolders.filter((folder) => !folder.parentId || !deletedIds.has(folder.parentId))
  };
}
