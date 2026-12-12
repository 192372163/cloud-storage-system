import { Router } from 'express';
import * as controller from '../controllers/trash.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { trashParamSchema } from '../validators/schemas.js';

const router = Router();
router.use(authenticate);
router.get('/', controller.list);
router.post('/:resourceType/:resourceId/restore', validate(trashParamSchema, 'params'), controller.restore);
router.delete('/:resourceType/:resourceId', validate(trashParamSchema, 'params'), controller.permanentlyDelete);

export default router;
