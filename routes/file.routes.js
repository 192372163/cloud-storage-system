import { Router } from 'express';
import * as controller from '../controllers/file.controller.js';
import { authenticate } from '../middleware/auth.js';
import { resourceAccess } from '../middleware/resourceAccess.js';
import { upload } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import {
  fileIdParamSchema,
  listQuerySchema,
  moveSchema,
  renameSchema,
  searchSchema,
  starSchema,
  uploadSchema
} from '../validators/schemas.js';

const router = Router();
router.use(authenticate);

router.post('/upload', upload.array('files'), validate(uploadSchema), controller.upload);
router.get('/search', validate(searchSchema, 'query'), controller.search);
router.get('/recent', validate(listQuerySchema, 'query'), controller.recent);
router.get('/duplicates', controller.duplicates);
router.get('/activity', validate(listQuerySchema, 'query'), controller.activity);
router.get('/starred', controller.starred);
router.get('/', validate(listQuerySchema, 'query'), controller.list);
router.get('/:fileId/meta', validate(fileIdParamSchema, 'params'), resourceAccess('file', 'fileId'), controller.metadata);
router.post('/:fileId/summarize', validate(fileIdParamSchema, 'params'), resourceAccess('file', 'fileId', 'viewer'), controller.summarize);
router.post('/:fileId/analyze', validate(fileIdParamSchema, 'params'), resourceAccess('file', 'fileId', 'viewer'), controller.analyze);
router.get('/:fileId/download', validate(fileIdParamSchema, 'params'), resourceAccess('file', 'fileId'), controller.download);
router.patch('/:fileId/star', validate(fileIdParamSchema, 'params'), resourceAccess('file', 'fileId', 'editor'), validate(starSchema), controller.setStarred);
router.patch('/:fileId', validate(fileIdParamSchema, 'params'), resourceAccess('file', 'fileId', 'editor'), validate(renameSchema), controller.rename);
router.post('/:fileId/move', validate(fileIdParamSchema, 'params'), resourceAccess('file', 'fileId', 'editor'), validate(moveSchema), controller.move);
router.post('/:fileId/copy', validate(fileIdParamSchema, 'params'), resourceAccess('file', 'fileId', 'editor'), validate(moveSchema), controller.copy);
router.delete('/:fileId', validate(fileIdParamSchema, 'params'), resourceAccess('file', 'fileId', 'editor'), controller.remove);

export default router;
