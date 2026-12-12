import * as fileService from '../services/file.service.js';
import * as folderService from '../services/folder.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { respond } from '../utils/respond.js';

export const list = asyncHandler(async (req, res) => {
  respond(res, 'Trash retrieved', await folderService.listTrash(req.user.uid));
});

export const restore = asyncHandler(async (req, res) => {
  const result = req.params.resourceType === 'file'
    ? await fileService.restoreFileById(req.user.uid, req.params.resourceId)
    : await folderService.restoreFolderById(req.user.uid, req.params.resourceId);
  respond(res, 'Resource restored', result);
});

export const permanentlyDelete = asyncHandler(async (req, res) => {
  const result = req.params.resourceType === 'file'
    ? await fileService.permanentlyDeleteFileById(req.user.uid, req.params.resourceId)
    : await folderService.permanentlyDeleteFolderById(req.user.uid, req.params.resourceId);
  respond(res, 'Resource permanently deleted', result);
});
