import * as authService from '../services/auth.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { respond } from '../utils/respond.js';

export const profile = asyncHandler(async (req, res) => {
  respond(res, 'Profile retrieved', req.profile);
});

export const updateProfile = asyncHandler(async (req, res) => {
  const user = await authService.updateProfile(req.user.uid, req.body);
  respond(res, 'Profile updated', user);
});
