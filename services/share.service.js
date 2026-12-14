import { createHash, randomBytes } from 'node:crypto';
import { config } from '../config/env.js';
import AppError from '../utils/AppError.js';
import {
  COLLECTIONS,
  database,
  documentData,
  Timestamp
} from './firestore.service.js';
import { getResource } from './access.service.js';
import { publicFile } from './file.service.js';
import { getFirebaseAuth } from '../config/firebase.js';
import { emailConfigured, sendShareEmail } from './email.service.js';

function isExpired(expiresAt) {
  if (!expiresAt) return false;
  const date = typeof expiresAt.toDate === 'function' ? expiresAt.toDate() : new Date(expiresAt);
  return date <= new Date();
}

function publicShareUrl(share) {
  if (share.resourceType === 'file') {
    return `${config.publicAppUrl.replace(/\/$/, '')}/api/v1/shares/public/${share.token}/download/${share.resourceId}`;
  }
  return `${config.webAppUrl.replace(/\/$/, '')}/s/${share.token}`;
}

async function requireOwner(resourceType, resourceId, ownerId) {
  const resource = await getResource(resourceType, resourceId);
  if (resource.ownerId !== ownerId) throw new AppError('Only the resource owner can manage shares', 403, 'FORBIDDEN');
  return resource;
}

export async function createPublicLink(resourceType, resourceId, ownerId, expiresAt, email, inviterName) {
  const resource = await requireOwner(resourceType, resourceId, ownerId);
  const expiry = expiresAt ? Timestamp.fromDate(new Date(expiresAt)) : null;
  const token = randomBytes(32).toString('hex');
  const now = Timestamp.now();
  const share = {
    resourceId,
    resourceType,
    ownerId,
    sharedWithUid: null,
    permission: 'viewer',
    token,
    expiresAt: expiry,
    createdAt: now,
    updatedAt: now
  };
  const ref = await database().collection(COLLECTIONS.SHARES).add(share);
  const url = publicShareUrl(share);
  let emailSent = false;
  if (email && emailConfigured()) {
    try {
      await sendShareEmail({ to: email, inviterName, resourceName: resource.name, permission: 'viewer', url });
      emailSent = true;
    } catch {
      // Return the existing link for manual delivery instead of creating another one.
    }
  }
  return {
    share: {
      id: ref.id,
      ...share,
      expiresAt: expiry?.toDate() || null,
      createdAt: now.toDate(),
      updatedAt: now.toDate()
    },
    url, emailSent
  };
}

