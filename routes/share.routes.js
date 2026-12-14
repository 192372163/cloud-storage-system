import { Router } from 'express';
import * as controller from '../controllers/share.controller.js';
import { authenticate } from '../middleware/auth.js';
import { invitationLimit } from '../middleware/invitationLimit.js';
import { validate } from '../middleware/validate.js';
import {
  publicShareSchema,
  resourceParamSchema,
  publicFolderQuerySchema,
  shareIdParamSchema,
  tokenParamSchema,
  userShareSchema,
  fileIdParamSchema
} from '../validators/schemas.js';

const router = Router();
router.get('/public/:token', validate(tokenParamSchema, 'params'), validate(publicFolderQuerySchema, 'query'), controller.publicAccess);
router.get('/public/:token/download/:fileId', validate(tokenParamSchema, 'params'), validate(fileIdParamSchema, 'params'), controller.publicDownload);
router.use(authenticate, invitationLimit);
router.post('/invitations/:token/accept', validate(tokenParamSchema, 'params'), controller.acceptInvitation);
router.get('/with-me', controller.sharedWithMe);
router.post('/:resourceType/:resourceId/public', validate(resourceParamSchema, 'params'), validate(publicShareSchema), controller.createPublicLink);
router.post('/:resourceType/:resourceId/users', validate(resourceParamSchema, 'params'), validate(userShareSchema), controller.shareWithUser);
router.get('/:resourceType/:resourceId', validate(resourceParamSchema, 'params'), controller.list);
router.delete('/:shareId', validate(shareIdParamSchema, 'params'), controller.revoke);

export default router;
