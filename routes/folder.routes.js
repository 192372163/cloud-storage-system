import { Router } from 'express';
import * as controller from '../controllers/folder.controller.js';
import { authenticate } from '../middleware/auth.js';
import { resourceAccess } from '../middleware/resourceAccess.js';
import { validate } from '../middleware/validate.js';
import { createFolderSchema, folderIdParamSchema, moveSchema, listQuerySchema, renameSchema } from '../validators/schemas.js';

const router = Router();
router.use(authenticate);
router.get('/navigation', controller.navigation);

router.get('/contents', validate(listQuerySchema, 'query'), controller.contents);
router.post('/', validate(createFolderSchema), controller.create);
router.patch('/:folderId', validate(folderIdParamSchema, 'params'), resourceAccess('folder', 'folderId', 'editor'), validate(renameSchema), controller.rename);
router.post('/:folderId/move', validate(folderIdParamSchema, 'params'), resourceAccess('folder', 'folderId', 'editor'), validate(moveSchema), controller.move);
router.delete('/:folderId', validate(folderIdParamSchema, 'params'), resourceAccess('folder', 'folderId', 'editor'), controller.remove);

export default router;
