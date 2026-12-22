import { config } from '../config/env.js';
import * as shareService from '../services/share.service.js';
import * as folderService from '../services/folder.service.js';
import * as fileService from '../services/file.service.js';
import * as storageService from '../services/storage.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { respond } from '../utils/respond.js';
import AppError from '../utils/AppError.js';
import { getResource } from '../services/access.service.js';

export const createPublicLink = asyncHandler(async (req, res) => {
  const result = await shareService.createPublicLink(
    req.params.resourceType,
    req.params.resourceId,
    req.user.uid,
    req.body.expiresAt,
    req.body.email,
    req.user.name
  );
  respond(res, 'Public share link created', result, 201);
});

export const shareWithUser = asyncHandler(async (req, res) => {
  const result = await shareService.shareWithUser(
    req.params.resourceType,
    req.params.resourceId,
    req.user.uid,
    req.body.email,
    req.body.permission,
    req.user.name
  );
  respond(res, 'Resource shared with user', result, 201);
});

export const acceptInvitation = asyncHandler(async (req, res) => {
  const result = await shareService.acceptInvitation(req.params.token, req.user);
  respond(res, 'Share invitation accepted', result);
});

export const list = asyncHandler(async (req, res) => {
  const result = await shareService.listShares(
    req.params.resourceType,
    req.params.resourceId,
    req.user.uid
  );
  respond(res, 'Shares retrieved', result);
});

export const sharedWithMe = asyncHandler(async (req, res) => {
  const result = await shareService.listSharedWithUser(req.user.uid);
  respond(res, 'Shared resources retrieved', result);
});

export const revoke = asyncHandler(async (req, res) => {
  const share = await shareService.revokeShare(req.params.shareId, req.user.uid);
  respond(res, 'Share revoked', share);
});

export const publicAccess = asyncHandler(async (req, res) => {
  const { share, resource } = await shareService.getPublicShare(req.params.token, req.query.folderId || null);
  const base = config.publicAppUrl.replace(/\/$/, '');
  const download = id => `${base}/api/v1/shares/public/${req.params.token}/download/${id}`;
  if (share.resourceType === 'folder') {
    const contents = await folderService.listContents(resource.ownerId, resource.id, true);
    contents.files = contents.files.map((file) => ({
      ...fileService.publicFile(file),
      downloadUrl: download(file.id)
    }));
    return respond(res, 'Public folder retrieved', {
      resource,
      share: { resourceType: 'folder' },
      rootFolderId: share.resourceId,
      contents
    });
  }
  respond(res, 'Public file retrieved', {
    share: { resourceType: 'file' },
    resource: fileService.publicFile(resource),
    downloadUrl: download(resource.id)
  });
});

export const publicDownload = asyncHandler(async (req, res) => {
  const { share } = await shareService.getPublicShare(req.params.token);
  const file = await getResource('file', req.params.fileId);
  if (file.ownerId !== share.ownerId || file.isDeleted) {
    throw new AppError('File is not available through this public link', 404, 'RESOURCE_NOT_FOUND');
  }
  if (share.resourceType === 'file' && share.resourceId !== file.id) {
    throw new AppError('File is not available through this public link', 404, 'RESOURCE_NOT_FOUND');
  }
  if (share.resourceType === 'folder') {
    if (!file.folderId) throw new AppError('File outside shared folder', 404, 'RESOURCE_NOT_FOUND');
    // Reuse the public folder traversal, including deleted and moved ancestors.
    await shareService.getPublicShare(req.params.token, file.folderId);
  }
  const resource = file;
  if (resource.isEncrypted) {
    const decrypted = await fileService.decryptRemoteFile(resource);
    res.setHeader('Content-Type', resource.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${String(resource.name).replace(/[^\w .-]/g, '_')}"`);
    return res.send(decrypted);
  }
  res.redirect(302, storageService.getUrl(
    resource.cloudinaryPublicId,
    resource.cloudinaryResourceType,
    resource.cloudinaryFormat,
    resource.cloudinaryDeliveryType || 'upload'
  ));
});