export async function shareWithUser(resourceType, resourceId, ownerId, email, permission, inviterName) {
  const resource = await requireOwner(resourceType, resourceId, ownerId);
  const db = database();
  const normalizedEmail = email.trim().toLowerCase();
  const recipientSnapshot = await db.collection(COLLECTIONS.USERS)
    .where('email', '==', normalizedEmail)
    .limit(1)
    .get();
  const registeredRecipient = recipientSnapshot.empty
    ? null
    : documentData(recipientSnapshot.docs[0]);
  if (registeredRecipient?.id === ownerId) {
    throw new AppError('You cannot share a resource with yourself', 400, 'INVALID_RECIPIENT');
  }
  let recipientAuth = null;
  if (registeredRecipient) {
    try {
      recipientAuth = await getFirebaseAuth().getUser(registeredRecipient.id);
    } catch (error) {
      if (error.code !== 'auth/user-not-found') throw error;
    }
  }
  const recipient = recipientAuth?.emailVerified
    && recipientAuth.email?.toLowerCase() === normalizedEmail
    ? registeredRecipient
    : null;
  const token = recipient ? null : randomBytes(32).toString('hex');
  const invitationExpiresAt = token
    ? Timestamp.fromDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000))
    : null;
  const shareId = createHash('sha256')
    .update(`${ownerId}:${resourceType}:${resourceId}:email:${normalizedEmail}`)
    .digest('hex');
  const shareRef = db.collection(COLLECTIONS.SHARES).doc(shareId);
  const legacyShareRef = recipient
    ? db.collection(COLLECTIONS.SHARES).doc(
      createHash('sha256')
        .update(`${ownerId}:${resourceType}:${resourceId}:${recipient.id}`)
        .digest('hex')
    )
    : null;
  let existing;
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(shareRef);
    const legacySnapshot = legacyShareRef && legacyShareRef.id !== shareRef.id
      ? await transaction.get(legacyShareRef)
      : null;
    existing = snapshot.exists
      ? documentData(snapshot)
      : legacySnapshot?.exists
        ? documentData(legacySnapshot)
        : null;
    const data = {
      resourceId,
      resourceType,
      ownerId,
      sharedWithUid: recipient?.id || null,
      sharedWithEmail: normalizedEmail,
      permission,
      token: null,
      expiresAt: null,
      invitationStatus: token ? 'pending' : 'accepted',
      invitationTokenHash: token ? createHash('sha256').update(token).digest('hex') : null,
      invitationExpiresAt,
      createdAt: existing?.createdAt || Timestamp.now(),
      updatedAt: Timestamp.now()
    };
    if (legacySnapshot?.exists) transaction.delete(legacyShareRef);
    transaction.set(shareRef, data);
  });
  const url = token
    ? `${config.webAppUrl.replace(/\/$/, '')}/invite/${token}`
    : `${config.webAppUrl.replace(/\/$/, '')}/shared-with-me`;
  const emailSent = emailConfigured();
  if (emailSent) {
    try {
      await sendShareEmail({
        to: normalizedEmail,
        inviterName,
        resourceName: resource.name,
        permission,
        url,
        invitation: Boolean(token)
      });
    } catch (error) {
      console.error('Share email delivery failed:', error);
      throw new AppError(
        'The share was saved, but its email could not be sent. Check SMTP settings and submit again to resend.',
        502,
        'SHARE_EMAIL_FAILED'
      );
    }
  }

  const share = documentData(await shareRef.get());
  return {
    share,
    recipient: {
      id: recipient?.id || null,
      name: recipient?.name || null,
      email: normalizedEmail
    },
    pending: Boolean(token),
    emailSent,
    invitationUrl: emailSent ? null : url
  };
}

export async function acceptInvitation(token, user) {
  if (!user.emailVerified) {
    throw new AppError('Verify your email address before accepting this invitation', 403, 'EMAIL_NOT_VERIFIED');
  }
  if (!user.email) {
    throw new AppError('Your account does not have an email address', 400, 'EMAIL_REQUIRED');
  }
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const db = database();
  const snapshot = await db.collection(COLLECTIONS.SHARES)
    .where('invitationTokenHash', '==', tokenHash)
    .limit(1)
    .get();
  if (snapshot.empty) {
    throw new AppError('This invitation is invalid or has expired', 404, 'INVITATION_NOT_FOUND');
  }
  const invitationRef = snapshot.docs[0].ref;
  let resourceName;
  let permission;
  let resourceType;
  await db.runTransaction(async (transaction) => {
    const latestSnapshot = await transaction.get(invitationRef);
    if (!latestSnapshot.exists) {
      throw new AppError('This invitation is invalid or has expired', 404, 'INVITATION_NOT_FOUND');
    }
    const invitation = documentData(latestSnapshot);
    if (invitation.invitationStatus === 'accepted' && invitation.sharedWithUid === user.uid) {
      resourceName = (await getResource(invitation.resourceType, invitation.resourceId)).name;
      permission = invitation.permission;
      resourceType = invitation.resourceType;
      return;
    }
    if (
      invitation.invitationStatus !== 'pending'
      || invitation.sharedWithEmail !== user.email.toLowerCase()
      || !invitation.invitationExpiresAt
      || new Date(invitation.invitationExpiresAt) <= new Date()
    ) {
      throw new AppError('This invitation is invalid, expired, or addressed to another email', 403, 'INVITATION_UNAVAILABLE');
    }
    const resource = await getResource(invitation.resourceType, invitation.resourceId);
    if (resource.ownerId !== invitation.ownerId) {
      throw new AppError('The shared resource is no longer available', 404, 'RESOURCE_NOT_FOUND');
    }
    resourceName = resource.name;
    permission = invitation.permission;
    resourceType = invitation.resourceType;
    transaction.update(invitationRef, {
      sharedWithUid: user.uid,
      invitationStatus: 'accepted',
      updatedAt: Timestamp.now()
    });
  });
  return { resourceName, resourceType, permission };
}

