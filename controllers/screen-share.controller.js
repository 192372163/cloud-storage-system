import * as screenShareService from '../services/screen-share.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { respond } from '../utils/respond.js';
import AppError from '../utils/AppError.js';

function viewerToken(req) {
  const token = req.get('x-screen-share-token');
  if (!token) throw new AppError('Screen share access token is required', 401, 'SCREEN_SHARE_UNPAIRED');
  return token;
}

export const create = asyncHandler(async (req, res) => {
  respond(res, 'Screen share created', await screenShareService.createScreenShare(req.user.uid), 201);
});

export const pair = asyncHandler(async (req, res) => {
  respond(res, 'Paired with screen share', await screenShareService.pairScreenShare(req.body.code));
});

export const invite = asyncHandler(async (req, res) => {
  const result = await screenShareService.inviteViewer(req.params.sessionId, req.user.uid, req.body);
  respond(res, 'Invitation prepared', result);
});

export const ownerSignals = asyncHandler(async (req, res) => {
  const { type, payload } = req.body;
  await screenShareService.sendOwnerSignal(req.params.sessionId, req.user.uid, type, payload);
  respond(res, 'Signal sent');
});

export const viewerSignals = asyncHandler(async (req, res) => {
  const { type, payload } = req.body;
  await screenShareService.sendViewerSignal(req.params.sessionId, viewerToken(req), type, payload);
  respond(res, 'Signal sent');
});

export const getOwnerSignals = asyncHandler(async (req, res) => {
  const result = await screenShareService.getOwnerSignals(
    req.params.sessionId,
    req.user.uid,
    Number(req.query.after || 0)
  );
  respond(res, 'Signals retrieved', result);
});

export const getViewerSignals = asyncHandler(async (req, res) => {
  const result = await screenShareService.getViewerSignals(
    req.params.sessionId,
    viewerToken(req),
    Number(req.query.after || 0)
  );
  respond(res, 'Signals retrieved', result);
});

export const end = asyncHandler(async (req, res) => {
  await screenShareService.endScreenShare(req.params.sessionId, req.user.uid);
  respond(res, 'Screen share ended');
});
