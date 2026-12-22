import { effectiveLimit } from './billing.service.js';
import { config } from '../config/env.js';
import AppError from '../utils/AppError.js';
import { requireAccess } from './access.service.js';
import {
  COLLECTIONS,
  database,
  documentData,
  FieldPath,
  FieldValue,
  Timestamp
} from './firestore.service.js';
import * as storageService from './storage.service.js';
import { extractPdfText } from './pdf-text.js';
import { analyzeWriting, simplifyWriting } from '../utils/writingAnalysis.js';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

function encryptionKey() {
  if (!config.fileEncryptionKey) {
    throw new AppError('FILE_ENCRYPTION_KEY is required to upload encrypted files', 503, 'ENCRYPTION_NOT_CONFIGURED');
  }
  return createHash('sha256').update(config.fileEncryptionKey).digest();
}

function encryptBuffer(buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
  return {
    buffer: Buffer.concat([encrypted, cipher.getAuthTag()]),
    iv: iv.toString('base64')
  };
}

export async function decryptRemoteFile(file) {
  if (!file.isEncrypted || !file.encryptionIv) return null;
  const response = await fetch(storageService.getUrl(
    file.cloudinaryPublicId,
    file.cloudinaryResourceType,
    file.cloudinaryFormat,
    file.cloudinaryDeliveryType || 'upload'
  ));
  if (!response.ok) throw new AppError('Unable to retrieve the encrypted file', 502, 'STORAGE_DOWNLOAD_FAILED');
  const sealed = Buffer.from(await response.arrayBuffer());
  if (sealed.length < 16) throw new AppError('Encrypted file is invalid', 422, 'ENCRYPTED_FILE_INVALID');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(file.encryptionIv, 'base64'));
  decipher.setAuthTag(sealed.subarray(sealed.length - 16));
  return Buffer.concat([decipher.update(sealed.subarray(0, sealed.length - 16)), decipher.final()]);
}

function summarizeText(text) {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  if (normalized.length <= 500) return `Step 1: ${normalized}`;
  const sentences = (normalized.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [normalized])
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 20);
  const terms = new Map();
  normalized.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((word) => word.length > 4)
    .forEach((word) => terms.set(word, (terms.get(word) || 0) + 1));
  const scored = sentences.map((sentence, index) => {
    const score = sentence.toLowerCase().match(/[a-z0-9]+/g)?.reduce((total, word) => total + (terms.get(word) || 0), 0) || 0;
    return { sentence, index, score: score + (index < 3 ? 2 : 0) };
  }).sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .sort((a, b) => a.index - b.index);
  return scored
    .map((entry, index) => `Step ${index + 1}: ${entry.sentence}`)
    .join('\n')
    .slice(0, 700);
}

function assertMimeAllowed(mimeType) {
  const allowed = config.allowedMimeTypes;
  const normalized = (mimeType || 'application/octet-stream').toLowerCase();
  const valid = allowed.includes('*/*') || allowed.some((entry) => {
    if (entry.endsWith('/*')) return normalized.startsWith(entry.slice(0, -1));
    return entry === normalized;
  });
  if (!valid) throw new AppError(`File type ${normalized} is not allowed`, 415, 'MIME_TYPE_NOT_ALLOWED');
}

function publicFile(file) {
  const {
    cloudinaryPublicId,
    cloudinaryResourceType,
    cloudinaryDeliveryType,
    cloudinaryFormat,
    storageOwnerId,
    encryptionIv,
    url,
    ...visible
  } = file;
  return visible;
}

async function reserveStorage(uid, bytes) {
  const db = database();
  const userRef = db.collection(COLLECTIONS.USERS).doc(uid);
  await db.runTransaction(async (transaction) => {
    const userSnapshot = await transaction.get(userRef);
    if (!userSnapshot.exists) throw new AppError('User profile not found', 404, 'PROFILE_NOT_FOUND');
    const user = userSnapshot.data();
    if (user.storageUsed + bytes > effectiveLimit(user)) {
      throw new AppError('Storage quota exceeded', 413, 'STORAGE_QUOTA_EXCEEDED');
    }
    transaction.update(userRef, {
      storageUsed: FieldValue.increment(bytes),
      updatedAt: FieldValue.serverTimestamp()
    });
  });
}

async function releaseStorage(uid, bytes) {
  const db = database();
  const userRef = db.collection(COLLECTIONS.USERS).doc(uid);
  await db.runTransaction(async (transaction) => {
    const userSnapshot = await transaction.get(userRef);
    if (!userSnapshot.exists) throw new AppError('User profile not found', 404, 'PROFILE_NOT_FOUND');
    const current = userSnapshot.data().storageUsed || 0;
    transaction.update(userRef, {
      storageUsed: FieldValue.increment(-Math.min(bytes, current)),
      updatedAt: FieldValue.serverTimestamp()
    });
  });
}

