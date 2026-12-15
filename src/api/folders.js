import { api, dataOf } from './client';

export async function navigationFolders() {
  return dataOf(await api.get('/folders/navigation'));
}

export async function getFolderContents(folderId) {
  return dataOf(await api.get('/folders/contents', { params: folderId ? { folderId } : {} }));
}

export async function createFolder(name, parentId) {
  return dataOf(await api.post('/folders', { name, parentId: parentId || null }));
}

export async function renameFolder(folderId, name) {
  return dataOf(await api.patch(`/folders/${folderId}`, { name }));
}

export async function moveFolder(folderId, parentId) {
  return dataOf(await api.post(`/folders/${folderId}/move`, { parentId: parentId || null }));
}

export async function deleteFolder(folderId) {
  return dataOf(await api.delete(`/folders/${folderId}`));
}
