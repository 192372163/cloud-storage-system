import * as fileService from '../services/file.service.js';
import * as storageService from '../services/storage.service.js';
import { requireAccess } from '../services/access.service.js';
import AppError from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { respond } from '../utils/respond.js';

export const upload = asyncHandler(async (req, res) => {
  if (!req.files?.length) throw new AppError('At least one file is required', 400, 'FILE_REQUIRED');
  const folderId = req.body.folderId || null;
  if (folderId) await requireAccess('folder', folderId, req.user.uid, 'editor');
  const files = await fileService.uploadFiles(req.user.uid, folderId, req.files);
  respond(res, 'File upload complete', files, 201);
});

export const list = asyncHandler(async (req, res) => {
  const folderId = req.query.folderId || null;
  respond(res, 'Files retrieved', await fileService.listFiles(req.user.uid, folderId));
});

export const search = asyncHandler(async (req, res) => {
  respond(res, 'Search results retrieved', await fileService.searchFiles(req.user.uid, req.query));
});

export const metadata = asyncHandler(async (req, res) => {
  respond(res, 'File metadata retrieved', fileService.publicFile(req.resource));
});

export const download = asyncHandler(async (req, res) => {
  await fileService.recordAccess(req.resource);
  if (req.resource.isEncrypted) {
    const decrypted = await fileService.decryptRemoteFile(req.resource);
    res.setHeader('Content-Type', req.resource.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${String(req.resource.name).replace(/[^\w .-]/g, '_')}"`);
    return res.send(decrypted);
  }
  res.redirect(302, storageService.getUrl(
    req.resource.cloudinaryPublicId,
    req.resource.cloudinaryResourceType,
    req.resource.cloudinaryFormat,
    req.resource.cloudinaryDeliveryType || 'upload'
  ));
});

export const rename = asyncHandler(async (req, res) => {
  respond(res, 'File renamed', await fileService.renameFile(req.resource, req.body.name));
});

export const move = asyncHandler(async (req, res) => {
  respond(res, 'File moved', await fileService.moveFile(req.resource, req.body.folderId, req.user.uid));
});

export const copy = asyncHandler(async (req, res) => {
  respond(res, 'File copied', await fileService.copyFile(req.resource, req.body.folderId || null, req.user.uid), 201);
});

export const remove = asyncHandler(async (req, res) => {
  respond(res, 'File moved to trash', await fileService.softDeleteFile(req.resource));
});

export const starred = asyncHandler(async (req, res) => {
  respond(res, 'Starred files retrieved', await fileService.getStarredFiles(req.user.uid));
});

export const setStarred = asyncHandler(async (req, res) => {
  respond(res, 'Favorite updated', await fileService.setStarred(req.resource, req.body.isStarred));
});

export const recent = asyncHandler(async (req, res) => {
  respond(res, 'Recent files retrieved', await fileService.getRecentFiles(req.user.uid, req.query.limit));
});

export const duplicates = asyncHandler(async (req, res) => {
  respond(res, 'Duplicate files retrieved', await fileService.getDuplicateFiles(req.user.uid));
});

export const activity = asyncHandler(async (req, res) => {
  respond(res, 'Activity retrieved', await fileService.getActivity(req.user.uid, req.query.limit));
});

export const summarize = asyncHandler(async (req, res) => {
  respond(res, 'Document summary generated', await fileService.summarizeFile(req.resource));
});

export const analyze = asyncHandler(async (req, res) => {
  respond(res, 'Document analysis generated', await fileService.analyzeFile(req.resource));
});