async function assertDestination(folderId, actorUid, required = 'editor') {
  if (!folderId) return null;
  const { resource } = await requireAccess('folder', folderId, actorUid, required);
  return resource;
}

function fileDocument({ upload, ownerId, storageOwnerId, folderId, remote, encrypted, contentHash, summary }) {
  const now = Timestamp.now();
  return {
    name: upload.originalname,
    name_lower: upload.originalname.toLocaleLowerCase('en'),
    ownerId,
    storageOwnerId,
    folderId: folderId || null,
    cloudinaryPublicId: remote.publicId,
    cloudinaryResourceType: remote.resourceType,
    cloudinaryDeliveryType: remote.deliveryType,
    cloudinaryFormat: remote.format || 'bin',
    url: remote.url,
    size: upload.size,
    mimeType: (upload.mimetype || 'application/octet-stream').toLowerCase(),
    contentHash,
    isEncrypted: Boolean(encrypted),
    encryptionIv: encrypted?.iv || null,
    summary: summary || '',
    summaryUpdatedAt: summary ? now : null,
    isStarred: false,
    isDeleted: false,
    deletedAt: null,
    lastAccessedAt: null,
    createdAt: now,
    updatedAt: now
  };
}

export async function uploadFiles(ownerId, folderId, uploads) {
  const destination = await assertDestination(folderId, ownerId, 'editor');
  for (const upload of uploads) {
    assertMimeAllowed(upload.mimetype);
    if (upload.size > config.maxFileSizeBytes) {
      throw new AppError(`File exceeds maximum size of ${config.maxFileSizeBytes} bytes`, 413, 'FILE_TOO_LARGE');
    }
  }

  const db = database();
  const created = [];
  try {
    for (const upload of uploads) {
      await reserveStorage(ownerId, upload.size);
      let remote;
      try {
        const contentHash = createHash('sha256').update(upload.buffer).digest('hex');
        const encrypted = encryptBuffer(upload.buffer);
        const summary = (upload.mimetype || '').startsWith('text/')
          ? summarizeText(upload.buffer.toString('utf8'))
          : '';
        remote = await storageService.uploadBuffer(encrypted.buffer, {
          folder: `cloud-storage/${ownerId}`,
          resourceType: 'raw'
        });
        const fileRef = db.collection(COLLECTIONS.FILES).doc();
        const file = fileDocument({
          upload,
          ownerId: destination?.ownerId || ownerId,
          storageOwnerId: ownerId,
          folderId,
          remote,
          encrypted,
          contentHash,
          summary
        });
        await fileRef.create(file);
        created.push({ id: fileRef.id, ...file });
      } catch (error) {
        if (remote) await storageService.deleteAsset(remote.publicId, remote.resourceType);
        await releaseStorage(ownerId, upload.size);
        throw error;
      }
    }
  } catch (error) {
    for (const file of created) {
      await storageService.deleteAsset(file.cloudinaryPublicId, file.cloudinaryResourceType);
      await db.collection(COLLECTIONS.FILES).doc(file.id).delete();
      await releaseStorage(ownerId, file.size);
    }
    throw error;
  }
  return created.map(publicFile);
}

export async function listFiles(actorUid, folderId = null) {
  const destination = await assertDestination(folderId, actorUid, 'viewer');
  const ownerId = destination?.ownerId || actorUid;
  const snapshot = await database().collection(COLLECTIONS.FILES)
    .where('folderId', '==', folderId)
    .where('isDeleted', '==', false)
    .where('ownerId', '==', ownerId)
    .get();
  return snapshot.docs
    .map((document) => publicFile(documentData(document)))
    .sort((a, b) => String(a.name_lower || '').localeCompare(String(b.name_lower || '')));
}

export async function renameFile(file, name) {
  const updatedAt = Timestamp.now();
  const update = {
    name,
    name_lower: name.toLocaleLowerCase('en'),
    updatedAt
  };
  await database().collection(COLLECTIONS.FILES).doc(file.id).update(update);
  return publicFile({ ...file, ...update, updatedAt: updatedAt.toDate() });
}

