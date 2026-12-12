import { Router } from 'express';
import * as controller from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { updateProfileSchema } from '../validators/schemas.js';

const router = Router();

router.get('/profile', authenticate, controller.profile);
router.put('/profile', authenticate, validate(updateProfileSchema), controller.updateProfile);

export default router;
