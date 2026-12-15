import * as folderService from '../services/folder.service.js';
import { requireAccess } from '../services/access.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { respond } from '../utils/respond.js';

export const create = asyncHandler(async (req, res) => {
  const folder = await folderService.createFolder(req.user.uid, req.body);
  respond(res, 'Folder created', folder, 201);
});

export const navigation = asyncHandler(async (req, res) => {
  respond(res, 'Folder names retrieved', await folderService.navigationFolders(req.user.uid));
});

export const contents = asyncHandler(async (req, res) => {
  const { folderId = null } = req.query;
  if (folderId) await requireAccess('folder', folderId, req.user.uid, 'viewer');
  const items = await folderService.listContents(req.user.uid, folderId);
  respond(res, 'Folder contents retrieved', items);
});

export const rename = asyncHandler(async (req, res) => {
  const folder = await folderService.renameFolder(req.resource, req.body.name);
  respond(res, 'Folder renamed', folder);
});

export const move = asyncHandler(async (req, res) => {
  const folder = await folderService.moveFolder(req.resource, req.body.parentId, req.user.uid);
  respond(res, 'Folder moved', folder);
});

export const remove = asyncHandler(async (req, res) => {
  const result = await folderService.softDeleteFolder(req.resource);
  respond(res, 'Folder moved to trash', result);
});