export async function moveFile(file, folderId = null, actorUid = file.ownerId) {
  const destination = await assertDestination(folderId, actorUid, 'editor');
  if (destination && destination.ownerId !== file.ownerId) {
    throw new AppError('Moving a file between different resource owners is not supported', 400, 'INVALID_MOVE');
  }
  const db = database();
  const fileRef = db.collection(COLLECTIONS.FILES).doc(file.id);
  const destinationRef = folderId ? db.collection(COLLECTIONS.FOLDERS).doc(folderId) : null;
  await db.runTransaction(async (transaction) => {
    const current = await transaction.get(fileRef);
    if (!current.exists || current.data().isDeleted) {
      throw new AppError('File not found', 404, 'RESOURCE_NOT_FOUND');
    }
    if (destinationRef) {
      const destination = await transaction.get(destinationRef);
      if (!destination.exists || destination.data().ownerId !== file.ownerId || destination.data().isDeleted) {
        throw new AppError('Destination folder not found', 404, 'FOLDER_NOT_FOUND');
      }
    }
    transaction.update(fileRef, { folderId: folderId || null, updatedAt: FieldValue.serverTimestamp() });
  });
  return publicFile({ ...file, folderId: folderId || null, updatedAt: new Date() });
}

export async function copyFile(file, folderId = null, ownerId = file.ownerId) {
  assertMimeAllowed(file.mimeType);
  if (file.size > config.maxFileSizeBytes) {
    throw new AppError(`File exceeds maximum size of ${config.maxFileSizeBytes} bytes`, 413, 'FILE_TOO_LARGE');
  }
  const destination = await assertDestination(folderId, ownerId, 'editor');
  const resourceOwnerId = destination?.ownerId || ownerId;
  await reserveStorage(ownerId, file.size);
  let remote;
  try {
    remote = await storageService.copyFromUrl(
      storageService.getUrl(
        file.cloudinaryPublicId,
        file.cloudinaryResourceType,
        file.cloudinaryFormat,
        file.cloudinaryDeliveryType || 'upload'
      ),
      { folder: `cloud-storage/${ownerId}`, resourceType: 'auto' }
    );
    const now = Timestamp.now();
    const data = {
      name: file.name,
      name_lower: file.name_lower || file.name.toLocaleLowerCase('en'),
      ownerId: resourceOwnerId,
      storageOwnerId: ownerId,
      folderId: folderId || null,
      cloudinaryPublicId: remote.publicId,
      cloudinaryResourceType: remote.resourceType,
      cloudinaryDeliveryType: remote.deliveryType,
      cloudinaryFormat: remote.format || file.cloudinaryFormat || 'bin',
      url: remote.url,
      size: file.size,
      mimeType: file.mimeType,
      contentHash: file.contentHash || null,
      isEncrypted: Boolean(file.isEncrypted),
      encryptionIv: file.encryptionIv || null,
      summary: file.summary || '',
      summaryUpdatedAt: file.summaryUpdatedAt || null,
      isStarred: false,
      isDeleted: false,
      deletedAt: null,
      lastAccessedAt: null,
      createdAt: now,
      updatedAt: now
    };
    const ref = database().collection(COLLECTIONS.FILES).doc();
    await ref.create(data);
    return publicFile({ id: ref.id, ...data });
  } catch (error) {
    if (remote) await storageService.deleteAsset(remote.publicId, remote.resourceType);
    await releaseStorage(ownerId, file.size);
    throw error;
  }
}

export async function softDeleteFile(file) {
  const now = Timestamp.now();
  await database().collection(COLLECTIONS.FILES).doc(file.id).update({
    isDeleted: true,
    deletedAt: now,
    updatedAt: now
  });
  return publicFile({ ...file, isDeleted: true, deletedAt: now.toDate(), updatedAt: now.toDate() });
}

export async function restoreFile(file) {
  const db = database();
  let folderId = file.folderId;
  if (folderId) {
    const parent = await db.collection(COLLECTIONS.FOLDERS).doc(folderId).get();
    if (!parent.exists || parent.data().ownerId !== file.ownerId || parent.data().isDeleted) folderId = null;
  }
  const now = Timestamp.now();
  await db.collection(COLLECTIONS.FILES).doc(file.id).update({
    folderId,
    isDeleted: false,
    deletedAt: null,
    updatedAt: now
  });
  return publicFile({ ...file, folderId, isDeleted: false, deletedAt: null, updatedAt: now.toDate() });
}

export async function restoreFileById(ownerId, fileId) {
  const snapshot = await database().collection(COLLECTIONS.FILES).doc(fileId).get();
  if (!snapshot.exists || snapshot.data().ownerId !== ownerId || !snapshot.data().isDeleted) {
    throw new AppError('Trashed file not found', 404, 'RESOURCE_NOT_FOUND');
  }
  return restoreFile(documentData(snapshot));
}

