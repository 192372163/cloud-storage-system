import rateLimit from 'express-rate-limit';

export const invitationLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  keyGenerator: (req) => req.user.uid,
  skip: (req) => !req.body?.email,
  message: { success: false, message: 'Invitation limit reached. Try again in 15 minutes.' }
});
