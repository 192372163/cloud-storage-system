import { api, dataOf } from './client';

export async function getTrash() {
  return dataOf(await api.get('/trash'));
}

export async function restoreResource(resourceType, resourceId) {
  return dataOf(await api.post(`/trash/${resourceType}/${resourceId}/restore`));
}

export async function permanentlyDelete(resourceType, resourceId) {
  return dataOf(await api.delete(`/trash/${resourceType}/${resourceId}`));
}
