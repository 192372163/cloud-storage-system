import { api, dataOf } from './client';

export async function getFiles(folderId) {
  return dataOf(await api.get('/files', { params: folderId ? { folderId } : {} }));
}

export async function searchFiles(params) {
  return dataOf(await api.get('/files/search', { params }));
}

export async function getStarredFiles() {
  return dataOf(await api.get('/files/starred'));
}

export async function getRecentFiles() {
  return dataOf(await api.get('/files/recent'));
}

export async function getDuplicateFiles() {
  return dataOf(await api.get('/files/duplicates'));
}

export async function getActivity(limit = 50) {
  return dataOf(await api.get('/files/activity', { params: { limit } }));
}

export async function summarizeFile(fileId) {
  return dataOf(await api.post(`/files/${fileId}/summarize`));
}

export async function analyzeFile(fileId) {
  return dataOf(await api.post(`/files/${fileId}/analyze`));
}

export async function getFileMetadata(fileId) {
  return dataOf(await api.get(`/files/${fileId}/meta`));
}

export async function uploadFile(file, folderId, signal, onProgress) {
  const body = new FormData();
  body.append('files', file);
  if (folderId) body.append('folderId', folderId);
  return dataOf(await api.post('/files/upload', body, {
    signal,
    onUploadProgress: (event) => {
      if (event.total) onProgress(Math.round((event.loaded / event.total) * 100));
    }
  }));
}

export async function downloadFile(fileId) {
  return (await api.get(`/files/${fileId}/download`, { responseType: 'blob' })).data;
}

export async function renameFile(fileId, name) {
  return dataOf(await api.patch(`/files/${fileId}`, { name }));
}

export async function moveFile(fileId, folderId) {
  return dataOf(await api.post(`/files/${fileId}/move`, { folderId: folderId || null }));
}

export async function copyFile(fileId, folderId) {
  return dataOf(await api.post(`/files/${fileId}/copy`, { folderId: folderId || null }));
}

export async function deleteFile(fileId) {
  return dataOf(await api.delete(`/files/${fileId}`));
}

export async function setFileStarred(fileId, isStarred) {
  return dataOf(await api.patch(`/files/${fileId}/star`, { isStarred }));
}
