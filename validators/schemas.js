import Joi from 'joi';

const documentId = Joi.string().pattern(/^[A-Za-z0-9_-]{1,150}$/);
const name = Joi.string().trim().min(1).max(255);

export const updateProfileSchema = Joi.object({
  name: Joi.string().trim().min(1).max(100).required()
});

export const createFolderSchema = Joi.object({
  name: name.required(),
  parentId: documentId.allow(null).default(null)
});

export const renameSchema = Joi.object({ name: name.required() });

export const moveSchema = Joi.object({
  folderId: documentId.allow(null).default(null),
  parentId: documentId.allow(null).default(null)
});

export const uploadSchema = Joi.object({
  folderId: documentId.allow(null).default(null)
});

export const searchSchema = Joi.object({
  name: Joi.string().trim().max(255),
  mimeType: Joi.string().trim().lowercase().max(127),
  from: Joi.date().iso(),
  to: Joi.date().iso().min(Joi.ref('from')),
  folderId: documentId.allow('', null),
  cursor: documentId,
  limit: Joi.number().integer().min(1).max(100).default(20)
});

export const publicShareSchema = Joi.object({
  email: Joi.string().trim().email().lowercase(),
  expiresAt: Joi.date().iso().greater('now').allow(null).default(null)
});

export const userShareSchema = Joi.object({
  email: Joi.string().trim().email().lowercase().required(),
  permission: Joi.string().valid('viewer', 'editor').required()
});

export const listQuerySchema = Joi.object({
  folderId: documentId.allow('', null),
  limit: Joi.number().integer().min(1).max(100).default(20)
});

export const fileIdParamSchema = Joi.object({ fileId: documentId.required() });
export const folderIdParamSchema = Joi.object({ folderId: documentId.required() });
export const shareIdParamSchema = Joi.object({ shareId: documentId.required() });
export const resourceParamSchema = Joi.object({
  resourceType: Joi.string().valid('file', 'folder').required(),
  resourceId: documentId.required()
});
export const trashParamSchema = resourceParamSchema;
export const starSchema = Joi.object({ isStarred: Joi.boolean().required() });
export const tokenParamSchema = Joi.object({ token: Joi.string().hex().length(64).required() });
export const publicFolderQuerySchema = Joi.object({ folderId: documentId });

const screenShareDescription = Joi.object({
  type: Joi.string().valid('offer', 'answer').required(),
  sdp: Joi.string().max(20000).required()
}).unknown(false);

const screenShareCandidate = Joi.object({
  candidate: Joi.string().max(4096).required(),
  sdpMid: Joi.string().allow(null),
  sdpMLineIndex: Joi.number().integer().allow(null),
  usernameFragment: Joi.string().allow(null)
}).unknown(false);

export const pairScreenShareSchema = Joi.object({
  code: Joi.string().pattern(/^\d{8}$/).required()
});

export const screenInviteSchema = pairScreenShareSchema.keys({
  email: Joi.string().trim().email().lowercase().required()
});

export const screenShareIdParamSchema = Joi.object({
  sessionId: Joi.string().hex().length(32).required()
});

export const screenShareSequenceQuerySchema = Joi.object({
  after: Joi.number().integer().min(0).default(0)
});

export const hostScreenSignalSchema = Joi.object({
  type: Joi.string().valid('offer', 'candidate').required(),
  payload: Joi.alternatives().conditional('type', {
    is: 'offer',
    then: screenShareDescription,
    otherwise: screenShareCandidate
  }).required()
});

export const viewerScreenSignalSchema = Joi.object({
  type: Joi.string().valid('answer', 'candidate').required(),
  payload: Joi.alternatives().conditional('type', {
    is: 'answer',
    then: screenShareDescription,
    otherwise: screenShareCandidate
  }).required()
});
