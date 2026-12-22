import { getFirebaseAuth } from '../config/firebase.js';
import { ensureProfile } from '../services/auth.service.js';
import AppError from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const authenticate = asyncHandler(async (req, res, next) => {
  const header = req.get('authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new AppError('Authentication token is required', 401, 'UNAUTHENTICATED');
  let decoded;
  try {
    decoded = await getFirebaseAuth().verifyIdToken(token, true);
  } catch (error) {
    const invalidTokenCodes = new Set([
      'auth/argument-error',
      'auth/invalid-id-token',
      'auth/id-token-expired',
      'auth/id-token-revoked',
      'auth/user-disabled'
    ]);
    if (invalidTokenCodes.has(error.code)) {
      throw new AppError('Firebase ID token is invalid, revoked, or expired', 401, 'INVALID_TOKEN');
    }
    throw new AppError('Firebase token verification is unavailable', 503, 'AUTH_PROVIDER_UNAVAILABLE');
  }
  req.user = {
    uid: decoded.uid,
    provider: decoded.firebase?.sign_in_provider,
    email: decoded.email ? decoded.email.toLowerCase() : null,
    name: decoded.name || null,
    emailVerified: decoded.email_verified === true
  };
  req.profile = await ensureProfile(req.user);
  next();
});
