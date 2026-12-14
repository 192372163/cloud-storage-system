import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import * as controller from '../controllers/screen-share.controller.js';
import { authenticate } from '../middleware/auth.js';
import { invitationLimit } from '../middleware/invitationLimit.js';
import { validate } from '../middleware/validate.js';
import {
  hostScreenSignalSchema,
  screenInviteSchema,
  pairScreenShareSchema,
  screenShareIdParamSchema,
  screenShareSequenceQuerySchema,
  viewerScreenSignalSchema
} from '../validators/schemas.js';

const router = Router();
const pairingLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 6,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many pairing attempts. Wait a minute and try again.',
    data: null,
    error: { code: 'PAIRING_RATE_LIMITED' }
  }
});

router.post('/pair', pairingLimiter, validate(pairScreenShareSchema), controller.pair);
router.post('/', authenticate, controller.create);
router.post('/:sessionId/invite', authenticate, validate(screenShareIdParamSchema, 'params'), validate(screenInviteSchema), invitationLimit, controller.invite);
router.get('/:sessionId/owner/signals', authenticate, validate(screenShareIdParamSchema, 'params'), validate(screenShareSequenceQuerySchema, 'query'), controller.getOwnerSignals);
router.post('/:sessionId/owner/signals', authenticate, validate(screenShareIdParamSchema, 'params'), validate(hostScreenSignalSchema), controller.ownerSignals);
router.get('/:sessionId/viewer/signals', validate(screenShareIdParamSchema, 'params'), validate(screenShareSequenceQuerySchema, 'query'), controller.getViewerSignals);
router.post('/:sessionId/viewer/signals', validate(screenShareIdParamSchema, 'params'), validate(viewerScreenSignalSchema), controller.viewerSignals);
router.post('/:sessionId/end', authenticate, validate(screenShareIdParamSchema, 'params'), controller.end);

export default router;
