import { api, dataOf } from './client';

export async function getShares(resourceType, resourceId) {
  return dataOf(await api.get(`/shares/${resourceType}/${resourceId}`));
}

export async function createPublicLink(resourceType, resourceId, expiresAt) {
  return dataOf(await api.post(`/shares/${resourceType}/${resourceId}/public`, expiresAt ? { expiresAt } : {}));
}

export async function shareWithUser(resourceType, resourceId, email, permission) {
  return dataOf(await api.post(`/shares/${resourceType}/${resourceId}/users`, { email, permission }));
}

export async function acceptShareInvitation(token) {
  return dataOf(await api.post(`/shares/invitations/${token}/accept`));
}

export async function revokeShare(shareId) {
  return dataOf(await api.delete(`/shares/${shareId}`));
}

export async function getSharedWithMe() {
  return dataOf(await api.get('/shares/with-me'));
}

export async function getPublicShare(token, folderId) {
  return dataOf(await api.get(`/shares/public/${token}`, {
    params: folderId ? { folderId } : {},
    skipAuth: true
  }));
}
