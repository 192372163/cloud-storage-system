import { requireAccess } from '../services/access.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export function resourceAccess(resourceType, paramName, permission = 'viewer') {
  return asyncHandler(async (req, res, next) => {
    const result = await requireAccess(resourceType, req.params[paramName], req.user.uid, permission);
    req.resource = result.resource;
    req.resourcePermission = result.permission;
    next();
  });
}
