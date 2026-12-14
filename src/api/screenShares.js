import { api, dataOf } from './client';

export async function createScreenShare() {
  return dataOf(await api.post('/screen-shares'));
}

export async function inviteViewer(sessionId, email, code) {
  return dataOf(await api.post('/screen-shares/' + sessionId + '/invite', { email, code }));
}

export async function pairScreenShare(code) {
  return dataOf(await api.post('/screen-shares/pair', { code }, { skipAuth: true }));
}

export async function getOwnerSignals(sessionId, after) {
  return dataOf(await api.get(`/screen-shares/${sessionId}/owner/signals`, { params: { after } }));
}

export async function sendOwnerSignal(sessionId, type, payload) {
  return dataOf(await api.post(`/screen-shares/${sessionId}/owner/signals`, { type, payload }));
}

export async function endScreenShare(sessionId) {
  return dataOf(await api.post(`/screen-shares/${sessionId}/end`));
}

export async function getViewerSignals(sessionId, token, after) {
  return dataOf(await api.get(`/screen-shares/${sessionId}/viewer/signals`, {
    params: { after },
    skipAuth: true,
    headers: { 'X-Screen-Share-Token': token }
  }));
}

export async function sendViewerSignal(sessionId, token, type, payload) {
  return dataOf(await api.post(`/screen-shares/${sessionId}/viewer/signals`, { type, payload }, {
    skipAuth: true,
    headers: { 'X-Screen-Share-Token': token }
  }));
}