async function deleteFileShares(fileId) {
  const snapshot = await database().collection(COLLECTIONS.SHARES)
    .where('resourceId', '==', fileId)
    .where('resourceType', '==', 'file')
    .get();
  await Promise.all(snapshot.docs.map((doc) => doc.ref.delete()));
}

export async function permanentlyDeleteFile(file) {
  await storageService.deleteAsset(file.cloudinaryPublicId, file.cloudinaryResourceType);
  const db = database();
  const fileRef = db.collection(COLLECTIONS.FILES).doc(file.id);
  const storageOwnerId = file.storageOwnerId || file.ownerId;
  const userRef = db.collection(COLLECTIONS.USERS).doc(storageOwnerId);
  await db.runTransaction(async (transaction) => {
    const [current, user] = await Promise.all([
      transaction.get(fileRef),
      transaction.get(userRef)
    ]);
    if (!current.exists) return;
    if (!user.exists) throw new AppError('User profile not found', 404, 'PROFILE_NOT_FOUND');
    transaction.delete(fileRef);
    transaction.update(userRef, {
      storageUsed: FieldValue.increment(-Math.min(file.size, user.data().storageUsed || 0)),
      updatedAt: FieldValue.serverTimestamp()
    });
  });
  await deleteFileShares(file.id);
  return { storageFreed: file.size };
}

export async function permanentlyDeleteFileById(ownerId, fileId) {
  const snapshot = await database().collection(COLLECTIONS.FILES).doc(fileId).get();
  if (!snapshot.exists || snapshot.data().ownerId !== ownerId || !snapshot.data().isDeleted) {
    throw new AppError('Trashed file not found', 404, 'RESOURCE_NOT_FOUND');
  }
  return permanentlyDeleteFile(documentData(snapshot));
}

export async function searchFiles(ownerId, search) {
  const db = database();
  let query = db.collection(COLLECTIONS.FILES)
    .where('ownerId', '==', ownerId)
    .where('isDeleted', '==', false);
  if (search.name) {
    const prefix = search.name.toLocaleLowerCase('en');
    query = query.where('name_lower', '>=', prefix).where('name_lower', '<=', `${prefix}\uf8ff`);
  }
  if (search.mimeType) query = query.where('mimeType', '==', search.mimeType.toLowerCase());
  if (search.folderId !== undefined) query = query.where('folderId', '==', search.folderId || null);
  if (search.from) query = query.where('createdAt', '>=', Timestamp.fromDate(new Date(search.from)));
  if (search.to) query = query.where('createdAt', '<=', Timestamp.fromDate(new Date(search.to)));

  if (search.name) query = query.orderBy('name_lower', 'asc').orderBy('createdAt', 'desc');
  else query = query.orderBy('createdAt', 'desc');
  query = query.orderBy(FieldPath.documentId(), 'desc');
  if (search.cursor) {
    const cursorSnapshot = await db.collection(COLLECTIONS.FILES).doc(search.cursor).get();
    if (!cursorSnapshot.exists || cursorSnapshot.data().ownerId !== ownerId || cursorSnapshot.data().isDeleted) {
      throw new AppError('Invalid search cursor', 400, 'INVALID_CURSOR');
    }
    query = query.startAfter(cursorSnapshot);
  }
  const result = await query.limit(search.limit + 1).get();
  const hasMore = result.docs.length > search.limit;
  const documents = result.docs.slice(0, search.limit);
  return {
    items: documents.map((document) => publicFile(documentData(document))),
    nextCursor: hasMore ? documents[documents.length - 1].id : null,
    hasMore
  };
}

export async function getRecentFiles(ownerId, limit = 20) {
  const query = database().collection(COLLECTIONS.FILES)
    .where('ownerId', '==', ownerId)
    .where('isDeleted', '==', false);
  const [accessed, uploaded] = await Promise.all([
    query.orderBy('lastAccessedAt', 'desc').limit(limit * 2).get(),
    query.orderBy('createdAt', 'desc').limit(limit * 2).get()
  ]);
  return mergeRecentFiles(
    accessed.docs.map(documentData),
    uploaded.docs.map(documentData),
    limit
  ).map(publicFile);
}

export function mergeRecentFiles(accessedFiles, uploadedFiles, limit) {
  const timestamp = (file) => new Date(file.lastAccessedAt || file.createdAt || 0).getTime();
  const byId = new Map();
  for (const file of [...accessedFiles, ...uploadedFiles]) {
    const current = byId.get(file.id);
    if (!current || timestamp(file) > timestamp(current)) byId.set(file.id, file);
  }
  return [...byId.values()]
    .sort((a, b) => timestamp(b) - timestamp(a))
    .slice(0, limit);
}

