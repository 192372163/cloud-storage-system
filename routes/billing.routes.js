import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { respond } from '../utils/respond.js';
import { billingStatus, startOrder, submitOrder, reviewOrder } from '../services/billing.service.js';

const router = Router();
router.use(authenticate, (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.get('/', asyncHandler(async (req, res) => {
  respond(res, 'Storage plans', await billingStatus(req.user, req.profile));
}));
router.post('/start', asyncHandler(async (req, res) => {
  await startOrder(req.user, req.body?.gb);
  respond(res, 'Order created');
}));
router.post('/submit', asyncHandler(async (req, res) => {
  await submitOrder(req.user, req.body);
  respond(res, 'Order updated');
}));
router.post('/review', asyncHandler(async (req, res) => {
  await reviewOrder(req.user, req.body);
  respond(res, 'Review saved');
}));
export default router;