export async function revokeShare(shareId, ownerId) {
  const ref = database().collection(COLLECTIONS.SHARES).doc(shareId);
  const snapshot = await ref.get();
  if (!snapshot.exists || snapshot.data().ownerId !== ownerId) {
    throw new AppError('Share not found', 404, 'SHARE_NOT_FOUND');
  }
  await ref.delete();
  return { id: shareId };
}

export async function getPublicShare(token, requestedFolderId = null) {
  const db = database();
  const snapshot = await db.collection(COLLECTIONS.SHARES)
    .where('token', '==', token)
    .limit(1)
    .get();
  if (snapshot.empty) throw new AppError('Share link is invalid or expired', 404, 'SHARE_NOT_FOUND');
  const share = documentData(snapshot.docs[0]);
  if (isExpired(share.expiresAt)) {
    throw new AppError('Share link is invalid or expired', 404, 'SHARE_NOT_FOUND');
  }
  const rootResource = await getResource(share.resourceType, share.resourceId);
  if (rootResource.ownerId !== share.ownerId) {
    throw new AppError('Shared resource is no longer available', 404, 'RESOURCE_NOT_FOUND');
  }

  let resource = rootResource;
  if (requestedFolderId) {
    if (share.resourceType !== 'folder') {
      throw new AppError('A folder path is only valid for folder shares', 400, 'INVALID_RESOURCE_PATH');
    }
    resource = await getResource('folder', requestedFolderId);
    if (resource.ownerId !== share.ownerId) throw new AppError('Folder not found in shared resource', 404, 'RESOURCE_NOT_FOUND');
    let cursor = resource;
    const visited = new Set();
    let descendant = false;
    while (cursor) {
      if (cursor.id === rootResource.id) {
        descendant = true;
        break;
      }
      if (visited.has(cursor.id)) break;
      visited.add(cursor.id);
      if (!cursor.parentId) {
        cursor = null;
      } else {
        const ancestorSnapshot = await db.collection(COLLECTIONS.FOLDERS).doc(cursor.parentId).get();
        if (!ancestorSnapshot.exists || ancestorSnapshot.data().isDeleted || ancestorSnapshot.data().ownerId !== share.ownerId) {
          cursor = null;
        } else {
          cursor = documentData(ancestorSnapshot);
        }
      }
    }
    if (!descendant) throw new AppError('Folder not found in shared resource', 404, 'RESOURCE_NOT_FOUND');
  }
  return { share, resource };
}

export async function listShares(resourceType, resourceId, ownerId) {
  await requireOwner(resourceType, resourceId, ownerId);
  const snapshot = await database().collection(COLLECTIONS.SHARES)
    .where('ownerId', '==', ownerId)
    .where('resourceId', '==', resourceId)
    .where('resourceType', '==', resourceType)
    .get();
  return snapshot.docs
    .map(documentData)
    .filter((share) => !isExpired(share.expiresAt))
    .map(({ invitationTokenHash, ...share }) => ({
      ...share,
      url: share.token ? publicShareUrl(share) : null
    }));
}

export async function listSharedWithUser(uid) {
  const db = database();
  const sharesSnapshot = await db.collection(COLLECTIONS.SHARES)
    .where('sharedWithUid', '==', uid)
    .get();
  const shares = sharesSnapshot.docs.map(documentData).filter((share) => !isExpired(share.expiresAt));
  const refs = shares.map((share) => db.collection(share.resourceType === 'file' ? COLLECTIONS.FILES : COLLECTIONS.FOLDERS).doc(share.resourceId));
  const resourceSnapshots = [];
  for (let index = 0; index < refs.length; index += 100) {
    resourceSnapshots.push(...await db.getAll(...refs.slice(index, index + 100)));
  }
  const resources = new Map(resourceSnapshots.filter((doc) => doc.exists && !doc.data().isDeleted)
    .map((doc) => [`${doc.ref.parent.id}:${doc.id}`, documentData(doc)]));
  return shares
    .map((share) => {
      const collection = share.resourceType === 'file' ? COLLECTIONS.FILES : COLLECTIONS.FOLDERS;
      const resource = resources.get(`${collection}:${share.resourceId}`);
      return {
        share,
        resource: resource && share.resourceType === 'file' ? publicFile(resource) : resource
      };
    })
    .filter((entry) => entry.resource);
}