export async function getStarredFiles(ownerId) {
  const result = await database().collection(COLLECTIONS.FILES)
    .where('ownerId', '==', ownerId)
    .where('isDeleted', '==', false)
    .where('isStarred', '==', true)
    .orderBy('updatedAt', 'desc')
    .get();
  return result.docs.map((document) => publicFile(documentData(document)));
}

export async function setStarred(file, value) {
  const now = Timestamp.now();
  await database().collection(COLLECTIONS.FILES).doc(file.id).update({
    isStarred: value,
    updatedAt: now
  });
  return publicFile({ ...file, isStarred: value, updatedAt: now.toDate() });
}

export async function getDuplicateFiles(ownerId) {
  const snapshot = await database().collection(COLLECTIONS.FILES)
    .where('ownerId', '==', ownerId)
    .where('isDeleted', '==', false)
    .get();
  const groups = new Map();
  snapshot.docs.map(documentData).forEach((file) => {
    if (!file.contentHash) return;
    const files = groups.get(file.contentHash) || [];
    files.push(publicFile(file));
    groups.set(file.contentHash, files);
  });
  return [...groups.values()].filter((files) => files.length > 1)
    .sort((a, b) => b.length - a.length)
    .map((files) => ({ contentHash: files[0].contentHash, files, wastedBytes: (files.length - 1) * (files[0].size || 0) }));
}

export async function getActivity(ownerId, limit = 50) {
  const snapshot = await database().collection(COLLECTIONS.ACTIVITY)
    .where('ownerId', '==', ownerId)
    .orderBy('createdAt', 'desc')
    .limit(limit)
    .get();
  return snapshot.docs.map(documentData);
}

export async function documentText(file, readEncrypted = decryptRemoteFile) {
  const isPdf = file.mimeType === 'application/pdf' || file.name?.toLowerCase().endsWith('.pdf');
  if (!isPdf && !file.mimeType?.startsWith('text/')) {
    throw new AppError('Choose a text file or a PDF with selectable text.', 415, 'UNSUPPORTED_DOCUMENT');
  }
  let buffer = await readEncrypted(file);
  if (!buffer) {
    const response = await fetch(storageService.getUrl(
      file.cloudinaryPublicId,
      file.cloudinaryResourceType,
      file.cloudinaryFormat,
      file.cloudinaryDeliveryType || 'upload'
    ));
    if (!response.ok) throw new AppError('This file is not available for summarization', 422, 'SUMMARY_UNAVAILABLE');
    buffer = Buffer.from(await response.arrayBuffer());
  }
  let text;
  if (isPdf) {
    try {
      text = await extractPdfText(buffer);
    } catch {
      throw new AppError('Unable to read this PDF. It may be damaged or password-protected.', 422, 'PDF_TEXT_EXTRACTION_FAILED');
    }
  } else {
    text = buffer.toString('utf8');
  }
  return text;
}

export async function summarizeFile(file) {
  if (file.summary) return { summary: file.summary, cached: true };
  const isPdf = file.mimeType === 'application/pdf' || file.name?.toLowerCase().endsWith('.pdf');
  if (!isPdf && !file.mimeType?.startsWith('text/')) {
    return { summary: 'Automatic summaries are available for PDF and plain-text files. Scanned PDFs require OCR, which is not supported yet.', cached: false };
  }
  const summary = summarizeText(await documentText(file));
  if (!summary) {
    return {
      summary: isPdf
        ? 'No selectable text was found. Scanned PDFs require OCR, which is not supported yet.'
        : 'No meaningful text was found in this document.',
      cached: false
    };
  }
  await database().collection(COLLECTIONS.FILES).doc(file.id).update({
    summary,
    summaryUpdatedAt: Timestamp.now(),
    updatedAt: FieldValue.serverTimestamp()
  });
  return { summary, cached: false };
}

export async function analyzeFile(file) {
  const text = await documentText(file);
  const summary = summarizeText(text);
  return {
    summary,
    analysis: analyzeWriting(text),
    plainLanguageSummary: simplifyWriting(summary)
  };
}

export async function recordAccess(file) {
  const now = Timestamp.now();
  const db = database();
  await db.collection(COLLECTIONS.FILES).doc(file.id).update({
    lastAccessedAt: now,
    updatedAt: now
  });
  await db.collection(COLLECTIONS.ACTIVITY).add({
    ownerId: file.ownerId,
    fileId: file.id,
    fileName: file.name,
    action: 'download',
    createdAt: now
  });
}

export { publicFile };
